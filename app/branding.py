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
        return {"name": self.name or None, "strip": self.strip or None, "color": self.color or None, "logo": self.logo is not None}

    def css(self) -> str:
        if not self.tokens:
            return ""
        block = lambda d: "".join(f"{k}:{v};" for k, v in d.items())  # noqa: E731
        return (f":root{{{block(self.tokens['light'])}}}\n"
                f":root[data-theme=\"dark\"]{{{block(self.tokens['dark'])}}}\n")


def palette(color: str) -> tuple[dict, list[str]]:
    """CSS tokens for both themes from one main colour, and plain-language notes on what had to change."""
    notes: list[str] = []
    on_white = contrast(color, "#FFFFFF")
    button_text = "#FFFFFF" if on_white >= AA else (LIGHT_TEXT if contrast(color, LIGHT_TEXT) >= AA else "#000000")
    if button_text != "#FFFFFF":
        notes.append(f"white text on {color} is {on_white:.1f}:1, so buttons use dark text")
    link = until(color, "#000000", [LIGHT_BG, LIGHT_BG2])
    if link != color:
        notes.append(f"{color} is too light for links on white ({min(contrast(color, LIGHT_BG), contrast(color, LIGHT_BG2)):.1f}:1); links use {link}")
    band = until(mix(color, "#000000", 0.45), "#000000", ["#FFFFFF"], 7)
    dark = until(color, "#FFFFFF", [DARK_BG, DARK_BG2])
    if dark != color:
        notes.append(f"{color} is too dark for dark mode; it's lightened to {dark}")
    dark_button_text = DARK_TEXT if contrast(dark, DARK_TEXT) >= AA else "#000000"
    light = {"--color-primary": color, "--color-primary-content": button_text, "--brand": link, "--band": band, "--tint": mix(color, "#FFFFFF", 0.13)}
    darkt = {"--color-primary": dark, "--color-primary-content": dark_button_text, "--brand": dark,
             "--band": until(mix(color, DARK_BG2, 0.3), "#000000", ["#ECEBFA"], 7), "--tint": mix(color, DARK_BG, 0.28)}
    return {"light": light, "dark": darkt}, notes


class BrandError(ValueError):
    pass


def load(name: str, color: str, strip: str, logo: str) -> Brand:
    name, color, strip, logo = name.strip(), color.strip(), strip.strip(), logo.strip()
    if len(name) > 40:
        raise BrandError("FILEMILL_BRAND_NAME can be at most 40 characters.")
    if len(strip) > 60:
        raise BrandError("FILEMILL_BRAND_STRIP can be at most 60 characters.")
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
