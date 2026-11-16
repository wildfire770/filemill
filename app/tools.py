"""Edit tools: crop, resize, compress, clean, trim, adjust, cut out, trace. Contract in docs/api.md."""
import io
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import vtracer
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from . import errors, imaging, ocr, pdftools
from .config import Settings
from .convert import Result
from .imaging import FORMATS, HEIC, ICO, Fmt
from .sniff import Kind

SUFFIX = {"crop": "cropped", "resize": "resized", "compress": "compressed", "clean": "clean", "trim": "trimmed", "adjust": "adjusted", "cutout": "cutout", "trace": "traced", "blur": "blurred"}
PDF_TOOLS = set(pdftools.PARAMS)
# Trace to SVG (FM-067): pictures are traced at up to TRACE_PX on the long side (more only adds noise and time),
# and a result over TRACE_MAX_MB means the picture is a photo, not a logo.
TRACE_PX = 1200
TRACE_MAX_MB = 15
# vtracer settings per detail level: speckle size dropped (px), colour precision (bits), gap between colour layers.
TRACE_DETAIL = {"simple": (10, 4, 32), "balanced": (4, 6, 16), "detailed": (2, 7, 8)}
WAND_PX = 1000  # the magic wand finds connected areas at this size, then sharpens the edges at full resolution
RATIOS = {"orig": None, "free": None, "sq": 1.0, "32": 3 / 2, "43": 4 / 3, "169": 16 / 9}
# Rec. 709 luma, the weights CSS grayscale() uses, so server and browser results match.
GRAY = (0.2126, 0.7152, 0.0722, 0)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CropParams(_Strict):
    ratio: Literal["orig", "free", "sq", "32", "43", "169", "size"] = "orig"
    # "size" (FM-143): an exact output size in pixels; the frame takes its shape and the result is resized to it.
    ow: int | None = Field(None, ge=16, le=10000)
    oh: int | None = Field(None, ge=16, le=10000)
    scale: float = Field(0.9, ge=0.05, le=1)
    # "free" (FM-074): the frame's own width and height, as fractions of the turned picture, set with the handles.
    fw: float = Field(0.9, ge=0.02, le=1)
    fh: float = Field(0.9, ge=0.02, le=1)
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
    # Shrink to a target size (FM-116): when set, FileMill picks the quality (and, if it must, the dimensions).
    target_kb: int | None = Field(None, ge=20, le=500_000)


# Shrink to a target size: quality first (lossy formats), then the dimensions, down to these floors.
SHRINK_QUALITY = (40, 92)
SHRINK_MIN_SIDE = 320


def shrink(up: Image.Image, fmt: Fmt, target: int, out: Path) -> tuple[int | None, tuple[int, int]] | int:
    """Write the best-looking version of `up` that fits in `target` bytes to `out`. Returns (quality, size), with
    quality None for lossless formats, or the smallest size reached when nothing fits. Mirrored in filemill-tools.js."""
    lossy = fmt.id in ("jpg", "webp", "heic")

    def enc(im: Image.Image, q: int) -> int:
        ready, _ = imaging.prepare(im, fmt)
        imaging.save(ready, fmt, out, quality=q)
        return out.stat().st_size

    longest, scale, smallest = max(up.size), 1.0, None
    while True:
        if scale < 1:
            im = up.resize((max(1, round(up.width * scale)), max(1, round(up.height * scale))), Image.Resampling.LANCZOS)
            im.info = dict(up.info)
        else:
            im = up
        lo, hi = SHRINK_QUALITY
        size = enc(im, lo if lossy else 90)  # 90 turns on PNG/GIF optimising; lossless formats ignore it otherwise
        if size <= target:
            if not lossy:
                return None, im.size
            best = lo
            lo += 1
            while lo <= hi:  # the highest quality that still fits
                mid = (lo + hi) // 2
                if enc(im, mid) <= target:
                    best, lo = mid, mid + 1
                else:
                    hi = mid - 1
            enc(im, best)
            return best, im.size
        smallest = size if smallest is None else min(smallest, size)
        if longest * scale <= SHRINK_MIN_SIDE:
            return smallest
        scale = max(scale * min(0.9, max(0.5, (target / size) ** 0.5 * 0.95)), SHRINK_MIN_SIDE / longest)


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


