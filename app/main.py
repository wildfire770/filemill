"""FastAPI app: API routes plus the static front end in web/."""
import asyncio
import contextlib
import io
import json
import logging
import re
import shutil
import time
import uuid
from pathlib import Path
from urllib.parse import quote, unquote

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from starlette.background import BackgroundTask
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from . import admin_settings, assistants as assistants_mod, audit, auth, card_read, checks, office, polls as polls_mod, secret_links, receipt_read, create_pdf, email_check, file_check, inspect_doc, mcp, ocr, branding, fairuse, jobs, worker, history as history_mod, combine as combine_mod, config, pdftools, convert as convert_mod, errors, imaging, preview as preview_mod, scan, storage, tools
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
MCP_FILES = 4  # an assistant's request can carry up to this many uploads' worth (combine)
JOB_ROUTES = ("/api/convert", "/api/tools/", "/api/combine", "/api/preview", "/api/pdf/thumbs", "/api/pdf/find", "/api/pdf/sign-pages",
              "/api/check/open", "/api/check/inspect", "/api/check/email", "/api/check/link", "/api/create/")  # fair use per person
OPEN = {"/api/health", "/api/auth/me", "/api/auth/login", "/api/auth/logout", "/api/metrics", "/api/brand.css", "/api/brand/logo"}
log = logging.getLogger("filemill")
GUEST_POLL = re.compile(r"^/api/polls/[a-z0-9]{8}(/answer|/withdraw)?$")  # checked again in the route: the poll must allow guests
POLL_COOKIE = "filemill_voter"  # sign-in off: one answer per browser (FM-141)
JSON_MAX = 512 * 1024  # bytes: the largest poll or secret-link request


def unlock_pdf(src: Path, password: str) -> None:
    """Replace a password-protected PDF with an unlocked copy, or say the password is wrong."""
    import pikepdf
    try:
        with pikepdf.open(src):
            return  # it opens without one: nothing to unlock
    except pikepdf.PasswordError:
        pass
    except pikepdf.PdfError:
        raise errors.damaged()
    try:
        with pikepdf.open(src, password=password) as pdf:
            out = src.with_name(src.stem + ".unlocked.pdf")
            pdf.save(out)
    except pikepdf.PasswordError:
        raise errors.pdf_wrong_password()
    except pikepdf.PdfError:
        raise errors.damaged()
    out.replace(src)


def _version() -> dict:
    """The installed version (from pyproject.toml, which ships in the image) and when this copy was made. FileMill
    never goes online, so it can't say whether a newer one exists."""
    import datetime
    import tomllib
    root = Path(__file__).resolve().parent.parent
    try:
        number = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    except (OSError, KeyError, ValueError):
        number = "unknown"
    try:
        made = datetime.datetime.fromtimestamp(max(p.stat().st_mtime for p in (root / "app").glob("*.py")), datetime.timezone.utc).date().isoformat()
    except ValueError:
        made = None
    return {"number": number, "since": made}


VERSION = _version()


