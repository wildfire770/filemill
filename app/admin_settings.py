"""Settings admins change on the page (FM-102, FM-104, FM-113, FM-107), saved as settings.json in the data folder.

Each saved value overrides the FILEMILL_* setting of the same name, which stays the default that "Reset to defaults"
goes back to. Secrets and infrastructure (secret key, directory and trial passwords, ClamAV, deployed mode) are not
here on purpose: they stay in the environment. Contract in docs/api.md."""
import dataclasses
import json
import logging
import re
import threading
from pathlib import Path

from .config import Settings

log = logging.getLogger("filemill.settings")

# Every tool and conversion an admin can turn off, with the name people see (and that messages use).
TOOLS = {
    "crop": "Crop & rotate", "resize": "Resize", "compress": "Compress", "clean": "Remove location", "trim": "Trim borders",
    "cutout": "Cut out", "trace": "Trace to SVG", "adjust": "Adjust photo", "blur": "Blur or pixelate", "rename": "Rename files",
    "combine": "Images → one PDF", "pages": "PDF pages", "split": "Split PDF", "protect": "Protect PDF", "redact": "Redact PDF", "sign": "Sign a PDF", "ocr": "Searchable PDF", "text": "Copy text", "password": "Create a password", "scam": "Is this message a scam?", "open": "Why won’t this file open?", "inspect": "Check a document before sending", "email": "Is this email real?", "link": "Check a link or file", "qr": "Check a QR code", "pwcheck": "Is this password safe to use?", "qrcode": "Create a QR code", "ooo": "Write an out-of-office", "invite": "Make a calendar invite", "fixtext": "Fix copied text", "chart": "Make a chart", "timeline": "Make a timeline", "background": "Meeting background", "notice": "Make a notice", "sheet": "Sign-in and sign-up sheets", "cert": "Certificates", "cards": "Name cards and badges", "labels": "Asset and stock labels", "card": "Business card to a contact", "receipts": "Receipts to an expense pack",
    "pdfcompress": "Compress PDF", "poll": "Polls and forms", "secret": "Share a secret link",
}
POLLS_OPEN_MAX, POLLS_KEEP_MAX, SECRET_DAYS_MAX = 50, 365, 90  # FileMill's defaults for the limits below
FORMATS = ["png", "jpg", "webp", "pdf", "tiff", "gif", "bmp", "ico"]
# What AI assistants can be offered (FM-101, app/mcp.py). Cut out and Redact need someone drawing on the page; Rename never uploads.
AI_TOOLS = ["convert", "combine", "crop", "resize", "compress", "clean", "trim", "adjust", "blur", "trace", "pages", "split", "protect", "pdfcompress", "sign", "ocr", "text"]


class SettingsError(ValueError):
    pass


@dataclasses.dataclass(frozen=True)
class Values:
    """What admins can change. None means "use the FILEMILL_* default"."""
    disabled_tools: tuple[str, ...] = ()
    disabled_formats: tuple[str, ...] = ()
    max_mb: int | None = None
    ttl_min: int | None = None
    no_retention: bool = False
    recent_in_browser: bool = True
    history_days: int | None = None
    session_hours: int | None = None
    editor_url: str | None = None
    editor_label: str | None = None
    user_jobs_at_once: int | None = None
    user_jobs_per_min: int | None = None
    # "What FileMill replaces" (FM-109): monthly seat prices the admin enters, for an estimate in money. No defaults.
    seat_pdf: float | None = None
    seat_picture: float | None = None
    currency: str = "$"
    # AI assistants (FM-101): off until an admin turns them on; tools listed here are kept from assistants.
    assistants: bool = False
    assistant_tools_off: tuple[str, ...] = ()
    # A notice for everyone at the top of the page (mock "FileMill App Moments" §5), e.g. an upgrade tonight.
    notice: str = ""
    # A planned update (FM-143 C): while FileMill can't be reached in this window, staff see "being updated" instead
    # of an outage. update_by is the admin who set it.
    update_from: str | None = None
    update_until: str | None = None
    update_by: str = ""
    # Company rules for Create a password (FM-121). It runs in people's browsers, so these guide what it makes;
    # nothing is checked on the server. None / False mean "no rule".
    pw_min: int | None = None
    pw_upper: bool = False
    pw_lower: bool = False
    pw_number: bool = False
    pw_symbol: bool = False
    pw_phrase: bool = True
    # "Is this email real?": the company's own email domains, so a colleague's name on an outside address stands out.
    company_domains: tuple[str, ...] = ()
    # Create tools (IK-158, IK-161): the company's offices as "City=Area/Zone" (a calendar invite shows each office's
    # time) and its holidays as dates (an out-of-office skips them when working out the day you're back).
    offices: tuple[str, ...] = ()
    holidays: tuple[str, ...] = ()
    # Polls and forms (FM-141) and secret links (FM-142). None means FileMill's own default.
    polls_open_max: int | None = None
    polls_keep_max: int | None = None
    polls_guests: bool = False
    secret_days_max: int | None = None


