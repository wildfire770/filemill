"""Edit tools: crop, resize, compress, clean, trim, adjust. Contract in docs/api.md."""
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from . import errors, imaging, pdftools
from .config import Settings
from .convert import Result
from .imaging import FORMATS, HEIC, ICO, Fmt
from .sniff import Kind

SUFFIX = {"crop": "cropped", "resize": "resized", "compress": "compressed", "clean": "clean", "trim": "trimmed", "adjust": "adjusted"}
PDF_TOOLS = set(pdftools.PARAMS)
RATIOS = {"orig": None, "sq": 1.0, "32": 3 / 2, "43": 4 / 3, "169": 16 / 9}
# Rec. 709 luma, the weights CSS grayscale() uses, so server and browser results match.
GRAY = (0.2126, 0.7152, 0.0722, 0)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CropParams(_Strict):
    ratio: Literal["orig", "sq", "32", "43", "169"] = "orig"
    scale: float = Field(0.9, ge=0.3, le=1)
    cx: float = Field(0.5, ge=0, le=1)
    cy: float = Field(0.5, ge=0, le=1)
    rot: int = 0
    # Flips are in screen space, after rotation: flipH always mirrors left-right as the person sees it.
    flipH: bool = False
    flipV: bool = False
    gray: bool = False

    @field_validator("rot")
    @classmethod
    def _quarter_turns(cls, v: int) -> int:
        if v % 90:
            raise ValueError("rot must be a multiple of 90")
        return v


class ResizeParams(_Strict):
    max: int = Field(1920, ge=16, le=10000)


class CompressParams(_Strict):
    quality: int = Field(75, ge=40, le=95)


class AdjustParams(_Strict):
    """Mock 4a sliders, each -50…50 (0 = unchanged)."""
    b: int = Field(0, ge=-50, le=50)   # brightness
    c: int = Field(0, ge=-50, le=50)   # contrast
    s: int = Field(0, ge=-50, le=50)   # saturation
    w: int = Field(0, ge=-50, le=50)   # warmth


def adjust_matrix(p: AdjustParams) -> list[float]:
    """Port of adjustMatrix() in web/filemill-tools.js. Must stay identical (see tests/test_tools.py).
    One 3x4 colour matrix on 0–1 RGB, rows [r, g, b, offset]: brightness, then contrast, then saturation
    (the CSS saturate() formula), then warmth (red up and blue down, or the reverse)."""
    def mul(a: list[list[float]], b: list[list[float]]) -> list[list[float]]:  # 4x4, applies b then a
        return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

    def diag(r: float, g: float, b: float, off: float = 0.0) -> list[list[float]]:
        return [[r, 0, 0, off], [0, g, 0, off], [0, 0, b, off], [0, 0, 0, 1]]

    kb, kc, ks, kw = 1 + p.b / 100, 1 + p.c / 100, max(0.0, 1 + p.s / 50), p.w / 200
    lr, lg, lb = 0.2126, 0.7152, 0.0722
    sat = [[lr + (1 - lr) * ks, lg - lg * ks, lb - lb * ks, 0],
           [lr - lr * ks, lg + (1 - lg) * ks, lb - lb * ks, 0],
           [lr - lr * ks, lg - lg * ks, lb + (1 - lb) * ks, 0],
           [0, 0, 0, 1]]
    m = diag(kb, kb, kb)
    m = mul(diag(kc, kc, kc, 0.5 * (1 - kc)), m)
    m = mul(sat, m)
    m = mul(diag(1 + kw, 1, 1 - kw), m)
    return [m[i][j] for i in range(3) for j in range(4)]


def adjust(img: Image.Image, p: AdjustParams) -> Image.Image:
    m = adjust_matrix(p)
    pil = tuple(v * 255 if j == 3 else v for i in range(3) for j, v in enumerate(m[i * 4:i * 4 + 4]))  # offsets in 0–255
    alpha = img.convert("RGBA").getchannel("A") if imaging.has_alpha(img) else None
    out = img.convert("RGB").convert("RGB", pil)
    if alpha is not None:
        out.putalpha(alpha)
    return out


class NoParams(_Strict):
    pass


PARAMS: dict[str, type[BaseModel]] = {"crop": CropParams, "resize": ResizeParams, "compress": CompressParams, "clean": NoParams, "trim": NoParams,
                                     "adjust": AdjustParams,
                                     **pdftools.PARAMS}


def parse_params(tool: str, raw: str | None) -> BaseModel:
    if tool not in PARAMS:
        raise errors.unknown_tool(tool)
    try:
        return PARAMS[tool].model_validate_json(raw or "{}")
    except ValidationError:
        raise errors.bad_params(tool)


@dataclass(frozen=True)
class Rect:
    Wr: float
    Hr: float
    x: float
    y: float
    w: float
    h: float
    rot: int
    side: bool


def crop_rect(W: float, H: float, p: CropParams) -> Rect:
    """Port of cropRect() in web/filemill-tools.js. Must stay identical (see tests/test_tools.py)."""
    rot = ((p.rot % 360) + 360) % 360
    side = rot % 180 != 0
    Wr, Hr = (H, W) if side else (W, H)
    a = RATIOS[p.ratio] or Wr / Hr
    w = p.scale * Wr
    h = w / a
    if h > p.scale * Hr:
        h = p.scale * Hr
        w = h * a
    x = min(max(p.cx * Wr - w / 2, 0), Wr - w)
    y = min(max(p.cy * Hr - h / 2, 0), Hr - h)
    return Rect(Wr, Hr, x, y, w, h, rot, side)


