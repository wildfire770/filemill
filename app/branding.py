"""Company branding (FM-094, mock 6b): name, main colour, logo and strip text from FILEMILL_BRAND_* settings.

The main colour is never used blindly. Every colour derived from it is checked against WCAG 2.2 AA (4.5:1 for text):
buttons get dark text when white text fails, link colours are darkened (light theme) or lightened (dark theme)
until they pass, and the header band is a dark shade that white text can sit on. Each adjustment is logged."""
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

log = logging.getLogger("filemill.branding")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
LOGO_TYPES = {".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
MAX_LOGO_BYTES = 512 * 1024
# The page's own surfaces and text (web/styles.css), which branded colours must read against.
LIGHT_BG, LIGHT_BG2, LIGHT_TEXT = "#FFFFFF", "#F6F6FB", "#15132E"
DARK_BG, DARK_BG2, DARK_TEXT = "#16142E", "#0D0C1F", "#120F33"
AA = 4.5


def _rgb(h: str) -> tuple[float, float, float]:
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))  # type: ignore[return-value]


def _hex(rgb) -> str:
    return "#" + "".join(f"{round(max(0.0, min(1.0, c)) * 255):02X}" for c in rgb)


def luminance(h: str) -> float:
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(c) for c in _rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: str, b: str) -> float:
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def mix(a: str, b: str, t: float) -> str:
    """t of colour a, the rest b."""
    return _hex(x * t + y * (1 - t) for x, y in zip(_rgb(a), _rgb(b)))


def until(colour: str, towards: str, against: list[str], ratio: float = AA) -> str:
    """Move `colour` towards black or white in small steps until it reaches `ratio` against every background."""
    for i in range(0, 101):
        c = mix(towards, colour, i / 100)
        if all(contrast(c, bg) >= ratio for bg in against):
            return c
    return towards


@dataclass(frozen=True)
class Brand:
    name: str = ""
    color: str = ""
    strip: str = ""
    logo: Path | None = None
    tokens: dict = field(default_factory=dict)  # {"light": {...}, "dark": {...}} CSS custom properties
    notes: tuple[str, ...] = ()

    @property
    def active(self) -> bool:
        return bool(self.name or self.color or self.strip or self.logo)

    def public(self) -> dict | None:
        if not self.active:
            return None
        # rev changes whenever the logo file does, so the page can ask for the new one.
        rev = int(self.logo.stat().st_mtime) if self.logo is not None and self.logo.exists() else 0
        return {"name": self.name or None, "strip": self.strip or None, "color": self.color or None, "logo": self.logo is not None, "rev": rev}

    def css(self) -> str:
        if not self.tokens:
            return ""
        block = lambda d: "".join(f"{k}:{v};" for k, v in d.items())  # noqa: E731
        return (f":root{{{block(self.tokens['light'])}}}\n"
                f":root[data-theme=\"dark\"]{{{block(self.tokens['dark'])}}}\n")


def neutrals(color: str) -> tuple[dict, dict]:
    """The page's greys and dark-mode surfaces, tinted slightly towards the main colour, the way FileMill's own Ink
    theme is tinted towards its purple. Without this, branded pages keep a purple cast in their backgrounds."""
    t = lambda base, k: mix(color, base, k)  # noqa: E731
    light = {"--color-base-100": "#FFFFFF", "--color-base-200": t("#F6F6F7", 0.04), "--color-base-300": t("#ECECEF", 0.07),
             "--line": t("#DBDBE0", 0.09), "--color-base-content": t("#141418", 0.10), "--muted": t("#56565E", 0.12)}
    dark = {"--color-base-100": t("#151517", 0.10), "--color-base-200": t("#0C0C0E", 0.08), "--color-base-300": t("#1E1E22", 0.12),
            "--line": t("#2C2C33", 0.16), "--color-base-content": t("#EDEDF0", 0.05), "--muted": t("#A3A3AD", 0.10)}
    # Body text and muted text must stay readable on every surface they sit on.
    for theme, towards in ((light, "#000000"), (dark, "#FFFFFF")):
        surfaces = [theme["--color-base-100"], theme["--color-base-200"], theme["--color-base-300"]]
        theme["--color-base-content"] = until(theme["--color-base-content"], towards, surfaces, 7)
        theme["--muted"] = until(theme["--muted"], towards, surfaces, AA)
    return light, dark


