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
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from starlette.background import BackgroundTask
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from . import admin_settings, audit, auth, branding, fairuse, jobs, worker, history as history_mod, combine as combine_mod, config, pdftools, convert as convert_mod, errors, imaging, preview as preview_mod, scan, storage, tools
from .sniff import sniff

WEB = Path(__file__).resolve().parent.parent / "web"
MULTIPART_SLACK = 1024 * 1024  # form fields and part headers around the file itself
# Browser security headers on every response (FM-114). The page loads only FileMill's own files: no inline scripts,
# no other sites' scripts, styles or fonts. connect-src allows https: because dragging a picture in from another
# website has the *browser* fetch it (FM-068); the server itself never fetches anything. Inline style attributes are
# allowed (the page sets sizes and colours that way). Nothing may frame FileMill except itself (clickjacking).
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "font-src 'self'; connect-src 'self' https: data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; "
       "frame-ancestors 'self'")
SECURITY_HEADERS = {"Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                    "X-Frame-Options": "SAMEORIGIN", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
                    "Cross-Origin-Opener-Policy": "same-origin"}
# Reachable without signing in: what the page needs to show the sign-in screen, and Prometheus scraping.
# Routes that run a job, and so count towards fair use (FM-115).
JOB_ROUTES = ("/api/convert", "/api/tools/", "/api/combine", "/api/preview", "/api/pdf/thumbs", "/api/pdf/find", "/api/pdf/sign-pages")
OPEN = {"/api/health", "/api/auth/me", "/api/auth/login", "/api/auth/logout", "/api/metrics", "/api/brand.css", "/api/brand/logo"}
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
    brands = branding.BrandStore(settings.data_dir, settings.brand_name, settings.brand_color, settings.brand_strip, settings.brand_logo)
    # Admin settings (FM-102/104/113/107): `cfg()` is FILEMILL_* with the admin's saved changes on top. Request handling
    # reads limits, retention and the editor link through it, so a change applies at once.
    store = admin_settings.AdminSettings(settings.data_dir, settings)
    cfg = lambda: store.effective  # noqa: E731
    fair = fairuse.FairUse()
    job_slots = asyncio.Semaphore(settings.max_jobs)  # server-wide: the rest wait their turn
    signin = settings.auth != "off"
    sessions = auth.Sessions(auth.secret_for(settings), settings.session_hours) if signin else None
    throttle = auth.Throttle()
    history = history_mod.History(settings.data_dir / "history.db", settings.history_days) if signin and settings.history_days else None
    if settings.auth == "trial" and settings.deployed:
        log.warning("FILEMILL_AUTH=trial on a deployed server: anyone with the trial password can sign in under any name")

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI):
        task = asyncio.create_task(storage.sweep_forever(cfg))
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
        path = request.url.path
        request.state.user = sessions.read(request.cookies.get(auth.COOKIE)) if sessions else None
        if sessions and path.startswith("/api/") and path not in OPEN and request.state.user is None:
            e = errors.sign_in_required()
            return JSONResponse({"detail": e.detail}, status_code=e.status, headers={"X-Request-Id": rid, **SECURITY_HEADERS})
        jobs = request.method == "POST" and path.startswith("/api/")
        if jobs:
            if request.state.user:
                user = request.state.user.name
            else:
                user = (request.headers.get(settings.user_header) or None) if settings.user_header else None
            user = user[:200] if user else None
            request.state.audit = audit.new_record(rid, user)
            started = time.perf_counter()
        who = None
        try:
            refused = oversized(request) if jobs else None
            # Fair use, checked before the upload is even read: per person, jobs at once and jobs a minute. Only when
            # there is a person (signed in, or named by a sign-in proxy): by address alone, everyone behind the same
            # proxy would share one person's allowance. The server-wide cap in run_job applies either way.
            person = request.state.audit.get("user") if jobs else None
            if refused is None and person and path.startswith(JOB_ROUTES):
                s = cfg()
                refused = fair.enter(person, s.user_jobs_at_once, s.user_jobs_per_min)
                who = person if refused is None else None
            if refused is None:
                response = await call_next(request)
            else:
                response = JSONResponse({"detail": refused.detail}, status_code=refused.status, headers=refused.headers)
                note(request, error=refused.reason)
        except Exception:
            if jobs:
                done(audit.finish(request.state.audit, 500, started))
            raise
        finally:
            if who is not None:
                fair.leave(who)
        response.headers["X-Request-Id"] = rid
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)  # a route with a stricter policy (the logo) keeps its own
        if jobs:
            done(audit.finish(request.state.audit, response.status_code, started))
        return response

    def done(rec: dict) -> None:
        metrics.record(rec)
        if history is not None:
            try:
                history.add(rec)
            except Exception:
                log.exception("couldn't write job history")

    def oversized(request: Request) -> errors.FileMillError | None:
        """Refuse uploads that don't declare their size (411) or whose declared size is already over the limit (413),
        before the body is read (and spooled to disk).
        The per-file check in storage.save_upload still applies to everything that gets through."""
        try:
            length = int(request.headers["content-length"])
        except (KeyError, ValueError):
            # Browsers always declare the size of a form upload; an upload that doesn't can't be size-checked early.
            # Other requests (sign-in, settings) are small JSON or empty and are read with their own limits.
            if request.headers.get("content-type", "").startswith("multipart/"):
                return errors.length_required()
            return None
        s = cfg()
        if request.url.path == "/api/combine":
            if length > s.max_bytes * combine_mod.MAX_FILES + MULTIPART_SLACK:
                return errors.combine_too_big(s.max_mb * combine_mod.MAX_FILES)
        elif request.url.path.startswith("/api/admin/branding/logo"):
            return None  # its own 2 MB limit
        elif length > s.max_bytes + MULTIPART_SLACK:
            return errors.too_big(s.max_mb)
        return None

    def note(request: Request, **fields) -> None:
        rec = getattr(request.state, "audit", None)
        if rec is not None:
            rec.update(fields)

    @app.exception_handler(errors.FileMillError)
    async def filemill_error(request: Request, exc: errors.FileMillError):
        note(request, error=exc.reason)
        return JSONResponse({"detail": exc.detail}, status_code=exc.status, headers=exc.headers)

    @app.get("/api/health")
    async def health():
        s = cfg()
        return {
            "ok": True,
            "deployed": settings.deployed,
            "editor": {"url": s.editor_url, "label": s.editor_label[:40]} if s.editor_url else None,
            "engines": {
                "heic": imaging.HAS_HEIF,
                "pdf": imaging.HAS_PDF,
                # Office and media converters aren't built yet (backlog FM-058, FM-060), even if the binaries exist.
                "office": False,
                "media": False,
            },
            "limits": {"max_mb": s.max_mb, "max_pixels": settings.max_pixels, "ttl_min": s.ttl_min},
            "retention": {"none": store.values.no_retention, "recent_in_browser": store.values.recent_in_browser},
            "disabled": store.public(),
            "scan": {"enabled": scanner is not None, "ok": await scanner.ping() if scanner else None},
            "auth": settings.auth,
            "brand": brands.brand.public(),
        }

    # --- Branding (FM-094) --------------------------------------------------------------------------------------

    @app.get("/api/brand.css")
    async def brand_css():
        # Linked from index.html, so branded colours are there from the first paint. Empty without a brand colour.
        return Response(brands.brand.css(), media_type="text/css; charset=utf-8", headers={"Cache-Control": "no-cache"})

    @app.get("/api/brand/logo")
    async def brand_logo():
        brand = brands.brand
        if brand.logo is None:
            raise errors.FileMillError(404, "Not found.")
        # IT supplies the file, but an SVG opened directly could still run script on this origin: forbid it.
        return FileResponse(brand.logo, media_type=branding.LOGO_TYPES[brand.logo.suffix.lower()],
                            headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
                                     "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache"})

    # --- Sign-in (FM-073) ---------------------------------------------------------------------------------------

    @app.get("/api/auth/me")
    async def me(request: Request):
        user = request.state.user
        return JSONResponse({"mode": settings.auth, "user": user.public() if user else None, "history": history is not None},
                            headers={"Cache-Control": "no-store"})

    @app.post("/api/auth/login")
    async def login(request: Request):
        note(request, action="sign-in", target=settings.auth)
        if not sessions:
            raise errors.FileMillError(404, "Not found.")
        try:
            body = await request.json()
            username, password = str(body.get("username", ""))[:200], str(body.get("password", ""))[:1024]
        except (ValueError, AttributeError):
            raise errors.bad_params("sign-in")
        request.state.audit["user"] = " ".join(username.split())[:200] or None
        ip = request.client.host if request.client else "?"
        if throttle.blocked(username, ip):
            raise errors.too_many_tries()
        try:
            user = await run_in_threadpool(auth.check, settings, username, password)
        except errors.FileMillError as e:
            if e.status in (401, 403):
                throttle.failed(username, ip)
            raise
        throttle.succeeded(username)
        request.state.audit["user"] = user.name
        resp = JSONResponse({"mode": settings.auth, "user": user.public(), "history": history is not None}, headers={"Cache-Control": "no-store"})
        resp.set_cookie(auth.COOKIE, sessions.issue(user), max_age=sessions.ttl, httponly=True, samesite="lax",
                        secure=settings.deployed, path="/")
        return resp

    @app.post("/api/auth/logout")
    async def logout(request: Request):
        resp = JSONResponse({"ok": True})
        resp.delete_cookie(auth.COOKIE, path="/", httponly=True, samesite="lax", secure=settings.deployed)
        return resp

    # --- Job history and admin views (FM-099) -------------------------------------------------------------------

    def need_history():
        if history is None:
            raise errors.FileMillError(404, "Not found.")
        return history

    def need_admin(request: Request):
        h = need_history()
        if not request.state.user.admin:
            raise errors.admins_only()
        return h

    # --- Branding set by an admin on the page (FM-094 follow-up) --------------------------------------------------

    def admin_only(request: Request) -> None:
        user = request.state.user
        if user is None:  # sign-in is off: there are no admins, so branding comes from FILEMILL_BRAND_* only
            raise errors.FileMillError(404, "Not found.")
        if not user.admin:
            raise errors.admins_only()

    def brand_body() -> dict:
        b = brands.brand
        return {"brand": b.public(), "name": b.name, "color": b.color, "strip": b.strip, "logo": b.logo is not None,
                "custom_logo": brands.logo_file.is_file(), "customised": brands.customised, "notes": list(b.notes),
                "checks": branding.checks(b.color) if b.color else [], "tokens": branding.palette(b.color)[0] if b.color else None}

    @app.get("/api/admin/branding")
    async def get_branding(request: Request):
        admin_only(request)
        return JSONResponse(brand_body(), headers={"Cache-Control": "no-store"})

    @app.get("/api/admin/branding/check")
    async def check_branding(request: Request, color: str = ""):
        admin_only(request)
        if not branding.HEX.match(color):
            raise errors.FileMillError(400, "The main colour must look like #0E6E6B.")
        tokens, notes = branding.palette(color.upper())
        return {"tokens": tokens, "notes": notes, "checks": branding.checks(color.upper())}

    @app.post("/api/admin/branding")
    async def save_branding(request: Request):
        note(request, action="branding", target="save")
        admin_only(request)
        try:
            body = await request.json()
            name, color, strip = (str(body.get(k) or "") for k in ("name", "color", "strip"))
        except (ValueError, AttributeError):
            raise errors.bad_params("branding")
        try:
            brands.save(name, color, strip)
        except branding.BrandError as e:
            raise errors.FileMillError(400, str(e))
        return JSONResponse(brand_body(), headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/branding/logo")
    async def upload_logo(request: Request, file: UploadFile = File(...)):
        note(request, action="branding", target="logo")
        admin_only(request)
        data = await file.read(branding.MAX_LOGO_BYTES * 4 + 1)
        try:
            await run_in_threadpool(brands.set_logo, data)
        except branding.BrandError as e:
            raise errors.FileMillError(400, str(e))
        return JSONResponse(brand_body(), headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/branding/logo/remove")
    async def remove_logo(request: Request):
        note(request, action="branding", target="remove-logo")
        admin_only(request)
        brands.remove_logo()
        return JSONResponse(brand_body(), headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/branding/reset")
    async def reset_branding(request: Request):
        note(request, action="branding", target="reset")
        admin_only(request)
        brands.reset()
        return JSONResponse(brand_body(), headers={"Cache-Control": "no-store"})

    # --- Admin settings (FM-102, FM-104, FM-113, FM-107) ---------------------------------------------------------

    def settings_body() -> dict:
        return store.admin_view() | {"history": history is not None, "auth": settings.auth, "scanning": scanner is not None}

    @app.get("/api/admin/settings")
    async def get_settings(request: Request):
        admin_only(request)
        return JSONResponse(settings_body(), headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/settings")
    async def save_settings(request: Request):
        note(request, action="settings", target="save")
        admin_only(request)
        try:
            body = await request.json()
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            raise errors.bad_params("settings")
        try:
            store.save(body)
        except admin_settings.SettingsError as e:
            raise errors.FileMillError(400, str(e))
        apply_live()
        return JSONResponse(settings_body(), headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/settings/reset")
    async def reset_settings(request: Request):
        note(request, action="settings", target="reset")
        admin_only(request)
        store.reset()
        apply_live()
        return JSONResponse(settings_body(), headers={"Cache-Control": "no-store"})

    def apply_live() -> None:
        """The few settings held by long-lived objects."""
        s = cfg()
        if sessions is not None:
            sessions.ttl = int(s.session_hours * 3600)
        if history is not None:
            history.days = s.history_days

    def allowed(tool: str | None = None, fmt: str | None = None) -> None:
        """Refuse what an admin turned off (FM-104). Hiding it on the page isn't the protection; this is."""
        if tool and store.tool_off(tool):
            raise errors.turned_off(admin_settings.TOOLS.get(tool, tool))
        if fmt and store.format_off(fmt):
            raise errors.turned_off(f"converting to {fmt.upper()}")

    @app.get("/api/me/jobs")
    async def my_jobs(request: Request):
        rows = need_history().mine(request.state.user.name)
        return JSONResponse({"jobs": rows}, headers={"Cache-Control": "no-store"})

    @app.get("/api/admin/usage")
    async def admin_usage(request: Request, days: int = 7):
        if days not in (7, 30):
            raise errors.bad_params("usage")
        body = need_admin(request).usage(days)
        v = store.values
        body["prices"] = {"pdf": v.seat_pdf, "picture": v.seat_picture, "currency": v.currency}  # FM-109, set on the Settings tab
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.get("/api/admin/audit")
    async def admin_audit(request: Request, problems: bool = False):
        return JSONResponse({"rows": need_admin(request).audit(problems)}, headers={"Cache-Control": "no-store"})

    @app.get("/api/admin/audit.csv")
    async def admin_audit_csv(request: Request, problems: bool = False):
        body = need_admin(request).audit_csv(problems)
        return Response(body, media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": 'attachment; filename="filemill-audit.csv"', "Cache-Control": "no-store"})

    async def intake(request: Request, upload: UploadFile, job: Path, name: str = "input"):
        """Save, malware-scan and identify one upload into `job`."""
        src = await storage.save_upload(upload, job, cfg(), name)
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
        """Run a job with the time limit. With FILEMILL_ISOLATION=process (the default), in its own worker process
        with memory and CPU caps and no network (app/worker.py); otherwise in a thread."""
        s = cfg()
        try:
            async with job_slots:
                return await _run(fn, args, s)
        except asyncio.TimeoutError:
            raise errors.timed_out()
        except errors.FileMillError:
            raise
        except worker.Crashed as e:
            log.error("job failed in its worker: %s", e)
            raise errors.damaged()
        except Exception:
            log.exception("job failed")
            raise errors.damaged()

    async def _run(fn, args, s):
        if s.isolation == "process":
            return await asyncio.to_thread(worker.run, fn, args, s, s.job_timeout_s, s.job_memory_mb)
        return await asyncio.wait_for(run_in_threadpool(fn, *args), s.job_timeout_s)

    def send(request: Request, result: convert_mod.Result, job: Path) -> FileResponse:
        note(request, bytes_out=result.path.stat().st_size)
        headers = {"Content-Disposition": content_disposition(result.filename), "Cache-Control": "no-store"}
        if result.note:
            headers["X-FileMill-Note"] = result.note
        # No-retention mode (FM-113): the job folder (upload and result) is deleted as soon as the response is sent.
        gone = BackgroundTask(shutil.rmtree, job, ignore_errors=True) if store.values.no_retention else None
        return FileResponse(result.path, media_type=result.media_type, headers=headers, background=gone)

    async def process(request: Request, upload: UploadFile, fn, *extra):
        """A single-file job: fn(src, kind, base, job, *extra), an entry point in app/jobs.py."""
        job, src, kind = await accept(request, upload)
        try:
            result = await run_job(fn, src, kind, safe_base(upload.filename), job, *extra)
        except errors.FileMillError:
            # Nothing to download, so don't keep the upload until the TTL sweep.
            shutil.rmtree(job, ignore_errors=True)
            raise
        return send(request, result, job)

    @app.post("/api/preview")
    async def make_preview(request: Request, file: UploadFile = File(...)):
        note(request, action="preview")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(preview_mod.preview, src, kind, cfg())
        finally:
            # A preview is never downloaded, so nothing needs to wait for the TTL sweep.
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/thumbs")
    async def pdf_thumbs(request: Request, file: UploadFile = File(...)):
        note(request, action="thumbs")
        allowed(tool="pages")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(pdftools.thumbs, src, kind)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/sign-pages")
    async def pdf_sign_pages(request: Request, file: UploadFile = File(...)):
        note(request, action="sign-pages")
        allowed(tool="sign")
        job, src, kind = await accept(request, file)
        try:
            body = await run_job(pdftools.sign_pages, src, kind)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        return JSONResponse(body, headers={"Cache-Control": "no-store"})

    @app.post("/api/pdf/find")
    async def pdf_find(request: Request, file: UploadFile = File(...), params: str | None = Form(None)):
        note(request, action="find")
        allowed(tool="redact")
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
        allowed(fmt=target)
        opts = convert_options(quality, dpi, ico_sizes)
        return await process(request, file, jobs.convert, target, cfg(), opts)

    @app.post("/api/tools/{tool}")
    async def run_tool(request: Request, tool: str, file: UploadFile = File(...), params: str | None = Form(None)):
        note(request, action="tool")
        p = tools.parse_params(tool, params)
        note(request, target=tool)
        allowed(tool=tool)
        return await process(request, file, jobs.tool, tool, p, cfg())

    @app.post("/api/combine")
    async def combine(request: Request, files: list[UploadFile] = File(...)):
        note(request, action="combine", target="pdf")
        allowed(tool="combine")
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
            result = await run_job(combine_mod.combine, parts, job, cfg())
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise
        return send(request, result, job)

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