class Area(_Strict):
    """A box on the upright picture, as fractions 0–1."""
    x0: float = Field(ge=0, le=1)
    y0: float = Field(ge=0, le=1)
    x1: float = Field(ge=0, le=1)
    y1: float = Field(ge=0, le=1)


class BlurParams(_Strict):
    """Blur or pixelate part of a picture (FM-106): faces, number plates, details."""
    boxes: list[Area] = Field(min_length=1, max_length=50)
    style: Literal["blur", "pixelate", "box"] = "blur"


def blur_areas(img: Image.Image, p: BlurParams) -> Image.Image:
    """Change the pixels inside each box for good. Strong on purpose: a light blur over text can sometimes be read back.
    Mirrored in filemill-tools.js."""
    out = img.convert("RGBA" if imaging.has_alpha(img) else "RGB")
    W, H = out.size
    for b in p.boxes:
        x0, x1 = sorted((round(b.x0 * W), round(b.x1 * W)))
        y0, y1 = sorted((round(b.y0 * H), round(b.y1 * H)))
        if x1 - x0 < 1 or y1 - y0 < 1:
            continue
        region, side = out.crop((x0, y0, x1, y1)), max(1, min(x1 - x0, y1 - y0))
        if p.style == "box":
            region = Image.new(out.mode, region.size, (0, 0, 0, 255) if out.mode == "RGBA" else (0, 0, 0))
        elif p.style == "pixelate":
            block = max(6, side // 8, max(W, H) // 120)
            small = region.resize((max(1, region.width // block), max(1, region.height // block)), Image.Resampling.BILINEAR)
            region = small.resize(region.size, Image.Resampling.NEAREST)
        else:
            # Shrink, blur and grow again: as strong as a huge Gaussian blur, but quick on big photos.
            radius = max(8, side // 6)
            k = max(1, radius // 8)
            small = region.resize((max(1, region.width // k), max(1, region.height // k)), Image.Resampling.BILINEAR)
            region = small.filter(ImageFilter.GaussianBlur(max(1, radius / k))).resize(region.size, Image.Resampling.BILINEAR)
        out.paste(region, (x0, y0))
    return out


def _unit_points(v: list[tuple[float, float]]) -> list[tuple[float, float]]:
    if any(not (-0.01 <= c <= 1.01) for pt in v for c in pt):  # NaN fails too
        raise ValueError("points must be 0–1")
    return [(min(max(x, 0.0), 1.0), min(max(y, 0.0), 1.0)) for x, y in v]


class Shape(_Strict):
    """Another outline combined with the selection (FM-084): added to it, taken out of it, or kept only where they overlap."""
    op: Literal["add", "subtract", "intersect"]
    points: list[tuple[float, float]] = Field(min_length=3, max_length=4000)

    @field_validator("points")
    @classmethod
    def _inside(cls, v: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return _unit_points(v)


class CutoutParams(_Strict):
    """Lasso cut-out (FM-051, mock 5a) and magic wand (FM-080). `points` is the closed outline as fractions 0–1 of the
    upright picture (the browser smooths freehand drawing before sending it), so the server can mask at full resolution.
    `wand` holds the places clicked with the magic wand; each selects the connected area of similar colour around it.
    The selection is the outline and the wand areas together."""
    points: list[tuple[float, float]] = Field(default_factory=list, max_length=4000)
    wand: list[tuple[float, float]] = Field(default_factory=list, max_length=20)
    tolerance: int = Field(32, ge=0, le=100)
    keep: Literal["in", "out"] = "in"
    feather: int = Field(0, ge=0, le=10)  # px at full resolution
    background: Literal["transparent", "white"] = "transparent"
    extra: list[Shape] = Field(default_factory=list, max_length=20)  # in order, after the outline and the wand
    # "Remove a plain background" (FM-143): the wand takes its colour from everywhere in the picture, connected or not
    # (the white inside an O goes too).
    everywhere: bool = False

    @field_validator("points", "wand")
    @classmethod
    def _inside(cls, v: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return _unit_points(v)

    @model_validator(mode="after")
    def _something(self) -> "CutoutParams":
        if not self.wand and len(self.points) < 3:
            raise ValueError("draw an outline or use the magic wand")
        if 0 < len(self.points) < 3:
            raise ValueError("an outline needs at least 3 points")
        return self


def _similar(img: Image.Image, colour: tuple[int, ...], limit: int) -> Image.Image:
    """255 where every channel (RGBA) is within `limit` of `colour`, else 0. similarTo() in web/filemill-tools.js is the same rule."""
    diff = None
    for band, c in zip(img.split(), colour):
        d = ImageChops.difference(band, Image.new("L", img.size, c))
        diff = d if diff is None else ImageChops.lighter(diff, d)
    return diff.point(lambda v: 255 if v <= limit else 0)  # type: ignore[union-attr]


def wand_mask(rgba: Image.Image, p: CutoutParams) -> Image.Image:
    """The areas the magic wand selects: for each click, the connected area whose colour is within the tolerance of
    the clicked colour. Connectivity is worked out at WAND_PX (fast enough in Pillow), then the edges are taken from
    the full-resolution colours, so the result is as sharp as the picture."""
    W, H = rgba.size
    s = min(1.0, WAND_PX / max(W, H))
    small = rgba.resize((max(1, round(W * s)), max(1, round(H * s))), Image.Resampling.BILINEAR) if s < 1 else rgba
    limit = math.floor(p.tolerance * 2.55 + 0.5)  # not round(): it rounds halves to even, JS rounds them up
    if p.everywhere:
        full = Image.new("L", (W, H), 0)
        for x, y in p.wand:
            at = (min(int(x * small.width), small.width - 1), min(int(y * small.height), small.height - 1))
            full = ImageChops.lighter(full, _similar(rgba, small.getpixel(at), limit))  # type: ignore[arg-type]
        return full
    region = Image.new("L", small.size, 0)
    full = Image.new("L", (W, H), 0)
    for x, y in p.wand:
        at = (min(int(x * small.width), small.width - 1), min(int(y * small.height), small.height - 1))
        colour = small.getpixel(at)
        sim = _similar(small, colour, limit)  # type: ignore[arg-type]
        ImageDraw.floodfill(sim, at, 128, thresh=0)
        region = ImageChops.lighter(region, sim.point(lambda v: 255 if v == 128 else 0))
        full = ImageChops.lighter(full, _similar(rgba, colour, limit))  # type: ignore[arg-type]
    # Grow the coarse area by one step so its edge pixels can be decided at full resolution.
    grown = region.filter(ImageFilter.MaxFilter(3)).resize((W, H), Image.Resampling.NEAREST)
    return ImageChops.multiply(grown, full)


def cutout_box(W: int, H: int, p: CutoutParams) -> tuple[int, int, int, int]:
    """What's kept: the outline's bounding box plus room for the soft edge (the whole picture when keeping the outside,
    or when the magic wand is used: then the area kept is trimmed afterwards). cutoutBox() in web/filemill-tools.js is the same."""
    if p.keep == "out" or p.wand or p.extra:
        return 0, 0, W, H
    xs, ys, pad = [x * W for x, _ in p.points], [y * H for _, y in p.points], 2 * p.feather
    return (max(0, math.floor(min(xs)) - pad), max(0, math.floor(min(ys)) - pad), min(W, math.ceil(max(xs)) + pad), min(H, math.ceil(max(ys)) + pad))


def cutout_mask(W: int, H: int, p: CutoutParams, wand: Image.Image | None = None) -> Image.Image:
    mask = Image.new("L", (W, H), 0)
    if p.points:
        ImageDraw.Draw(mask).polygon([(x * W, y * H) for x, y in p.points], fill=255)
    if wand is not None:
        mask = ImageChops.lighter(mask, wand)
    for s in p.extra:
        shape = Image.new("L", (W, H), 0)
        ImageDraw.Draw(shape).polygon([(x * W, y * H) for x, y in s.points], fill=255)
        mask = ImageChops.lighter(mask, shape) if s.op == "add" else ImageChops.subtract(mask, shape) if s.op == "subtract" else ImageChops.darker(mask, shape)
    if p.feather:
        mask = mask.filter(ImageFilter.GaussianBlur(p.feather))
    return ImageOps.invert(mask) if p.keep == "out" else mask


class TraceParams(_Strict):
    colors: Literal["color", "bw"] = "color"
    detail: Literal["simple", "balanced", "detailed"] = "balanced"


def trace(img: Image.Image, p: TraceParams) -> tuple[bytes, str]:
    """An SVG of the upright picture, the same size as the picture. Returns (svg, note)."""
    note = ""
    w, h = img.size
    if max(w, h) > TRACE_PX:
        img = img.copy()
        img.thumbnail((TRACE_PX, TRACE_PX), Image.Resampling.LANCZOS)
        note = f"Traced at {img.width} x {img.height} px; an SVG can be scaled to any size."  # headers are ASCII
    rgba = img.convert("RGBA")
    if p.colors == "bw":
        # Black and white: flatten onto white first, so transparent areas count as background, then split halfway between
        # the darkest and lightest tone (not at 50% grey: a light-coloured logo would vanish).
        flat = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        flat.alpha_composite(rgba)
        grey = flat.convert("L")
        lo, hi = grey.getextrema()  # type: ignore[misc]
        if hi - lo < 16:
            raise errors.nothing_to_trace()
        cut = (lo + hi) // 2
        rgba = grey.point(lambda v: 0 if v <= cut else 255).convert("RGBA")
    buf = io.BytesIO()
    rgba.save(buf, "PNG")
    speckle, precision, gap = TRACE_DETAIL[p.detail]
    svg = vtracer.convert_raw_image_to_svg(buf.getvalue(), img_format="png", colormode="binary" if p.colors == "bw" else "color",
                                           hierarchical="stacked", mode="spline", filter_speckle=speckle, color_precision=precision,
                                           layer_difference=gap)
    data = svg.encode("utf-8")
    if "<path" not in svg:
        raise errors.nothing_to_trace()
    if len(data) > TRACE_MAX_MB * 1024 * 1024:
        raise errors.too_detailed()
    return data, note


class NoParams(_Strict):
    pass


PARAMS: dict[str, type[BaseModel]] = {"crop": CropParams, "resize": ResizeParams, "compress": CompressParams, "clean": NoParams, "trim": NoParams, "blur": BlurParams,
                                     "adjust": AdjustParams, "cutout": CutoutParams, "trace": TraceParams,
                                     **pdftools.PARAMS, **ocr.PARAMS}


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
    if p.ratio == "free":
        w, h = p.fw * Wr, p.fh * Hr
    else:
        a = (p.ow / p.oh) if p.ratio == "size" and p.ow and p.oh else (RATIOS.get(p.ratio) or Wr / Hr)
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
    raise errors.unknown_type()


def _out(job: Path, base: str, tool: str, fmt: Fmt) -> tuple[Path, str]:
    return job / f"output.{fmt.ext}", f"{base}_{SUFFIX[tool]}.{fmt.ext}"


def _original(src: Path, kind: Kind, base: str, tool: str, note: str) -> Result:
    fmt = FORMATS.get(kind.id) or (HEIC if kind.id == "heic" else ICO)
    return Result(src, fmt.mime, f"{base}_{SUFFIX[tool]}.{fmt.ext}", note)


def run(tool: str, params: BaseModel, src: Path, kind: Kind, base: str, job: Path, settings: Settings) -> Result:
    if tool in ocr.PARAMS:
        return ocr.run(tool, params, src, kind, base, job, settings)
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
        if p.ratio == "size" and p.ow and p.oh and box.size != (p.ow, p.oh):
            box = box.resize((p.ow, p.oh), Image.Resampling.LANCZOS)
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
        if p.target_kb:
            target, label = p.target_kb * 1000, imaging.size_label(p.target_kb)
            if src.stat().st_size <= target:
                return _original(src, kind, base, tool, f"Already under {label}. You get the original.")
            up = imaging.upright(img)
            path, name = _out(job, base, tool, fmt)
            got = shrink(up, fmt, target, path)
            if isinstance(got, int):
                raise errors.cant_shrink(label, imaging.bytes_label(got))
            q, (w, h) = got
            how = [f"quality {q}"] if q is not None else []
            if (w, h) != up.size:
                how.append(f"made smaller, {w} x {h} px")  # notes go in a header: ASCII only
            _, lost = imaging.prepare(up, fmt)
            return Result(path, fmt.mime, name, " ".join(n for n in [f"Now {imaging.bytes_label(path.stat().st_size)}" + (f": {' and '.join(how)}." if how else "."), lost, *notes] if n))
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

    if tool == "blur":
        p: BlurParams = params  # type: ignore[assignment]
        up = imaging.upright(img)
        out = blur_areas(up, p)
        out.info = {k: v for k, v in up.info.items() if k in ("icc_profile", "dpi")}
        n = len(p.boxes)
        # No EXIF: a photo's EXIF often holds a small preview of the whole picture, which would still show what was hidden.
        return finish(out, quality=92, keep_exif=False, note=f"{n} area{'s' if n != 1 else ''} {'covered' if p.style == 'box' else 'blurred' if p.style == 'blur' else 'pixelated'} for good. Camera and location details removed too.")

    if tool == "adjust":
        p: AdjustParams = params  # type: ignore[assignment]
        if not (p.b or p.c or p.s or p.w):
            return _original(src, kind, base, tool, "No changes made. You get the original.")
        up = imaging.upright(img)
        out = adjust(up, p)
        out.info = dict(up.info)
        return finish(out, quality=92)

    if tool == "cutout":
        p: CutoutParams = params  # type: ignore[assignment]
        up = imaging.upright(img)
        pts = [(x * up.width, y * up.height) for x, y in p.points]
        area = abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))) / 2
        if pts and area < 4 and not p.wand:  # a line or a dot, not an outline
            raise errors.empty_selection()
        rgba = up.convert("RGBA")
        mask = cutout_mask(up.width, up.height, p, wand_mask(rgba, p) if p.wand else None)
        rgba.putalpha(ImageChops.multiply(rgba.getchannel("A"), mask))
        box = cutout_box(up.width, up.height, p)
        if (p.wand or p.extra) and p.keep == "in":
            # Trim to what the wand and outline kept (the soft edge is already part of it).
            box = rgba.getchannel("A").getbbox() or box
        if box[2] - box[0] < 1 or box[3] - box[1] < 1 or rgba.crop(box).getchannel("A").getbbox() is None:
            raise errors.empty_selection()
        cut = rgba.crop(box)
        cut.info = {k: v for k, v in up.info.items() if k in ("icc_profile", "dpi")}
        if p.background == "white":
            flat = Image.new("RGB", cut.size, (255, 255, 255))
            flat.paste(cut, mask=cut.getchannel("A"))
            flat.info = cut.info
            return finish(flat, quality=92, as_fmt=FORMATS["jpg"])
        return finish(cut, as_fmt=FORMATS["png"])

    if tool == "trace":
        p: TraceParams = params  # type: ignore[assignment]
        svg, note = trace(imaging.upright(img), p)
        path = job / "output.svg"
        path.write_bytes(svg)
        return Result(path, "image/svg+xml", f"{base}_{SUFFIX[tool]}.svg", " ".join(n for n in [note] if n))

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