def declared(request: Request) -> int:
    try:
        return int(request.headers.get("content-length") or 0)
    except ValueError:
        return 0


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
    # AI assistants (FM-101) need a person to act as, so only with sign-in on.
    keys = assistants_mod.Keys(settings.data_dir / "assistants.db") if signin else None
    polls = polls_mod.Polls(settings.data_dir / "polls.db", settings.secret_key.encode() if settings.secret_key else None)
    secrets_store = secret_links.Secrets(settings.data_dir / "secrets.db")
    polls_mod.KEEP_CAP[0] = store.polls_keep_max()
    mcp_clients: dict[str, str] = {}  # MCP session id → the assistant's name, for "via" in the audit log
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
                           allow_headers=["*"], expose_headers=["X-FileMill-Note", "Content-Disposition", "X-FileMill-Pages", "X-FileMill-Locked", "X-FileMill-Meta"])

    @app.middleware("http")
    async def request_id(request: Request, call_next):
        rid = uuid.uuid4().hex[:12]
        request.state.rid = rid
        path = request.url.path
        request.state.user = sessions.read(request.cookies.get(auth.COOKIE)) if sessions else None
        if sessions and path.startswith("/api/") and path not in OPEN and request.state.user is None and not GUEST_POLL.match(path):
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
        elif request.url.path == "/api/create/receipts":
            # A pack of up to 50 photos. The page shrinks them first; this leaves room for iPhone photos sent as they are.
            if length > s.max_bytes * 10 + MULTIPART_SLACK:
                return errors.FileMillError(413, f"That's more than {s.max_mb * 10} MB of photos. Make the pack in two parts.")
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
                # Office documents with LibreOffice (FM-058); media converters aren't built yet (FM-060).
                "office": office.available(),
                "ocr": ocr.available(),
                "media": False,
            },
            "limits": {"max_mb": s.max_mb, "max_pixels": settings.max_pixels, "ttl_min": s.ttl_min,
                       "session_hours": s.session_hours if signin else None},
            "retention": {"none": store.values.no_retention, "recent_in_browser": store.values.recent_in_browser},
            "disabled": store.public(),
            "assistants": keys is not None and store.values.assistants,
            "notice": store.values.notice or None,
            "update": {"from": store.values.update_from, "until": store.values.update_until, "by": store.values.update_by or None}
                      if store.values.update_until else None,
            "password_rules": store.password_rules(),
            "offices": [dict(zip(("city", "tz"), o.split("=", 1))) for o in store.values.offices],
            "holidays": list(store.values.holidays),
            "currency": store.values.currency or "$",
            "polls": {"keep_max": store.polls_keep_max(), "guests": bool(signin and store.values.polls_guests)},
            "secret_days_max": store.secret_days_max(),
            "ocr_langs": list(ocr.languages()),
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
        return store.admin_view() | {"history": history is not None, "auth": settings.auth, "scanning": scanner is not None, "version": VERSION,
                                     "changed": history.last("settings") if history is not None else None}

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
        if body.get("update_from") and body.get("update_from") != store.values.update_from:
            body["update_by"] = request.state.user.display or request.state.user.name  # who set the planned update
        elif body.get("update_from"):
            body["update_by"] = store.values.update_by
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
        polls_mod.KEEP_CAP[0] = store.polls_keep_max()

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

    # --- Polls and forms (FM-141, docs/plans/polls.md) -----------------------------------------------------------
    # Who's answering: the signed-in person, or (sign-in off) a random cookie for this browser. Who manages a poll: its
    # owner (sign-in on) or whoever holds its manage key (kept in the maker's browser, sent as X-Poll-Key).

    def poll_identity(request: Request) -> tuple[str, str | None, str | None]:
        """(identity, display name, new browser token to set or None)."""
        user = request.state.user
        if user is not None:
            return f"u:{user.name}", user.display or user.name, None
        token = request.cookies.get(POLL_COOKIE, "")
        if re.fullmatch(r"[A-Za-z0-9_-]{20,64}", token):
            return f"b:{token}", None, None
        token = polls_mod.secrets.token_urlsafe(24)
        return f"b:{token}", None, token

    def with_voter(resp: JSONResponse, token: str | None) -> JSONResponse:
        if token:
            resp.set_cookie(POLL_COOKIE, token, max_age=400 * 86400, httponly=True, samesite="lax", secure=settings.deployed, path="/")
        resp.headers["Cache-Control"] = "no-store"
        return resp

    def the_poll(poll_id: str, request: Request | None = None) -> dict:
        allowed("poll")
        p = polls.get(poll_id)
        if p is None:
            raise errors.FileMillError(404, "That poll isn't here. It may have been deleted, or the link is wrong.")
        # Without a session (sign-in on), only a poll that allows guests, where an admin lets polls do that.
        if request is not None and sessions and request.state.user is None and not (p["settings"].get("guests") and store.values.polls_guests):
            raise errors.sign_in_required()
        return p

    def manager_of(request: Request, p: dict) -> bool:
        user = request.state.user
        return polls.can_manage(p, user.name if user else None, request.headers.get("x-poll-key"))

    def must_manage(request: Request, p: dict) -> None:
        if not manager_of(request, p):
            raise errors.FileMillError(403, "Only the person who made this poll can do that.")

    async def poll_body(request: Request) -> dict:
        if declared(request) > JSON_MAX:
            raise errors.FileMillError(413, "That's too much for one poll. Use fewer or shorter questions.")
        try:
            body = await request.json()
        except ValueError:
            raise errors.FileMillError(400, "That poll didn't arrive in one piece. Try again.")
        if not isinstance(body, dict):
            raise errors.FileMillError(400, "That poll didn't arrive in one piece. Try again.")
        return body

    def poll_view(request: Request, p: dict, identity: str, manage: bool | None = None) -> dict:
        manage = manager_of(request, p) if manage is None else manage
        voter = polls.voter(p["id"], identity)
        mine = polls.mine(voter, p["id"])
        closed = polls_mod.is_closed(p)
        rows = polls.answers(p["id"]) if polls_mod.results_visible(p, manage, mine is not None) else None
        s = p["settings"]
        return {
            "poll": {k: p[k] for k in ("id", "title", "intro", "thanks", "questions", "settings", "created", "version", "count")}
                    | {"closed": closed, "closed_at": p["closed_at"], "owner": p["owner"], "delete_after": polls_mod.iso(polls_mod.delete_after(p))},
            "etag": f"{p['version']}-{int(closed)}",
            "manage": manage,
            "mine": mine["answers"] if mine else None,
            "results": polls_mod.results(p, rows, manage) if rows is not None else None,
            "results_when": None if rows is not None else s["results"],
            "auth": settings.auth,
            "link": f"/p/{p['id']}",
        }

    @app.post("/api/polls")
    async def poll_create(request: Request):
        note(request, action="poll", target="create")
        allowed("poll")
        user = request.state.user
        if user is not None and polls.count_open(user.name) >= store.polls_open_max():
            raise errors.FileMillError(429, f"You have {store.polls_open_max()} open polls. Close or delete one first.")
        try:
            clean = polls_mod.clean_poll(await poll_body(request), store.polls_keep_max())
            p, key = polls.create(clean, user.name if user else None)
        except polls_mod.PollError as e:
            raise errors.FileMillError(400, str(e))
        identity, _, token = poll_identity(request)
        return with_voter(JSONResponse({**poll_view(request, p, identity, manage=True), "key": key}), token)

    @app.post("/api/polls/mine")
    async def poll_mine(request: Request):
        allowed("poll")
        body = await poll_body(request)
        keys = body.get("keys") if isinstance(body.get("keys"), dict) else {}
        user = request.state.user
        rows = polls.owned(user.name if user else None, {str(k): str(v) for k, v in list(keys.items())[:200]})
        return JSONResponse({"polls": [{"id": p["id"], "title": p["title"], "count": p["count"], "created": p["created"],
                                        "closed": polls_mod.is_closed(p), "types": [q["type"] for q in p["questions"]],
                                        "questions": len(p["questions"]), "names": p["settings"]["names"],
                                        "delete_after": polls_mod.iso(polls_mod.delete_after(p))} for p in rows]},
                            headers={"Cache-Control": "no-store"})

    @app.get("/api/polls/{poll_id}")
    async def poll_get(request: Request, poll_id: str, v: str = ""):
        p = the_poll(poll_id, request)
        identity, _, token = poll_identity(request)
        if v and v == f"{p['version']}-{int(polls_mod.is_closed(p))}":
            return with_voter(JSONResponse({"same": True}), token)  # nothing new: the live views ask every few seconds
        return with_voter(JSONResponse(poll_view(request, p, identity)), token)

    @app.post("/api/polls/{poll_id}/answer")
    async def poll_answer(request: Request, poll_id: str):
        p = the_poll(poll_id, request)
        # Never the poll for anonymous ones: the audit log would say who answered which poll, and when.
        note(request, action="poll", target="answer" if p["settings"]["names"] == "anonymous" else f"answer {poll_id}")
        if polls_mod.is_closed(p):
            raise errors.FileMillError(409, "This poll has closed, so it can't take answers any more.")
        body = await poll_body(request)
        given = body.get("answers") if isinstance(body.get("answers"), dict) else {}
        identity, display, token = poll_identity(request)
        name = display
        if name is None and p["settings"]["names"] != "anonymous":
            name = " ".join(str(body.get("name") or "").split())[:polls_mod.MAX_NAME] or None
            if p["settings"]["names"] == "public" and not name:
                raise errors.FileMillError(400, "Type your name first: everyone sees who answered on this poll.")
        try:
            answers = {q["id"]: polls_mod.clean_answer(q, given.get(q["id"])) for q in p["questions"]}
            polls.answer(p, polls.voter(p["id"], identity), name, {k: v for k, v in answers.items() if v is not None})
        except polls_mod.PollError as e:
            raise errors.FileMillError(400, str(e))
        return with_voter(JSONResponse(poll_view(request, polls.get(poll_id), identity)), token)

    @app.post("/api/polls/{poll_id}/withdraw")
    async def poll_withdraw(request: Request, poll_id: str):
        p = the_poll(poll_id, request)
        note(request, action="poll", target="withdraw")
        if polls_mod.is_closed(p):
            raise errors.FileMillError(409, "This poll has closed, so answers can't be taken back.")
        if not p["settings"]["change"]:
            raise errors.FileMillError(409, "Answers to this poll can't be changed or taken back.")
        identity, _, token = poll_identity(request)
        polls.withdraw(p, polls.voter(p["id"], identity))
        return with_voter(JSONResponse(poll_view(request, polls.get(poll_id), identity)), token)

    @app.post("/api/polls/{poll_id}/edit")
    async def poll_edit(request: Request, poll_id: str):
        note(request, action="poll", target="edit")
        p = the_poll(poll_id)
        must_manage(request, p)
        try:
            p = polls.update(p, polls_mod.clean_poll(await poll_body(request), store.polls_keep_max()))
        except polls_mod.PollError as e:
            raise errors.FileMillError(400, str(e))
        identity, _, token = poll_identity(request)
        return with_voter(JSONResponse(poll_view(request, p, identity)), token)

    @app.post("/api/polls/{poll_id}/close")
    async def poll_close(request: Request, poll_id: str):
        note(request, action="poll", target="close")
        p = the_poll(poll_id)
        must_manage(request, p)
        body = await poll_body(request)
        p = polls.set_closed(p, body.get("closed", True) is not False)
        identity, _, token = poll_identity(request)
        return with_voter(JSONResponse(poll_view(request, p, identity)), token)

    @app.post("/api/polls/{poll_id}/clear")
    async def poll_clear(request: Request, poll_id: str):
        note(request, action="poll", target="clear")
        p = the_poll(poll_id)
        must_manage(request, p)
        polls.clear(p)
        identity, _, token = poll_identity(request)
        return with_voter(JSONResponse(poll_view(request, polls.get(poll_id), identity)), token)

    @app.post("/api/polls/{poll_id}/delete")
    async def poll_delete(request: Request, poll_id: str):
        note(request, action="poll", target="delete")
        p = the_poll(poll_id)
        must_manage(request, p)
        polls.delete(p["id"])
        return JSONResponse({"ok": True})

    @app.post("/api/polls/{poll_id}/copy")
    async def poll_copy(request: Request, poll_id: str):
        """Run it again: the same questions and settings, as a new poll with no answers."""
        note(request, action="poll", target="copy")
        p = the_poll(poll_id)
        must_manage(request, p)
        user = request.state.user
        if user is not None and polls.count_open(user.name) >= store.polls_open_max():
            raise errors.FileMillError(429, f"You have {store.polls_open_max()} open polls. Close or delete one first.")
        body = {k: p[k] for k in ("title", "intro", "thanks", "questions")} | {"settings": {**p["settings"], "closes": None,
                                                                                         "keep_days": min(p["settings"]["keep_days"], store.polls_keep_max())}}
        new, key = polls.create(polls_mod.clean_poll(body, store.polls_keep_max()), user.name if user else None, copied_from=p["id"])
        identity, _, token = poll_identity(request)
        return with_voter(JSONResponse({**poll_view(request, new, identity, manage=True), "key": key}), token)

    @app.get("/api/polls/{poll_id}/answers.csv")
    async def poll_csv(request: Request, poll_id: str):
        p = the_poll(poll_id)
        must_manage(request, p)
        if p["settings"]["names"] == "anonymous" and p["count"] < p["settings"]["threshold"]:
            raise errors.FileMillError(409, f"The answers can be saved once there are {p['settings']['threshold']}, so no one's can be worked out.")
        name = re.sub(r"[^\w .,()-]+", "", p["title"])[:80].strip() or "Poll"
        return Response(polls_mod.to_csv(p, polls.answers(p["id"])), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": content_disposition(f"{name} answers.csv"), "Cache-Control": "no-store"})

    @app.get("/api/admin/polls")
    async def admin_polls(request: Request):
        admin_only(request)
        rows = [{"id": p["id"], "title": p["title"], "owner": p["owner"], "count": p["count"], "created": p["created"],
                 "closed": polls_mod.is_closed(p), "names": p["settings"]["names"], "guests": p["settings"].get("guests", False),
                 "delete_after": polls_mod.iso(polls_mod.delete_after(p))} for p in polls.everyone()]
        return JSONResponse({"polls": rows, "secrets": secrets_store.stats()}, headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/polls/{poll_id}/delete")
    async def admin_poll_delete(request: Request, poll_id: str):
        note(request, action="poll", target="admin-delete")
        admin_only(request)
        if polls.get(poll_id) is None:
            raise errors.FileMillError(404, "That poll isn't here.")
        polls.delete(poll_id)
        return JSONResponse({"ok": True})

    @app.get("/p/{poll_id}")
    async def poll_short_link(poll_id: str):
        # The short link for sharing and QR codes. The page reads the poll from the address.
        return Response(status_code=307, headers={"Location": f"/#create-poll/{quote(poll_id[:16])}", "Cache-Control": "no-store"})

    # --- Share a secret link (FM-142) ---------------------------------------------------------------------------
    # The browser encrypts; the key stays in the link's # part. Here: ciphertext, limits and who may delete it.

    async def secret_body(request: Request) -> dict:
        if declared(request) > JSON_MAX:
            raise errors.FileMillError(413, "That's too long for a secret link. Send a file another way (or shorten the note).")
        try:
            body = await request.json()
        except ValueError:
            body = None
        if not isinstance(body, dict):
            raise errors.FileMillError(400, "That didn't arrive in one piece. Try again.")
        return body

    def secret_error(e: secret_links.SecretError) -> errors.FileMillError:
        return errors.FileMillError(e.status, str(e))

    @app.post("/api/secrets")
    async def secret_create(request: Request):
        note(request, action="secret", target="create")
        allowed("secret")
        user = request.state.user
        try:
            info, key = secrets_store.create(await secret_body(request), user.name if user else None, store.secret_days_max())
        except secret_links.SecretError as e:
            raise secret_error(e)
        return JSONResponse({**secret_links.public(info), "key": key}, headers={"Cache-Control": "no-store"})

    @app.post("/api/secrets/mine")
    async def secret_mine(request: Request):
        allowed("secret")
        body = await secret_body(request)
        keys = body.get("keys") if isinstance(body.get("keys"), dict) else {}
        user = request.state.user
        rows = secrets_store.mine(user.name if user else None, {str(k): str(v) for k, v in list(keys.items())[:200]})
        return JSONResponse({"secrets": rows}, headers={"Cache-Control": "no-store"})

    @app.get("/api/secrets/{sid}")
    async def secret_info(sid: str):
        allowed("secret")
        info = secrets_store.info(sid)
        if info is None:
            raise errors.FileMillError(404, "There's no secret at this link. Check you copied all of it.")
        return JSONResponse(secret_links.public(info), headers={"Cache-Control": "no-store"})

    @app.post("/api/secrets/{sid}/open")
    async def secret_open(request: Request, sid: str):
        note(request, action="secret", target="open")
        allowed("secret")
        body = await secret_body(request)
        try:
            out = secrets_store.open(sid, body.get("verifier"))
        except secret_links.SecretError as e:
            raise secret_error(e)
        return JSONResponse(out, headers={"Cache-Control": "no-store"})

    @app.post("/api/secrets/{sid}/delete")
    async def secret_delete(request: Request, sid: str):
        note(request, action="secret", target="delete")
        allowed("secret")
        user = request.state.user
        sender = secrets_store.can_manage(sid, user.name if user else None, request.headers.get("x-secret-key"))
        try:
            secrets_store.delete(sid, by_reader=not sender)
        except secret_links.SecretError as e:
            raise secret_error(e)
        return JSONResponse({"ok": True})

    # --- Check area (mock "FileMill Check and Fix"): "Report to IT" is logged here for admins -----------------------
    CHECKS = {"scam", "email", "link", "qr", "open", "inspect"}

    @app.post("/api/check/report")
    async def check_report(request: Request):
        if request.state.user is None:
            raise errors.FileMillError(404, "Not found.")
        h = need_history()
        try:
            b = await request.json()
            check_id, label, reason = b["check"], str(b["label"])[:80], str(b["reason"])[:300]
            evidence = [str(x)[:200] for x in (b.get("evidence") or [])][:5]
            if check_id not in CHECKS or not label.strip():
                raise ValueError
        except (ValueError, KeyError, TypeError):
            raise errors.bad_params("report")
        note(request, action="report", target=check_id)
        h.add_report(request.state.user.name, check_id, label, reason, evidence)
        return {"ok": True}

    async def check_intake(request: Request, upload: UploadFile):
        """Intake for a check: save and virus-scan, but don't refuse a file for being unknown, empty or broken:
        that's what the check is for. Malware comes back as a verdict, not an error."""
        job = storage.new_job_dir(settings)
        try:
            src = await storage.save_upload(upload, job, cfg())
            request.state.audit["files"] += 1
            request.state.audit["bytes_in"] += src.stat().st_size
            if src.stat().st_size:
                try:
                    await scan.check(scanner, src, request.state.rid)
                except errors.FileMillError as e:
                    if e.status != 422:
                        raise
                    shutil.rmtree(job, ignore_errors=True)
                    return None, None, checks.verdict("dont", "Don’t open it", "The virus scanner found malware in it. FileMill has deleted its copy.",
                                                      ["ClamAV recognised it as malware", "Opening it could harm your computer", "Delete it, and tell IT where it came from"], "Report to IT")
            return job, src, None
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise

    @app.post("/api/check/open")
    async def check_open(request: Request, file: UploadFile = File(...)):
        """Why won't this file open? (IK-135)"""
        note(request, action="check", target="open")
        allowed(tool="open")
        job, src, found = await check_intake(request, file)
        if found:
            return found
        try:
            return await run_job(checks.open_check, src, file.filename or "file")
        finally:
            shutil.rmtree(job, ignore_errors=True)

    @app.post("/api/create/card")
    async def create_card(request: Request, file: UploadFile = File(...), lang: str = Form("")):
        """Business card to a contact (IK-155): the photo is read on the server and deleted; the fields go back."""
        note(request, action="create", target="card")
        allowed(tool="card")
        if not ocr.available():
            raise errors.FileMillError(503, "Text recognition isn't set up on this FileMill server, so it can't read cards.")
        langs = ocr.languages()
        lang = lang if lang in langs else ("eng" if "eng" in langs else (langs[0] if langs else "eng"))
        job = storage.new_job_dir(settings)
        try:
            src, kind = await intake(request, file, job)
            return await run_job(card_read.read, src, kind, file.filename or "card", lang, cfg(), job, timeout=cfg().ocr_timeout_s)
        finally:
            shutil.rmtree(job, ignore_errors=True)

    def ocr_lang(lang: str) -> str:
        langs = ocr.languages()
        return lang if lang in langs else ("eng" if "eng" in langs else (langs[0] if langs else "eng"))

    @app.post("/api/create/receipt")
    async def create_receipt(request: Request, file: UploadFile = File(...), lang: str = Form("")):
        """Receipt photos to an expense pack (IK-153): read one receipt; the photo is deleted, the fields go back."""
        note(request, action="create", target="receipts")
        allowed(tool="receipts")
        if not ocr.available():
            raise errors.FileMillError(503, "Text recognition isn't set up on this FileMill server, so it can't read receipts.")
        job = storage.new_job_dir(settings)
        try:
            src, kind = await intake(request, file, job)
            month_first = (store.values.currency or "$") == "$"
            return await run_job(receipt_read.read, src, kind, file.filename or "receipt", ocr_lang(lang), cfg(), job, month_first, timeout=cfg().ocr_timeout_s)
        finally:
            shutil.rmtree(job, ignore_errors=True)

    @app.post("/api/create/receipts")
    async def create_receipts(request: Request, files: list[UploadFile] = File(...), rows: str = Form(...), title: str = Form("")):
        """The expense pack: a summary page, then each receipt straightened on its own page. Nothing is kept."""
        note(request, action="create", target="receipts")
        allowed(tool="receipts")
        try:
            data = json.loads(rows)
            assert isinstance(data, list) and len(data) == len(files) and all(isinstance(r, dict) for r in data)
        except (ValueError, AssertionError):
            raise errors.bad_params("rows")
        if not 1 <= len(files) <= 50:
            raise errors.FileMillError(400, "Make a pack of 1 to 50 receipts at a time.")
        job = storage.new_job_dir(settings)
        try:
            photos = []
            for i, f in enumerate(files):
                photos.append(await intake(request, f, job, name=f"receipt{i}"))
            clean = [{"shop": str(r.get("shop") or "")[:80], "date": str(r.get("date") or "")[:20], "total": str(r.get("total") or "")[:20],
                      "currency": str(r.get("currency") or "")[:3]} for r in data]
            pdf = await run_job(receipt_read.pack, photos, clean, str(title or "")[:80], cfg(), store.values.currency or "$", timeout=cfg().ocr_timeout_s)
        finally:
            shutil.rmtree(job, ignore_errors=True)
        name = re.sub(r'[\\/:*?"<>|]+', "", title.strip())[:60] or "Expense receipts"
        return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": content_disposition(f"{name}.pdf"), "Cache-Control": "no-store"})

    @app.post("/api/create/pdf")
    async def create_pdf_route(request: Request):
        """Create tools that make a PDF (docs/plans/create-ideas.md, batch 3): the words in, a PDF out. Nothing is
        kept: the file goes straight back, and the audit records only which kind was made."""
        raw = await request.body()
        if len(raw) > 2_000_000:
            raise errors.FileMillError(413, "That's too much to put on one set of pages. Split the list and make two.")
        try:
            o = json.loads(raw)
            assert isinstance(o, dict)
        except (ValueError, AssertionError):
            raise errors.bad_params("create")
        kind = o.get("kind")
        if kind not in create_pdf.KINDS:
            raise errors.FileMillError(400, "That isn't something FileMill can make.")
        live = request.query_params.get("preview") == "1"
        note(request, action="preview" if live else "create", target=kind)
        allowed(tool=kind)
        b = brands.brand
        o["company"], o["color"] = b.name or "", b.color or ""
        o["logo"], o["logo_kind"] = (b.logo.read_bytes(), b.logo.suffix.lower()) if b.logo is not None and b.logo.exists() else (None, None)
        if live:
            png, count = await run_job(create_pdf.preview, o)
            return Response(png, media_type="image/png", headers={"X-FileMill-Pages": str(count), "Cache-Control": "no-store"})
        data, ext, name = await run_job(create_pdf.make, o)
        return Response(data, media_type="application/zip" if ext == "zip" else "application/pdf",
                        headers={"Content-Disposition": content_disposition(name), "Cache-Control": "no-store"})

    @app.post("/api/check/link")
    async def check_link_file(request: Request, file: UploadFile = File(...)):
        """Check a link or file (IK-012): the file half. Links are checked in the browser."""
        note(request, action="check", target="link")
        allowed(tool="link")
        job, src, found = await check_intake(request, file)
        if found:
            return found
        try:
            return await run_job(file_check.file_check, src, file.filename or "file", scanner is not None)
        finally:
            shutil.rmtree(job, ignore_errors=True)

    @app.post("/api/check/open/fix")
    async def check_open_fix(request: Request, file: UploadFile = File(...), fix: str = Form(...)):
        note(request, action="tool", target="open")
        allowed(tool="open")
        job, src, found = await check_intake(request, file)
        if found:
            raise errors.malware()
        try:
            result = await run_job(checks.open_fix, src, file.filename or "file", fix, job)
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise
        return send(request, result, job)

    @app.post("/api/check/email")
    async def check_email(request: Request, file: UploadFile | None = File(None), headers: str = Form("")):
        """Is this email real? (IK-124): a .eml / .msg file, or pasted headers."""
        note(request, action="check", target="email")
        allowed(tool="email")
        if len(headers) > 200_000:
            raise errors.FileMillError(413, "That's more than email headers. Paste just the headers, or drop the email file.")
        company = list(store.values.company_domains)
        if file is None:
            return await run_job(email_check.check_email, None, headers, "", company)
        job, src, found = await check_intake(request, file)
        if found:
            return found
        try:
            return await run_job(email_check.check_email, src, "", file.filename or "email.eml", company)
        finally:
            shutil.rmtree(job, ignore_errors=True)

    @app.post("/api/check/inspect")
    async def check_inspect(request: Request, file: UploadFile = File(...)):
        """Check a document before sending (IK-126)."""
        note(request, action="check", target="inspect")
        allowed(tool="inspect")
        job, src, kind = await accept(request, file)
        try:
            return await run_job(inspect_doc.inspect, src, kind, file.filename or "document")
        finally:
            shutil.rmtree(job, ignore_errors=True)

    @app.post("/api/check/inspect/clean")
    async def check_inspect_clean(request: Request, file: UploadFile = File(...)):
        note(request, action="tool", target="inspect")
        allowed(tool="inspect")
        return await process(request, file, inspect_doc.clean_job, file.filename or "document")

    @app.get("/api/admin/reports")
    async def admin_reports(request: Request):
        return JSONResponse({"reports": need_admin(request).reports()}, headers={"Cache-Control": "no-store"})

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
            # A locked PDF sent again with its password (form field pdf_password): unlocked here, for this job only.
            # The password is never stored or logged; the unlocked copy lives in the job folder and goes with it.
            form = await request.form()
            pw = form.get("pdf_password") if "pdf_password" in form else None
            if isinstance(pw, str) and pw and kind.id == "pdf":
                await run_in_threadpool(unlock_pdf, src, pw[:1024])
            return job, src, kind
        except errors.FileMillError:
            shutil.rmtree(job, ignore_errors=True)
            raise

    async def run_job(fn, *args, timeout: float | None = None):
        """Run a job with the time limit. With FILEMILL_ISOLATION=process (the default), in its own worker process
        with memory and CPU caps and no network (app/worker.py); otherwise in a thread."""
        s = cfg()
        try:
            async with job_slots:
                return await _run(fn, args, s, timeout or s.job_timeout_s)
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

    async def _run(fn, args, s, timeout_s):
        if s.isolation == "process":
            return await asyncio.to_thread(worker.run, fn, args, s, timeout_s, s.job_memory_mb)
        return await asyncio.wait_for(run_in_threadpool(fn, *args), timeout_s)

    def send(request: Request, result: convert_mod.Result, job: Path) -> FileResponse:
        note(request, bytes_out=result.path.stat().st_size)
        headers = {"Content-Disposition": content_disposition(result.filename), "Cache-Control": "no-store"}
        if result.note:
            headers["X-FileMill-Note"] = result.note
        if result.meta:
            headers["X-FileMill-Meta"] = json.dumps(result.meta, ensure_ascii=True, separators=(",", ":"))[:6000]
        # No-retention mode (FM-113): the job folder (upload and result) is deleted as soon as the response is sent.
        gone = BackgroundTask(shutil.rmtree, job, ignore_errors=True) if store.values.no_retention else None
        return FileResponse(result.path, media_type=result.media_type, headers=headers, background=gone)

    async def process(request: Request, upload: UploadFile, fn, *extra, timeout: float | None = None):
        """A single-file job: fn(src, kind, base, job, *extra), an entry point in app/jobs.py."""
        job, src, kind = await accept(request, upload)
        try:
            result = await run_job(fn, src, kind, safe_base(upload.filename), job, *extra, timeout=timeout)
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

    # --- AI assistants (FM-101): personal access keys, and MCP at /mcp ---------------------------------------------

    def need_keys() -> assistants_mod.Keys:
        if keys is None:
            raise errors.FileMillError(404, "Not found.")
        return keys

    @app.get("/api/assistants")
    async def my_assistants(request: Request):
        k = need_keys()
        return JSONResponse({"enabled": store.values.assistants, "keys": k.mine(request.state.user.name)}, headers={"Cache-Control": "no-store"})

    @app.post("/api/assistants/keys")
    async def new_key(request: Request):
        k = need_keys()
        note(request, action="assistant-key", target="create")
        if not store.values.assistants:
            raise errors.assistants_off()
        try:
            body = await request.json()
        except ValueError:
            body = {}
        name = " ".join(str(body.get("name") or "").split())[:60] if isinstance(body, dict) else ""
        if not name:
            raise errors.FileMillError(400, "Give the key a name, like \"Claude on my laptop\".")
        made = k.create(request.state.user.name, name)
        if made is None:
            raise errors.FileMillError(400, f"You can have up to {assistants_mod.MAX_KEYS_PER_PERSON} keys. Remove one you don't use first.")
        row, key = made
        return JSONResponse({**row, "key": key}, headers={"Cache-Control": "no-store"})

    @app.post("/api/assistants/keys/{key_id}/remove")
    async def remove_my_key(request: Request, key_id: int):
        note(request, action="assistant-key", target="remove")
        if not need_keys().remove(key_id, request.state.user.name):
            raise errors.FileMillError(404, "That key was already removed.")
        return JSONResponse({"ok": True})

    @app.get("/api/admin/assistants")
    async def all_keys(request: Request):
        admin_only(request)
        return JSONResponse({"keys": need_keys().everyone()}, headers={"Cache-Control": "no-store"})

    @app.post("/api/admin/assistants/keys/{key_id}/remove")
    async def remove_any_key(request: Request, key_id: int):
        admin_only(request)
        note(request, action="assistant-key", target="remove")
        if not need_keys().remove(key_id):
            raise errors.FileMillError(404, "That key was already removed.")
        return JSONResponse({"ok": True})

    @app.post("/api/admin/assistants/remove-all")
    async def remove_all_keys(request: Request):
        admin_only(request)
        note(request, action="assistant-key", target="remove-all")
        return JSONResponse({"removed": need_keys().remove_all()})

    def client_name(info: dict) -> str:
        raw = " ".join(str(info.get("title") or info.get("name") or "").split())[:40]
        low = raw.lower()
        return "Claude" if "claude" in low else "Copilot" if "copilot" in low else raw or "an assistant"

    async def read_capped(request: Request, limit: int) -> bytes | None:
        buf = bytearray()
        async for chunk in request.stream():
            buf += chunk
            if len(buf) > limit:
                return None
        return bytes(buf)

    @app.api_route("/mcp", methods=["GET", "DELETE"])
    async def mcp_other(request: Request):
        return Response(status_code=405, headers={"Allow": "POST"})  # answers come back as JSON, so there's no event stream

    @app.post("/mcp")
    async def mcp_post(request: Request):
        if keys is None or not store.values.assistants:
            e = errors.assistants_off()
            return JSONResponse({"detail": e.detail}, status_code=e.status)
        auth_header = request.headers.get("authorization", "")
        user = keys.lookup(auth_header[7:].strip()) if auth_header[:7].lower() == "bearer " else None
        if user is None:
            return JSONResponse({"detail": "This needs your FileMill access key, sent as \"Authorization: Bearer fm_…\". Make one on the AI assistants page."},
                                status_code=401, headers={"WWW-Authenticate": 'Bearer realm="FileMill"'})
        s = cfg()
        raw = await read_capped(request, s.max_bytes * MCP_FILES * 4 // 3 + MULTIPART_SLACK)  # base64 is a third bigger
        if raw is None:
            e = errors.too_big(s.max_mb)
            return JSONResponse({"detail": e.detail}, status_code=e.status)
        try:
            msg = json.loads(raw)
        except ValueError:
            return JSONResponse(mcp.error(None, -32700, "Parse error."), status_code=400)
        sid = request.headers.get("mcp-session-id")
        via = mcp_clients.get(sid or "", "an assistant")
        formats = [f for f in admin_settings.FORMATS if not store.format_off(f)]
        reply, info = await mcp.handle(msg, store.assistant_tools(), formats, lambda name, args: mcp_call(request, user, via, name, args))
        if reply is None:
            return Response(status_code=202)
        headers = {}
        if info is not None:
            sid = uuid.uuid4().hex
            if len(mcp_clients) > 5000:
                mcp_clients.pop(next(iter(mcp_clients)))
            mcp_clients[sid] = client_name(info)
            headers["Mcp-Session-Id"] = sid
        return JSONResponse(reply, headers=headers)

    async def mcp_call(request: Request, user: str, via: str, name: str, args: dict) -> dict:
        """One tool call from an assistant, through the same route as the page, recorded like any other job."""
        rec = request.state.audit = audit.new_record(request.state.rid, user)
        rec["via"] = via
        started, status, s = time.perf_counter(), 200, cfg()
        refused = fair.enter(user, s.user_jobs_at_once, s.user_jobs_per_min)
        if refused is not None:
            note(request, action="tool" if name not in ("convert", "combine") else name, target=name, error=refused.reason)
            done(audit.finish(rec, refused.status, started))
            return mcp.tool_error(refused.detail)
        try:
            def upload(f) -> UploadFile:
                fname, data = mcp.decode(f)
                if len(data) > s.max_bytes:
                    raise errors.too_big(s.max_mb)
                return UploadFile(io.BytesIO(data), size=len(data), filename=fname)

            if name == "combine":
                files = args.get("files")
                if not isinstance(files, list):
                    raise ValueError("`files` should be a list of files.")
                resp = await combine(request, [upload(f) for f in files])
            elif name == "convert":
                q, d = args.get("quality"), args.get("dpi")
                resp = await convert(request, upload(args.get("file")), to=str(args.get("to") or ""), format=None,
                                     quality=str(q) if q is not None else None, dpi=str(d) if d is not None else None, ico_sizes=None)
            else:
                resp = await run_tool(request, name, upload(args.get("file")), json.dumps(args.get("params") or {}))
            path = Path(resp.path)
            data = path.read_bytes()
            fname = unquote(resp.headers["content-disposition"].split("UTF-8''", 1)[1])
            shutil.rmtree(path.parent, ignore_errors=True)  # handed back in the answer: nothing to download later
            return mcp.result_content(fname, resp.media_type, data, resp.headers.get("x-filemill-note", ""))
        except errors.FileMillError as e:
            status = e.status
            note(request, error=e.reason)
            return mcp.tool_error(e.detail)
        except ValueError as e:
            status = 400
            note(request, error="bad_request")
            return mcp.tool_error(str(e))
        finally:
            fair.leave(user)
            done(audit.finish(rec, status, started))

    @app.post("/api/convert")
    async def convert(request: Request, file: UploadFile = File(...), to: str | None = Form(None), format: str | None = Form(None),
                      quality: str | None = Form(None), dpi: str | None = Form(None), ico_sizes: str | None = Form(None),
                      strip: str | None = Form(None)):
        target = (to or format or "").strip().lower()
        if target == "jpeg":
            target = "jpg"
        note(request, action="convert")
        if target not in imaging.FORMATS:
            raise errors.unknown_format(target)
        note(request, target=target)
        allowed(fmt=target)
        opts = convert_options(quality, dpi, ico_sizes, strip)
        ext = Path(file.filename or "").suffix.lower().lstrip(".")
        if re.fullmatch(r"[a-z0-9]{1,5}", ext):
            opts = opts.model_copy(update={"ext": ext})
        return await process(request, file, jobs.convert, target, cfg(), opts)

    @app.post("/api/tools/{tool}")
    async def run_tool(request: Request, tool: str, file: UploadFile = File(...), params: str | None = Form(None)):
        note(request, action="tool")
        p = tools.parse_params(tool, params)
        note(request, target=tool)
        allowed(tool=tool)
        return await process(request, file, jobs.tool, tool, p, cfg(), timeout=cfg().ocr_timeout_s if tool in ocr.PARAMS else None)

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


def convert_options(quality: str | None, dpi: str | None, ico_sizes: str | None, strip: str | None = None) -> convert_mod.Options:
    raw: dict = {"strip": strip in ("1", "true", "on")}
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