def check(raw: dict) -> Values:
    """Validate what an admin sent; raises SettingsError with a message for them."""
    def ints(key: str, lo: int, hi: int, what: str) -> int | None:
        v = raw.get(key)
        if v in (None, ""):
            return None
        try:
            v = int(v)
        except (TypeError, ValueError):
            raise SettingsError(f"{what} must be a whole number.")
        if not lo <= v <= hi:
            raise SettingsError(f"{what} must be between {lo} and {hi}.")
        return v

    tools = tuple(sorted(set(raw.get("disabled_tools") or [])))
    formats = tuple(sorted(set(raw.get("disabled_formats") or [])))
    if any(t not in TOOLS for t in tools) or any(f not in FORMATS for f in formats):
        raise SettingsError("That list of tools or formats wasn't valid. Reload the page and try again.")
    if len(formats) == len(FORMATS) and len(tools) == len(TOOLS):
        raise SettingsError("Leave at least one tool or format switched on, or people can't do anything.")
    ai_off = tuple(sorted(set(raw.get("assistant_tools_off") or [])))
    if any(t not in AI_TOOLS for t in ai_off):
        raise SettingsError("That list of tools or formats wasn't valid. Reload the page and try again.")
    def domains(v) -> tuple[str, ...]:
        items = v if isinstance(v, list) else re.split(r"[\s,;]+", str(v or ""))
        out = tuple(dict.fromkeys(d.strip().lower().lstrip("@") for d in items if d.strip()))
        if len(out) > 20 or any(not re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", d) for d in out):
            raise SettingsError("List the company's email domains like northfield.co.uk, separated by commas.")
        return out

    def offices(v) -> tuple[str, ...]:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
        items = v if isinstance(v, list) else re.split(r"[\n;]+", str(v or ""))
        out = []
        for item in (i.strip() for i in items):
            if not item:
                continue
            city, _, tz = item.partition("=")
            city, tz = city.strip(), tz.strip()
            try:
                if not city or len(city) > 40 or not tz:
                    raise ValueError
                ZoneInfo(tz)
            except (ValueError, ZoneInfoNotFoundError):
                raise SettingsError(f"Write each office as City=Time zone, like London=Europe/London. “{item[:60]}” isn’t one.")
            out.append(f"{city}={tz}")
        if len(out) > 12:
            raise SettingsError("List up to 12 offices.")
        return tuple(dict.fromkeys(out))

    def holidays(v) -> tuple[str, ...]:
        import datetime
        items = v if isinstance(v, list) else re.split(r"[\s,;]+", str(v or ""))
        out = []
        for item in (i.strip() for i in items if i.strip()):
            try:
                out.append(datetime.date.fromisoformat(item).isoformat())
            except ValueError:
                raise SettingsError(f"Write each holiday as a date like 2026-12-25. “{item[:30]}” isn’t one.")
        if len(out) > 100:
            raise SettingsError("List up to 100 holidays.")
        return tuple(sorted(set(out)))

    def price(key: str, what: str) -> float | None:
        v = raw.get(key)
        if v in (None, ""):
            return None
        try:
            v = round(float(v), 2)
        except (TypeError, ValueError):
            raise SettingsError(f"{what} must be a number, like 20 or 12.50.")
        if not 0 <= v <= 10000:
            raise SettingsError(f"{what} must be between 0 and 10000.")
        return v

    currency = (raw.get("currency") or "").strip() or "$"
    if len(currency) > 4:
        raise SettingsError("The currency should be a symbol or short code, like $, £, € or USD.")
    url = (raw.get("editor_url") or "").strip() or None
    if url and not url.lower().startswith(("https://", "http://")):
        raise SettingsError("The editor link must start with https:// or http://.")
    label = (raw.get("editor_label") or "").strip()[:40] or None
    notice = " ".join(str(raw.get("notice") or "").split())

    def when(key: str, what: str) -> str | None:
        v = raw.get(key)
        if not v:
            return None
        from datetime import datetime, timezone
        try:
            d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        except ValueError:
            raise SettingsError(f"{what} isn't a real date and time.")
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat(timespec="minutes").replace("+00:00", "Z")
    up_from, up_until = when("update_from", "The update's start"), when("update_until", "The update's end")
    if bool(up_from) != bool(up_until):
        raise SettingsError("Give the update both a start and an end, or neither.")
    if up_from and up_until <= up_from:
        raise SettingsError("The update ends before it starts.")
    if len(notice) > 200:
        raise SettingsError("Keep the notice to 200 characters, so it fits on one line.")
    return Values(
        disabled_tools=tools, disabled_formats=formats,
        max_mb=ints("max_mb", 1, 500, "The upload limit"),
        ttl_min=ints("ttl_min", 5, 1440, "How long results are kept"),
        no_retention=bool(raw.get("no_retention")),
        recent_in_browser=bool(raw.get("recent_in_browser", True)),
        history_days=ints("history_days", 1, 3650, "How long job history is kept"),
        session_hours=ints("session_hours", 1, 720, "How long a sign-in lasts"),
        editor_url=url, editor_label=label,
        user_jobs_at_once=ints("user_jobs_at_once", 1, 10, "Jobs at once per person"),
        user_jobs_per_min=ints("user_jobs_per_min", 10, 1000, "Jobs a minute per person"),
        seat_pdf=price("seat_pdf", "The PDF editor seat price"), seat_picture=price("seat_picture", "The picture editor seat price"),
        currency=currency,
        assistants=bool(raw.get("assistants")), assistant_tools_off=ai_off, notice=notice,
        update_from=up_from, update_until=up_until, update_by=" ".join(str(raw.get("update_by") or "").split())[:80] if up_from else "",
        pw_min=ints("pw_min", 8, 64, "The shortest password allowed"),
        pw_upper=bool(raw.get("pw_upper")), pw_lower=bool(raw.get("pw_lower")), pw_number=bool(raw.get("pw_number")),
        pw_symbol=bool(raw.get("pw_symbol")), pw_phrase=bool(raw.get("pw_phrase", True)),
        company_domains=domains(raw.get("company_domains")),
        offices=offices(raw.get("offices")), holidays=holidays(raw.get("holidays")),
        polls_open_max=ints("polls_open_max", 1, 500, "Open polls per person"),
        polls_keep_max=ints("polls_keep_max", 1, 365, "The longest a poll is kept"),
        polls_guests=bool(raw.get("polls_guests")),
        secret_days_max=ints("secret_days_max", 1, 90, "The longest a secret link lasts"),
    )


class AdminSettings:
    def __init__(self, data_dir: Path, base: Settings) -> None:
        self.file = data_dir / "settings.json"
        self.base = base
        self._lock = threading.Lock()
        self.values = self._load()
        self.effective = self._apply(self.values)

    def _load(self) -> Values:
        try:
            raw = json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return Values()
        try:
            return check(raw)
        except SettingsError as e:
            log.warning("saved settings ignored: %s", e)
            return Values()

    def _apply(self, v: Values) -> Settings:
        """The FILEMILL_* settings with the admin's changes on top."""
        b = self.base
        return dataclasses.replace(
            b, max_mb=v.max_mb or b.max_mb, ttl_min=v.ttl_min or b.ttl_min, history_days=v.history_days or b.history_days,
            session_hours=v.session_hours or b.session_hours,
            editor_url=v.editor_url if v.editor_url is not None else b.editor_url,
            editor_label=v.editor_label or b.editor_label,
            user_jobs_at_once=v.user_jobs_at_once or b.user_jobs_at_once, user_jobs_per_min=v.user_jobs_per_min or b.user_jobs_per_min)

    @property
    def customised(self) -> bool:
        return self.file.is_file()

    def save(self, raw: dict) -> Values:
        v = check(raw)
        with self._lock:
            self.file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.file.with_suffix(".tmp")
            tmp.write_text(json.dumps(dataclasses.asdict(v)), encoding="utf-8")
            tmp.replace(self.file)
            self.values, self.effective = v, self._apply(v)
        return v

    def reset(self) -> Values:
        with self._lock:
            self.file.unlink(missing_ok=True)
            self.values = Values()
            self.effective = self._apply(self.values)
        return self.values

    def polls_open_max(self) -> int:
        return self.values.polls_open_max or POLLS_OPEN_MAX

    def polls_keep_max(self) -> int:
        return self.values.polls_keep_max or POLLS_KEEP_MAX

    def secret_days_max(self) -> int:
        return self.values.secret_days_max or SECRET_DAYS_MAX

    def tool_off(self, tool: str) -> bool:
        return tool in self.values.disabled_tools

    def format_off(self, fmt: str) -> bool:
        return fmt in self.values.disabled_formats

    def assistant_tools(self) -> list[str]:
        """The tools assistants may use now: allowed for assistants and not switched off for everyone."""
        v = self.values
        on = [t for t in AI_TOOLS if t not in v.assistant_tools_off and not self.tool_off(t)]
        return [t for t in on if t != "convert" or len(v.disabled_formats) < len(FORMATS)]

    def password_rules(self) -> dict | None:
        """The company's rules for Create a password, or None when an admin hasn't set any."""
        v = self.values
        if v.pw_min is None and not (v.pw_upper or v.pw_lower or v.pw_number or v.pw_symbol) and v.pw_phrase:
            return None
        return {"min": v.pw_min or 8, "upper": v.pw_upper, "lower": v.pw_lower, "number": v.pw_number, "symbol": v.pw_symbol, "phrase": v.pw_phrase}

    def public(self) -> dict:
        """What every page needs to know (in /api/health)."""
        v = self.values
        return {"tools": list(v.disabled_tools), "formats": list(v.disabled_formats)}

    def admin_view(self) -> dict:
        v, e, b = self.values, self.effective, self.base
        return {
            "values": dataclasses.asdict(v) | {"disabled_tools": list(v.disabled_tools), "disabled_formats": list(v.disabled_formats)},
            "effective": {"max_mb": e.max_mb, "ttl_min": e.ttl_min, "history_days": e.history_days, "session_hours": e.session_hours,
                          "editor_url": e.editor_url, "editor_label": e.editor_label,
                          "user_jobs_at_once": e.user_jobs_at_once, "user_jobs_per_min": e.user_jobs_per_min},
            "defaults": {"max_mb": b.max_mb, "ttl_min": b.ttl_min, "history_days": b.history_days, "session_hours": b.session_hours,
                         "editor_url": b.editor_url, "editor_label": b.editor_label,
                         "user_jobs_at_once": b.user_jobs_at_once, "user_jobs_per_min": b.user_jobs_per_min,
                         "polls_open_max": POLLS_OPEN_MAX, "polls_keep_max": POLLS_KEEP_MAX, "secret_days_max": SECRET_DAYS_MAX},
            "tools": [{"id": k, "label": t} for k, t in TOOLS.items()], "formats": FORMATS, "customised": self.customised,
            "assistant_tools": [{"id": k, "label": "Convert" if k == "convert" else TOOLS[k]} for k in AI_TOOLS],
        }