def palette(color: str) -> tuple[dict, list[str]]:
    """CSS tokens for both themes from one main colour, and plain-language notes on what had to change."""
    notes: list[str] = []
    light, darkt = neutrals(color)
    lbg = [light["--color-base-100"], light["--color-base-200"]]
    dbg = [darkt["--color-base-100"], darkt["--color-base-200"]]
    on_white = contrast(color, "#FFFFFF")
    button_text = "#FFFFFF" if on_white >= AA else (light["--color-base-content"] if contrast(color, light["--color-base-content"]) >= AA else "#000000")
    if button_text != "#FFFFFF":
        notes.append(f"white text on {color} is {on_white:.1f}:1, so buttons use dark text")
    link = until(color, "#000000", lbg)
    if link != color:
        notes.append(f"{color} is too light for links on white ({min(contrast(color, b) for b in lbg):.1f}:1); links use {link}")
    band = until(mix(color, "#000000", 0.45), "#000000", ["#FFFFFF"], 7)
    dark = until(color, "#FFFFFF", dbg)
    if dark != color:
        notes.append(f"{color} is too dark for dark mode; it's lightened to {dark}")
    dark_text = darkt["--color-base-200"]
    dark_button_text = dark_text if contrast(dark, dark_text) >= AA else "#000000"
    dark_band = until(mix(color, darkt["--color-base-200"], 0.3), "#000000", ["#EDEDF0"], 7)
    light.update({"--color-primary": color, "--color-primary-content": button_text, "--brand": link, "--band": band,
                  "--tint": mix(color, "#FFFFFF", 0.13), "--onBand": "#FFFFFF",
                  "--onBandMuted": until(mix(color, "#FFFFFF", 0.18), "#FFFFFF", [band], AA)})
    darkt.update({"--color-primary": dark, "--color-primary-content": dark_button_text, "--brand": dark, "--band": dark_band,
                  "--tint": mix(color, darkt["--color-base-100"], 0.28), "--onBand": "#EDEDF0",
                  "--onBandMuted": until(mix(color, "#EDEDF0", 0.18), "#FFFFFF", [dark_band], AA)})
    return {"light": light, "dark": darkt}, notes


class BrandError(ValueError):
    pass


def load(name: str, color: str, strip: str, logo: str) -> Brand:
    name, color, strip, logo = name.strip(), color.strip(), strip.strip(), logo.strip()
    if len(name) > 40:
        raise BrandError("FILEMILL_BRAND_NAME can be at most 40 characters.")
    if len(strip) > 90:
        raise BrandError("FILEMILL_BRAND_STRIP can be at most 90 characters.")
    if color and not HEX.match(color):
        raise BrandError(f"FILEMILL_BRAND_COLOR must look like #4B3FD6, not {color!r}.")
    path = None
    if logo:
        path = Path(logo)
        if path.suffix.lower() not in LOGO_TYPES:
            raise BrandError("FILEMILL_BRAND_LOGO must be an .svg, .png, .jpg or .webp file.")
        if not path.is_file():
            raise BrandError(f"FILEMILL_BRAND_LOGO points at {logo!r}, which isn't a file FileMill can read.")
        if path.stat().st_size > MAX_LOGO_BYTES:
            raise BrandError("FILEMILL_BRAND_LOGO must be under 512 KB.")
    tokens, notes = palette(color.upper()) if color else ({}, [])
    for n in notes:
        log.info("branding: %s", n)
    return Brand(name, color.upper(), strip, path, tokens, tuple(notes))


def checks(color: str) -> list[dict]:
    """The readability rows the admin screen shows under its preview (mock 6b): what was measured and what FileMill does."""
    t, _ = palette(color)
    on_white = contrast(color, "#FFFFFF")
    on_dark = min(contrast(color, DARK_BG), contrast(color, DARK_BG2))
    link = min(contrast(color, LIGHT_BG), contrast(color, LIGHT_BG2))
    return [
        {"label": "White text on buttons", "ratio": round(on_white, 1), "ok": on_white >= AA,
         "verdict": "Pass" if on_white >= AA else "Dark text used"},
        {"label": "Links on white", "ratio": round(link, 1), "ok": link >= AA,
         "verdict": "Pass" if link >= AA else f"Darkened to {t['light']['--brand']}"},
        {"label": "Links in dark mode", "ratio": round(on_dark, 1), "ok": on_dark >= AA,
         "verdict": "Pass" if on_dark >= AA else f"Lightened to {t['dark']['--brand']}"},
    ]


