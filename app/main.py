"""FastAPI app: API routes plus the static front end in web/."""
import asyncio
import contextlib
import logging
import re
import shutil
import time
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from . import audit, combine as combine_mod, config, pdftools, convert as convert_mod, errors, imaging, preview as preview_mod, scan, storage, tools
from .sniff import sniff

WEB = Path(__file__).resolve().parent.parent / "web"
MULTIPART_SLACK = 1024 * 1024  # form fields and part headers around the file itself
log = logging.getLogger("filemill")


def create_app(settings: config.Settings | None = None) -> FastAPI:
    settings = settings or config.load()
    settings.validate()
    imaging.configure(settings)
    audit.configure(settings.audit)
    metrics = audit.Metrics()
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
        jobs = request.method == "POST" and request.url.path.startswith("/api/")
        if jobs:
            user = (request.headers.get(settings.user_header) or None) if settings.user_header else None
            user = user[:200] if user else None
            request.state.audit = audit.new_record(rid, user)
            started = time.perf_counter()
        try:
            too_big = oversized(request) if jobs else None
            response = await call_next(request) if too_big is None else JSONResponse({"detail": too_big.detail}, status_code=too_big.status)
            if too_big is not None:
                note(request, error=too_big.reason)
        except Exception:
            if jobs:
                metrics.record(audit.finish(request.state.audit, 500, started))
            raise
        response.headers["X-Request-Id"] = rid
        if jobs:
            metrics.record(audit.finish(request.state.audit, response.status_code, started))
        return response

    def oversized(request: Request) -> errors.FileMillError | None:
        """Refuse uploads that don't declare their size (411) or whose declared size is already over the limit (413),
        before the body is read (and spooled to disk).
        The per-file check in storage.save_upload still applies to everything that gets through."""
        try:
            length = int(request.headers["content-length"])
        except (KeyError, ValueError):
            # Browsers always declare the size of a form upload; a request that doesn't can't be size-checked early.
            return errors.length_required()
        if request.url.path == "/api/combine":
            if length > settings.max_bytes * combine_mod.MAX_FILES + MULTIPART_SLACK:
                return errors.combine_too_big(settings.max_mb * combine_mod.MAX_FILES)
        elif length > settings.max_bytes + MULTIPART_SLACK:
            return errors.too_big(settings.max_mb)
        return None

    def note(request: Request, **fields) -> None:
        rec = getattr(request.state, "audit", None)
        if rec is not None:
            rec.update(fields)

    @app.exception_handler(errors.FileMillError)
    async def filemill_error(request: Request, exc: errors.FileMillError):
        note(request, error=exc.reason)
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    @app.get("/api/health")
    async def health():
        return {
            "ok": True,
            "deployed": settings.deployed,
            "editor": {"url": settings.editor_url, "label": settings.editor_label[:40]} if settings.editor_url else None,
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
        rec = request.state.audit
        rec["files"] += 1
        rec["bytes_in"] += src.stat().st_size
        # Nothing reads the upload (not even the type sniffer) until ClamAV has passed it.
        await scan.check(scanner, src, request.state.rid)
        with src.open("rb") as fh:
            head = fh.read(64)
        if not head:
            raise errors.unknown_type()
        kind = sniff(head)
        rec["kinds"].append(kind.id)
        return src, kind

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

    def send(request: Request, result: convert_mod.Result) -> FileResponse:
        note(request, bytes_out=result.path.stat().st_size)
        headers = {"Content-Disposition": content_disposition(result.filename), "Cache-Control": "no-store"}
        if result.note:
            headers["X-FileMill-Note"] = result.note
        return FileResponse(result.path, media_type=result.media_type, headers=headers)

    async def process(request: Request, upload: UploadFile, work):
        job, src, kind = await accept(request, upload)
        try:
            result = await run_job(work, src, kind, safe_base(upload.filename), job)
        except errors.FileMillError:
            # Nothing to download, so don't keep the upload until the TTL sweep.
            shutil.rmtree(job, ignore_errors=True)
            raise
        return send(request, result)

    @app.post("/api/preview")
    async def make_preview(request: Request, file: UploadFile = File(...)):
        note(request, action="preview")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(preview_mod.preview, src, kind, settings)
        finally:
            # A preview is never downloaded, so nothing needs to wait for the TTL sweep.
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/thumbs")
    async def pdf_thumbs(request: Request, file: UploadFile = File(...)):
        note(request, action="thumbs")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(pdftools.thumbs, src, kind)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/find")
    async def pdf_find(request: Request, file: UploadFile = File(...), params: str | None = Form(None)):
        note(request, action="find")
        try:
            p = pdftools.FindParams.model_validate_json(params or "{}")
        except ValidationError:
            raise errors.bad_params("find")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(pdftools.find, p, src, kind)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/convert")
    async def convert(request: Request, file: UploadFile = File(...), to: str | None = Form(None), format: str | None = Form(None),
                      quality: str | None = Form(None), dpi: str | None = Form(None), ico_sizes: str | None = Form(None)):
        target = (to or format or "").strip().lower()
        if target == "jpeg":
            target = "jpg"
        note(request, action="convert")
        if target not in imaging.FORMATS:
            raise errors.unknown_format(target)
        note(request, target=target)
        opts = convert_options(quality, dpi, ico_sizes)
        return await process(request, file, lambda src, kind, base, job: convert_mod.convert(src, kind, target, base, job, settings, opts))

    @app.post("/api/tools/{tool}")
    async def run_tool(request: Request, tool: str, file: UploadFile = File(...), params: str | None = Form(None)):
        note(request, action="tool")
        p = tools.parse_params(tool, params)
        note(request, target=tool)
        return await process(request, file, lambda src, kind, base, job: tools.run(tool, p, src, kind, base, job, settings))

    @app.post("/api/combine")
    async def combine(request: Request, files: list[UploadFile] = File(...)):
        note(request, action="combine", target="pdf")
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
        return send(request, result)

    @app.get("/api/metrics")
    async def get_metrics():
        if not settings.metrics:
            raise errors.FileMillError(404, "Not found.")
        return PlainTextResponse(metrics.render(), media_type="text/plain; version=0.0.4", headers={"Cache-Control": "no-store"})

    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
    return app


def convert_options(quality: str | None, dpi: str | None, ico_sizes: str | None) -> convert_mod.Options:
    raw: dict = {}
    try:
        if quality:
            raw["quality"] = int(quality)
        if dpi:
            raw["dpi"] = int(dpi)
        if ico_sizes:
            raw["ico_sizes"] = [int(n) for n in ico_sizes.split(",")]
        return convert_mod.Options(**raw)
    except (ValueError, ValidationError):
        raise errors.bad_params("convert")


def safe_base(filename: str | None) -> str:
    name = Path((filename or "").replace("\\", "/")).name
    base = re.sub(r"\.[^.]+$", "", name) if "." in name[1:] else name
    base = re.sub(r'[\x00-\x1f"/\\:*?<>|]+', "_", base).strip(" .")
    return base[:150] or "file"


def content_disposition(filename: str) -> str:
    ascii_name = filename.encode("ascii", "replace").decode().replace("?", "_").replace('"', "_")
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"


app = create_app()
