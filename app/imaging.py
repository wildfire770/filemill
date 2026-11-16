"""Shared Pillow helpers for convert.py and tools.py: opening, mode fixes and saving."""
import os
import shutil
import subprocess
import warnings
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageOps

from . import errors
from .config import Settings
from .sniff import Kind

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    HAS_HEIF = True
except ImportError:  # pragma: no cover - depends on the install
    HAS_HEIF = False

try:
    import pymupdf as fitz
    import img2pdf

    HAS_PDF = True
except ImportError:  # pragma: no cover
    HAS_PDF = False

# ImageMagick 7 is `magick`; Debian's ImageMagick 6 is `convert`. On Windows a bare `convert` is the
# disk tool, so only trust it elsewhere.
MAGICK = shutil.which("magick") or (shutil.which("convert") if os.name != "nt" else None)


@dataclass(frozen=True)
class Fmt:
    id: str
    label: str
    pil: str
    ext: str
    mime: str


FORMATS: dict[str, Fmt] = {f.id: f for f in [
    Fmt("png", "PNG", "PNG", "png", "image/png"),
    Fmt("jpg", "JPG", "JPEG", "jpg", "image/jpeg"),
    Fmt("webp", "WEBP", "WEBP", "webp", "image/webp"),
    Fmt("pdf", "PDF", "PDF", "pdf", "application/pdf"),
    Fmt("tiff", "TIFF", "TIFF", "tiff", "image/tiff"),
    Fmt("gif", "GIF", "GIF", "gif", "image/gif"),
    Fmt("bmp", "BMP", "BMP", "bmp", "image/bmp"),
    Fmt("ico", "ICO", "ICO", "ico", "image/x-icon"),
]}
# Formats the tools can write back in addition to FORMATS.
HEIC = Fmt("heic", "HEIC", "HEIF", "heic", "image/heic")
ICO = FORMATS["ico"]
ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)

ALPHA_MODES = {"RGBA", "LA", "PA", "RGBa", "La"}


def configure(settings: Settings) -> None:
    Image.MAX_IMAGE_PIXELS = settings.max_pixels
    # Pillow only warns between 1x and 2x the limit; treat the warning as a hard stop.
    warnings.simplefilter("error", Image.DecompressionBombWarning)


def check_engine(kind: Kind) -> None:
    if kind.family == "office":
        from . import office
        if not office.available():
            raise errors.engine_missing("Office", "LibreOffice")
    if kind.family == "video":
        raise errors.engine_missing("Video", "FFmpeg")
    if kind.family == "audio":
        raise errors.engine_missing("Audio", "FFmpeg")
    if kind.family == "pdf" and not HAS_PDF:
        raise errors.engine_missing("PDF", "PyMuPDF")
    if kind.id == "heic" and not HAS_HEIF:
        raise errors.engine_missing("HEIC", "pillow-heif")


def _pixel_guard(w: int, h: int, settings: Settings) -> None:
    if w * h > settings.max_pixels:
        raise errors.too_many_pixels(settings.max_pixels)


def _magick_png(src: Path) -> Path:
    out = src.with_name("magick.png")
    subprocess.run([MAGICK, str(src) + "[0]", str(out)], check=True, capture_output=True, timeout=55)
    return out


def open_image(src: Path, kind: Kind, settings: Settings) -> Image.Image:
    """Open an image upload, checking the pixel limit before decoding. Raises user-facing errors."""
    try:
        img = Image.open(src)
        _pixel_guard(*img.size, settings)
        img.load()
        return img
    except errors.FileMillError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise errors.too_many_pixels(settings.max_pixels)
    except Exception:
        if kind.id in ("ico", "tiff") and MAGICK:
            try:
                img = Image.open(_magick_png(src))
                _pixel_guard(*img.size, settings)
                img.load()
                return img
            except errors.FileMillError:
                raise
            except Exception:
                pass
        raise errors.damaged()


def frames(img: Image.Image) -> int:
    return getattr(img, "n_frames", 1)


def upright(img: Image.Image) -> Image.Image:
    """Apply EXIF orientation so phone photos aren't sideways. Keeps ICC; EXIF orientation is reset."""
    out = ImageOps.exif_transpose(img)
    return out if out is not None else img