def grayscale(img: Image.Image) -> Image.Image:
    """Grey copy in the same mode family (RGB/RGBA), keeping transparency."""
    alpha = img.convert("RGBA").getchannel("A") if imaging.has_alpha(img) else None
    grey = img.convert("RGB").convert("L", matrix=GRAY)
    out = Image.merge("RGB", (grey, grey, grey))
    if alpha is not None:
        out.putalpha(alpha)
    return out


def output_fmt(kind: Kind) -> tuple[Fmt, str]:
    """Tools keep the source format where FileMill can write it."""
    if kind.id == "ico":
        return FORMATS["png"], "Saved as PNG."
    if kind.id in FORMATS:
        return FORMATS[kind.id], ""
    if kind.id == "heic":
        return (HEIC, "") if imaging.HAS_HEIF else (FORMATS["jpg"], "Saved as JPG.")
    if kind.id == "ico":
        return FORMATS["png"], "Saved as PNG."
    raise errors.unknown_type()


def _out(job: Path, base: str, tool: str, fmt: Fmt) -> tuple[Path, str]:
    return job / f"output.{fmt.ext}", f"{base}_{SUFFIX[tool]}.{fmt.ext}"


def _original(src: Path, kind: Kind, base: str, tool: str, note: str) -> Result:
    fmt = FORMATS.get(kind.id) or (HEIC if kind.id == "heic" else ICO)
    return Result(src, fmt.mime, f"{base}_{SUFFIX[tool]}.{fmt.ext}", note)


def run(tool: str, params: BaseModel, src: Path, kind: Kind, base: str, job: Path, settings: Settings) -> Result:
    if tool in PDF_TOOLS:
        return pdftools.run(tool, params, src, kind, base, job)  # type: ignore[arg-type]
    if kind.family != "image":
        imaging.check_engine(kind)
        raise errors.FileMillError(415, "The edit tools work on pictures. Convert this file first.")
    imaging.check_engine(kind)
    img = imaging.open_image(src, kind, settings)
    if imaging.frames(img) > 1:
        img.seek(0)
    fmt, fmt_note = output_fmt(kind)
    notes = [fmt_note] if fmt_note else []

    def finish(out_img: Image.Image, *, quality: int | None = None, keep_exif: bool = True, as_fmt: Fmt | None = None, note: str = "") -> Result:
        f = as_fmt or fmt
        ready, lost = imaging.prepare(out_img, f)
        path, name = _out(job, base, tool, f)
        imaging.save(ready, f, path, quality=quality, keep_exif=keep_exif)
        return Result(path, f.mime, name, " ".join(n for n in [note, lost, *notes] if n))

    if tool == "crop":
        p: CropParams = params  # type: ignore[assignment]
        up = imaging.upright(img)
        r = crop_rect(up.width, up.height, p)
        turned = up.transpose({90: Image.Transpose.ROTATE_270, 180: Image.Transpose.ROTATE_180, 270: Image.Transpose.ROTATE_90}[r.rot]) if r.rot else up
        if p.flipH:
            turned = turned.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if p.flipV:
            turned = turned.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        x, y = imaging.js_round(r.x), imaging.js_round(r.y)
        w, h = max(1, imaging.js_round(r.w)), max(1, imaging.js_round(r.h))
        box = turned.crop((x, y, min(x + w, turned.width), min(y + h, turned.height)))
        if p.gray:
            box = grayscale(box)
        box.info = dict(up.info)
        return finish(box, quality=92)

    if tool == "resize":
        p: ResizeParams = params  # type: ignore[assignment]
        up = imaging.upright(img)
        if max(up.size) <= p.max:
            return _original(src, kind, base, tool, f"Already {max(up.size)} px or smaller. You get the original.")
        small = up.copy()
        small.thumbnail((p.max, p.max), Image.Resampling.LANCZOS)
        small.info = dict(up.info)
        return finish(small, quality=90)

    if tool == "compress":
        p: CompressParams = params  # type: ignore[assignment]
        res = finish(imaging.upright(img), quality=p.quality)
        if res.path.stat().st_size >= src.stat().st_size:
            return _original(src, kind, base, tool, "Already as small as it gets. You get the original.")
        return res

    if tool == "clean":
        # Turn the pixels upright first, because the orientation tag goes away with the rest of EXIF.
        up = imaging.upright(img)
        clean = up.copy()
        clean.info = {k: v for k, v in up.info.items() if k in ("icc_profile", "transparency", "dpi")}
        return finish(clean, quality=95, keep_exif=False, note="Location, camera and date data removed.")

    if tool == "adjust":
        p: AdjustParams = params  # type: ignore[assignment]
        if not (p.b or p.c or p.s or p.w):
            return _original(src, kind, base, tool, "No changes made. You get the original.")
        up = imaging.upright(img)
        out = adjust(up, p)
        out.info = dict(up.info)
        return finish(out, quality=92)

    if tool == "trim":
        if not imaging.has_alpha(img):
            return _original(src, kind, base, tool, "No transparent edges found. You get the original.")
        up = imaging.upright(img)
        bbox = up.convert("RGBA").getchannel("A").getbbox()
        if bbox is None:
            raise errors.fully_transparent()
        if bbox == (0, 0, up.width, up.height):
            return _original(src, kind, base, tool, "No transparent edges found. You get the original.")
        cut = up.crop(bbox)
        cut.info = dict(up.info)
        as_png = fmt.id in ("jpg", "bmp")
        return finish(cut, as_fmt=FORMATS["png"] if as_png else None, note="Saved as PNG to keep transparency." if as_png else "")

    raise errors.unknown_tool(tool)