class BrandStore:
    """Branding an admin sets on the page (FM-094 follow-up), saved as branding.json and brand-logo.png in the data
    folder. Saved values win over the FILEMILL_BRAND_* settings, which stay as the defaults that "Reset" goes back to."""

    def __init__(self, data_dir: Path, name: str, color: str, strip: str, logo: str) -> None:
        import threading
        self.dir = data_dir
        self.file = data_dir / "branding.json"
        self.logo_file = data_dir / "brand-logo.png"
        self.defaults = {"name": name.strip(), "color": color.strip().upper(), "strip": strip.strip(), "logo": logo.strip()}
        self._lock = threading.Lock()
        self.brand = self._build()

    def _saved(self) -> dict:
        import json
        try:
            return json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def _build(self) -> Brand:
        s = self._saved()
        v = {k: s.get(k, self.defaults[k]) for k in ("name", "color", "strip")}
        logo = str(self.logo_file) if s.get("logo") and self.logo_file.is_file() else ("" if s.get("logo") is False else self.defaults["logo"])
        try:
            return load(v["name"], v["color"], v["strip"], logo)
        except BrandError as e:
            log.warning("saved branding ignored: %s", e)
            return load(self.defaults["name"], self.defaults["color"], self.defaults["strip"], self.defaults["logo"])

    @property
    def customised(self) -> bool:
        return self.file.is_file()

    def save(self, name: str, color: str, strip: str) -> Brand:
        """Check, then save the text and colour. Raises BrandError with a message for the admin."""
        import json
        name, color, strip = name.strip(), color.strip().upper(), strip.strip()
        if len(name) > 40:
            raise BrandError("The company name can be at most 40 characters.")
        if len(strip) > 90:
            raise BrandError("The welcome line can be at most 90 characters.")
        if color and not HEX.match(color):
            raise BrandError("The main colour must look like #0E6E6B.")
        with self._lock:
            s = self._saved()
            s.update(name=name, color=color, strip=strip)
            self._write(json.dumps(s))
            self.brand = self._build()
        return self.brand

    def set_logo(self, data: bytes) -> Brand:
        """A PNG, JPG or WEBP upload, re-saved as a clean PNG (at most 400 px on the long side). No SVG: an uploaded
        SVG can carry script."""
        import io
        import json
        from PIL import Image, UnidentifiedImageError
        if len(data) > MAX_LOGO_BYTES * 4:
            raise BrandError("The logo must be under 2 MB.")
        try:
            img = Image.open(io.BytesIO(data))
            if img.format not in ("PNG", "JPEG", "WEBP"):
                raise BrandError("Upload the logo as a PNG, JPG or WEBP picture.")
            img.load()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise BrandError("Upload the logo as a PNG, JPG or WEBP picture.")
        img = img.convert("RGBA")
        img.thumbnail((400, 400))
        with self._lock:
            self.dir.mkdir(parents=True, exist_ok=True)
            tmp = self.logo_file.with_suffix(".tmp")
            img.save(tmp, "PNG", optimize=True)
            tmp.replace(self.logo_file)
            s = self._saved()
            s["logo"] = True
            self._write(json.dumps(s))
            self.brand = self._build()
        return self.brand

    def remove_logo(self) -> Brand:
        import json
        with self._lock:
            self.logo_file.unlink(missing_ok=True)
            s = self._saved()
            s["logo"] = False  # also hides a logo set by FILEMILL_BRAND_LOGO
            self._write(json.dumps(s))
            self.brand = self._build()
        return self.brand

    def reset(self) -> Brand:
        with self._lock:
            self.file.unlink(missing_ok=True)
            self.logo_file.unlink(missing_ok=True)
            self.brand = self._build()
        return self.brand

    def _write(self, text: str) -> None:
        self.dir.mkdir(parents=True, exist_ok=True)
        tmp = self.file.with_suffix(".tmp")
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(self.file)