def has_alpha(img: Image.Image) -> bool:
    return img.mode in ALPHA_MODES or "transparency" in img.info


def flatten(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    bg = Image.new("RGB", rgba.size, (255, 255, 255))
    bg.paste(rgba, mask=rgba.getchannel("A"))
    bg.info = {k: v for k, v in img.info.items() if k in ("icc_profile", "exif", "dpi")}
    return bg


def size_label(kb: int) -> str:
    """A target size as people write it: 500 KB, 2 MB. Targets are decimal (2 MB = 2,000,000 bytes), so a result
    under one fits portals that count either way."""
    return f"{kb} KB" if kb < 1000 else f"{kb / 1000:g} MB"


def bytes_label(n: int) -> str:
    """A file size the way the page shows it (filemill-engine.js kb())."""
    return f"{n} B" if n < 1024 else f"{n / 1024:.1f} KB" if n < 1048576 else f"{n / 1048576:.2f} MB"


def prepare(img: Image.Image, fmt: Fmt) -> tuple[Image.Image, str]:
    """Return an image in a mode `fmt` can store, plus a note if something was lost."""
    note = ""
    keep = {k: v for k, v in img.info.items() if k in ("icc_profile", "exif", "dpi", "duration", "loop")}
    if fmt.id in ("jpg", "bmp", "pdf"):
        if has_alpha(img):
            img, note = flatten(img), f"Transparency replaced with white for {fmt.label}."
        elif img.mode not in (("RGB", "L", "CMYK") if fmt.id == "jpg" else ("RGB", "L")):
            img = img.convert("RGB")
    elif fmt.id == "png":
        if img.mode not in ("1", "L", "LA", "P", "RGB", "RGBA", "I", "I;16"):
            img = img.convert("RGBA" if has_alpha(img) else "RGB")
    elif fmt.id in ("webp", "heic"):
        img = img.convert("RGBA" if has_alpha(img) else "RGB") if img.mode not in ("RGB", "RGBA") else img
    elif fmt.id == "gif":
        if has_alpha(img) and img.mode != "P":
            img = img.convert("RGBA")
        elif img.mode not in ("P", "L", "RGB", "RGBA"):
            img = img.convert("RGB")
    elif fmt.id == "tiff":
        if img.mode in ("PA", "La", "RGBa"):
            img = img.convert("RGBA")
    elif fmt.id == "ico":
        img = img.convert("RGBA")
    for k, v in keep.items():
        img.info.setdefault(k, v)
    return img, note


def save(img: Image.Image, fmt: Fmt, out: Path, *, quality: int | None = None, keep_exif: bool = True,
         all_frames: list[Image.Image] | None = None, ico_sizes: tuple[int, ...] | None = None) -> None:
    """Save with the right options. ICC is always kept; EXIF only when keep_exif."""
    opts: dict = {}
    icc = img.info.get("icc_profile")
    if icc and fmt.id in ("png", "jpg", "webp", "tiff", "heic"):
        opts["icc_profile"] = icc
    exif = img.info.get("exif") if keep_exif else None
    if exif and fmt.id in ("png", "jpg", "webp", "heic"):
        opts["exif"] = exif
    if fmt.id == "jpg":
        opts.update(quality=quality or 90, optimize=True)
    elif fmt.id == "webp":
        opts.update(quality=quality or 85, method=4)
    elif fmt.id == "heic":
        opts.update(quality=quality or 85)
    elif fmt.id == "png":
        if quality is not None:
            opts["optimize"] = True
    elif fmt.id == "tiff":
        opts["compression"] = "tiff_lzw"
    elif fmt.id == "gif" and quality is not None:
        opts["optimize"] = True
    elif fmt.id == "ico":
        # Pillow skips sizes bigger than the picture; square it first so icons aren't squashed.
        opts["sizes"] = [(n, n) for n in (ico_sizes or (16, 32, 48, 256))]
    if all_frames and len(all_frames) > 1 and fmt.id in ("gif", "webp"):
        opts.update(save_all=True, append_images=all_frames[1:], loop=img.info.get("loop", 0))
        if "duration" in img.info:
            opts["duration"] = img.info["duration"]
    img.save(out, fmt.pil, **opts)


def js_round(x: float) -> int:
    """Math.round from JavaScript: halves round up, also for negatives."""
    import math

    return math.floor(x + 0.5)
