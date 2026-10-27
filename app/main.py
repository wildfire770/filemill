"""FastAPI app: API routes plus the static front end in web/."""
import asyncio
import contextlib
import logging
import re
import shutil
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import combine as combine_mod, config, pdftools, convert as convert_mod, errors, imaging, preview as preview_mod, scan, storage, tools
from .sniff import sniff

WEB = Path(__file__).resolve().parent.parent / "web"
log = logging.getLogger("filemill")


def create_app(settings: config.Settings | None = None) -> FastAPI:
    settings = settings or config.load()
    imaging.configure(settings)
    scanner = scan.Scanner(scan.Address.parse(settings.clamd), settings.scan_timeout_s) if settings.scan_required else None
    if scanner is None and settings.deployed:
        log.warning("FILEMILL_SCAN=off on a deployed server: uploads are NOT scanned for malware")

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI):
        task = asyncio.create_task(storage.sweep_forever(settings))
        try:
            yield
        finally:
            task.cancel()

    app = FastAPI(title="FileMill", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings

    if settings.cors_origins:
        app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins), allow_methods=["GET", "POST"],
                           allow_headers=["*"], expose_headers=["X-FileMill-Note", "Content-Disposition"])

    @app.middleware("http")
    async def request_id(request: Request, call_next):
        rid = uuid.uuid4().hex[:12]
        request.state.rid = rid
        response = await call_next(request)
        response.headers["X-Request-Id"] = rid
        if request.url.path.startswith("/api/"):
            log.info("%s %s %s -> %s", rid, request.method, request.url.path, response.status_code)
        return response

    @app.exception_handler(errors.FileMillError)
    async def filemill_error(_: Request, exc: errors.FileMillError):
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    @app.get("/api/health")
    async def health():
        return {
            "ok": True,
            "deployed": settings.deployed,
            "engines": {
                "heic": imaging.HAS_HEIF,
                "pdf": imaging.HAS_PDF,
                # Office and media converters aren't built yet (backlog FM-058, FM-060), even if the binaries exist.
                "office": False,
                "media": False,
            },
            "limits": {"max_mb": settings.max_mb, "max_pixels": settings.max_pixels, "ttl_min": settings.ttl_min},
            "scan": {"enabled": scanner is not None, "ok": await scanner.ping() if scanner else None},
        }

    async def intake(request: Request, upload: UploadFile, job: Path, name: str = "input"):
        """Save, malware-scan and identify one upload into `job`."""
        src = await storage.save_upload(upload, job, settings, name)
        # Nothing reads the upload (not even the type sniffer) until ClamAV has passed it.
        await scan.check(scanner, src, request.state.rid)
        with src.open("rb") as fh:
            head = fh.read(64)
        if not head:
            raise errors.unknown_type()
        return src, sniff(head)

    async def accept(request: Request, upload: UploadFile):
        """Intake for a single-file job. Anything refused here is deleted straight away."""
        job = storage.new_job_dir(settings)
        try:
            src, kind = await intake(request, upload, job)
            return job, src, kind
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise

    async def run_job(fn, *args):
        try:
            return await asyncio.wait_for(run_in_threadpool(fn, *args), settings.job_timeout_s)
        except asyncio.TimeoutError:
            raise errors.timed_out()
        except errors.FileMillError:
            raise
        except Exception:
            log.exception("job failed")
            raise errors.damaged()

    def send(result: convert_mod.Result) -> FileResponse:
        headers = {"Content-Disposition": content_disposition(result.filename), "Cache-Control": "no-store"}
        if result.note:
            headers["X-FileMill-Note"] = result.note
        return FileResponse(result.path, media_type=result.media_type, headers=headers)

    async def process(request: Request, upload: UploadFile, work):
        job, src, kind = await accept(request, upload)
        result = await run_job(work, src, kind, safe_base(upload.filename), job)
        return send(result)

    @app.post("/api/preview")
    async def make_preview(request: Request, file: UploadFile = File(...)):
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(preview_mod.preview, src, kind, settings)
        finally:
            # A preview is never downloaded, so nothing needs to wait for the TTL sweep.
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/thumbs")
    async def pdf_thumbs(request: Request, file: UploadFile = File(...)):
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(pdftools.thumbs, src, kind)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/convert")
    async def convert(request: Request, file: UploadFile = File(...), to: str | None = Form(None), format: str | None = Form(None)):
        target = (to or format or "").strip().lower()
        if target == "jpeg":
            target = "jpg"
        if target not in imaging.FORMATS:
            raise errors.unknown_format(target)
        return await process(request, file, lambda src, kind, base, job: convert_mod.convert(src, kind, target, base, job, settings))

    @app.post("/api/tools/{tool}")
    async def run_tool(request: Request, tool: str, file: UploadFile = File(...), params: str | None = Form(None)):
        p = tools.parse_params(tool, params)
        return await process(request, file, lambda src, kind, base, job: tools.run(tool, p, src, kind, base, job, settings))

    @app.post("/api/combine")
    async def combine(request: Request, files: list[UploadFile] = File(...)):
        if len(files) < 2:
            raise errors.too_few_files()
        if len(files) > combine_mod.MAX_FILES:
            raise errors.too_many_files(combine_mod.MAX_FILES)
        job = storage.new_job_dir(settings)
        try:
            parts = []
            for i, f in enumerate(files):
                base = safe_base(f.filename)
                try:
                    src, kind = await intake(request, f, job, f"input{i}")
                except errors.FileMillError as e:
                    raise errors.in_file(base, e)
                parts.append((src, kind, base))
            result = await run_job(combine_mod.combine, parts, job, settings)
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise
        return send(result)

    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
    return app


def safe_base(filename: str | None) -> str:
    name = Path((filename or "").replace("\\", "/")).name
    base = re.sub(r"\.[^.]+$", "", name) if "." in name[1:] else name
    base = re.sub(r'[\x00-\x1f"/\\:*?<>|]+', "_", base).strip(" .")
    return base[:150] or "file"


def content_disposition(filename: str) -> str:
    ascii_name = filename.encode("ascii", "replace").decode().replace("?", "_").replace('"', "_")
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"


app = create_app()
