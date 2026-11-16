"""Previews for files the browser can't decode (HEIC, most TIFFs, PDF).

Returns what analyze() in web/filemill-engine.js would have measured, plus a small upright thumbnail,
so the page can show the row thumbnail, the crop stage and the suggested format.
"""
import base64
import io

from PIL import Image

from . import errors, imaging
from .config import Settings
from .sniff import Kind

THUMB_MAX = 800   # longest side; the crop stage is at most ~600 css px wide
SAMPLE = 48       # analyze() samples a 48x48 canvas
PDF_DPI_IN = 200  # matches convert.py, so w/h are the size a PDF page converts to


def _sample(img: Image.Image) -> list[tuple[int, int, int, int]]:
    """48x48 samples the way Chrome's default canvas drawImage takes them: one bilinear tap of the four
    nearest source pixels at each destination pixel centre, with no area averaging. Pillow's resize
    filters average the whole area, which smooths away the grain that makes a photo look like one."""
    src = img.convert("RGBA")
    W, H = src.size
    px = src.load()
    out = []
    for j in range(SAMPLE):
        fy = min(max((j + 0.5) * H / SAMPLE - 0.5, 0), H - 1)
        y0 = int(fy)
        y1, ty = min(y0 + 1, H - 1), fy - y0
        for i in range(SAMPLE):
            fx = min(max((i + 0.5) * W / SAMPLE - 0.5, 0), W - 1)
            x0 = int(fx)
            x1, tx = min(x0 + 1, W - 1), fx - x0
            a, b, c, d = px[x0, y0], px[x1, y0], px[x0, y1], px[x1, y1]
            out.append(tuple(
                round((a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty) for k in range(4)
            ))
    return out


def classify(img: Image.Image) -> tuple[bool, str]:
    """Mirror of analyze(): transparent if any sampled alpha < 250; photo if > 700 distinct 15-bit colours."""
    alpha = False
    colours = set()
    for r, g, b, a in _sample(img):
        if a < 250:
            alpha = True
        colours.add((r >> 3) << 10 | (g >> 3) << 5 | (b >> 3))
    return alpha, "graphic" if alpha else "photo" if len(colours) > 700 else "graphic"


def _data_url(img: Image.Image, alpha: bool) -> str:
    buf = io.BytesIO()
    if alpha:
        img.convert("RGBA").save(buf, "PNG", optimize=True)
        mime = "image/png"
    else:
        img.convert("RGB").save(buf, "JPEG", quality=80)
        mime = "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(buf.getvalue()).decode()}"


def preview(src, kind: Kind, settings: Settings) -> dict:
    imaging.check_engine(kind)
    if kind.family == "pdf":
        return _pdf(src, settings)
    if kind.family != "image":
        raise errors.unknown_type()
    img = imaging.open_image(src, kind, settings)
    if imaging.frames(img) > 1:
        img.seek(0)
    up = imaging.upright(img)
    w, h = up.size
    alpha, look = classify(up)  # on the full picture, as the browser's analyze() does
    thumb = up.copy()
    thumb.thumbnail((THUMB_MAX, THUMB_MAX), Image.Resampling.LANCZOS)
    return {"w": w, "h": h, "alpha": alpha, "kind": look, "thumb": _data_url(thumb, alpha)}


def _pdf(src, settings: Settings) -> dict:
    fitz = imaging.fitz
    try:
        doc = fitz.open(src)
    except Exception:
        raise errors.damaged()
    with doc:
        if doc.needs_pass:
            # Accepted, with no picture: its password is asked for when a job runs (FM-143 B).
            return {"w": 0, "h": 0, "alpha": False, "kind": "graphic", "thumb": "", "pages": 0, "protected": True}
        if doc.page_count == 0:
            raise errors.damaged()
        page = doc[0]
        r = page.rect
        w, h = round(r.width * PDF_DPI_IN / 72), round(r.height * PDF_DPI_IN / 72)
        zoom = THUMB_MAX / max(r.width, r.height)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        thumb = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        pages = doc.page_count
    alpha, look = classify(thumb)
    return {"w": w, "h": h, "alpha": alpha, "kind": look, "thumb": _data_url(thumb, alpha), "pages": pages}
