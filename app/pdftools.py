"""PDF tools: split (FM-055), compress (FM-064), the page organizer (FM-054) and protect (FM-057). Contract in docs/api.md.
Built on PyMuPDF (ADR 0003). Each tool takes one PDF and returns one PDF, or a ZIP when there are several."""
import base64
import re
import zipfile
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import errors, imaging
from .convert import Result
from .sniff import Kind

MAX_ORGANIZE_PAGES = 300
THUMB_PX = 200
PDF = "application/pdf"
# Images above `threshold` DPI are resampled to `target` DPI and saved as JPEG at `quality`. Text and vector art are untouched.
LEVELS = {"small": (110, 96, 60), "balanced": (170, 144, 75), "light": (240, 200, 85)}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SplitParams(_Strict):
    mode: Literal["each", "extract", "ranges"] = "each"
    ranges: str = Field("", max_length=200)


class PdfCompressParams(_Strict):
    level: Literal["small", "balanced", "light"] = "balanced"


class ProtectParams(_Strict):
    """Mock 6c. Empty watermark or password, or numbers "off", leaves that part out; at least one must be on."""
    watermark: str = Field("", max_length=24)
    numbers: Literal["off", "left", "center", "right"] = "off"
    password: str = Field("", max_length=128)

    @field_validator("watermark", "password")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("password")
    @classmethod
    def _long_enough(cls, v: str) -> str:
        if v and len(v) < 8:
            raise ValueError("password too short")
        return v


class PageSpec(_Strict):
    n: int = Field(ge=1)
    rot: int = 0

    @field_validator("rot")
    @classmethod
    def _quarter_turns(cls, v: int) -> int:
        if v % 90:
            raise ValueError("rot must be a multiple of 90")
        return v % 360


class PagesParams(_Strict):
    pages: list[PageSpec] = Field(min_length=1, max_length=MAX_ORGANIZE_PAGES)


PARAMS: dict[str, type[_Strict]] = {"split": SplitParams, "pdfcompress": PdfCompressParams, "pages": PagesParams, "protect": ProtectParams}


def parse_ranges(text: str, count: int) -> list[tuple[int, int]]:
    """"1-3, 5, 8-" → [(1, 3), (5, 5), (8, count)]. "-3" means 1-3. Page numbers start at 1."""
    groups = []
    for token in re.split(r"[,;\s]+", re.sub(r"\s*[-–]\s*", "-", text.strip())):
        if not token:
            continue
        m = re.fullmatch(r"(\d*)-(\d*)|(\d+)", token)
        if not m or token == "-":
            raise errors.bad_ranges()
        if m.group(3):
            a = b = int(m.group(3))
        else:
            a = int(m.group(1)) if m.group(1) else 1
            b = int(m.group(2)) if m.group(2) else count
        if a < 1 or b > count or a > b:
            raise errors.pages_not_in_pdf(token, count)
        groups.append((a, b))
    if not groups:
        raise errors.bad_ranges()
    return groups


def _open(src: Path):
    fitz = imaging.fitz
    try:
        doc = fitz.open(src)
    except Exception:
        raise errors.damaged()
    if doc.needs_pass:
        doc.close()
        raise errors.pdf_locked()
    if doc.page_count == 0:
        doc.close()
        raise errors.damaged()
    return doc


def _label(groups: list[tuple[int, int]]) -> str:
    return "_".join(str(a) if a == b else f"{a}-{b}" for a, b in groups)


def _part(doc, groups: list[tuple[int, int]], out: Path) -> Path:
    part = imaging.fitz.open()
    for a, b in groups:
        part.insert_pdf(doc, from_page=a - 1, to_page=b - 1)
    part.save(out, garbage=3, deflate=True)
    part.close()
    return out


def _zip(files: list[tuple[Path, str]], out: Path) -> Path:
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        for path, name in files:
            z.write(path, name)
    return out


def split(p: SplitParams, src: Path, base: str, job: Path) -> Result:
    with _open(src) as doc:
        count = doc.page_count
        if p.mode == "each":
            if count == 1:
                return Result(src, PDF, f"{base}.pdf", "This PDF has only one page. You get the original.")
            width = len(str(count))
            parts = [(_part(doc, [(i, i)], job / f"p{i}.pdf"), f"{base}_page{str(i).zfill(width)}.pdf") for i in range(1, count + 1)]
            return Result(_zip(parts, job / "split.zip"), "application/zip", f"{base}_split.zip",
                          f"You get a ZIP with {count} PDFs, one per page.")
        groups = parse_ranges(p.ranges, count)
        if p.mode == "extract" or len(groups) == 1:
            out = _part(doc, groups, job / "output.pdf")
            return Result(out, PDF, f"{base}_pages_{_label(groups)}.pdf")
        parts = [(_part(doc, [g], job / f"r{i}.pdf"), f"{base}_pages_{_label([g])}.pdf") for i, g in enumerate(groups)]
        return Result(_zip(parts, job / "split.zip"), "application/zip", f"{base}_split.zip",
                      f"You get a ZIP with {len(parts)} PDFs, one per group of pages.")


def compress(p: PdfCompressParams, src: Path, base: str, job: Path) -> Result:
    threshold, target, quality = LEVELS[p.level]
    out = job / "output.pdf"
    with _open(src) as doc:
        # Lossy and lossless pictures alike (scanners and img2pdf often store Flate/PNG images); black-and-white fax images stay as they are.
        doc.rewrite_images(dpi_threshold=threshold, dpi_target=target, quality=quality, lossy=True, lossless=True, bitonal=False)
        doc.save(out, garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, use_objstms=1, clean=True)
    if out.stat().st_size >= src.stat().st_size * 0.98:
        return Result(src, PDF, f"{base}_compressed.pdf", "Already as small as it gets. You get the original.")
    return Result(out, PDF, f"{base}_compressed.pdf")


def organize(p: PagesParams, src: Path, base: str, job: Path) -> Result:
    with _open(src) as doc:
        count = doc.page_count
        if any(s.n > count for s in p.pages):
            raise errors.bad_params("pages")
        if [s.n for s in p.pages] == list(range(1, count + 1)) and not any(s.rot for s in p.pages):
            return Result(src, PDF, f"{base}_organized.pdf", "No changes made. You get the original.")
        # select() keeps links and bookmarks that still point at a kept page.
        doc.select([s.n - 1 for s in p.pages])
        for page, s in zip(doc, p.pages):
            if s.rot:
                page.set_rotation((page.rotation + s.rot) % 360)
        out = job / "output.pdf"
        doc.save(out, garbage=3, deflate=True)
    return Result(out, PDF, f"{base}_organized.pdf")


WATERMARK_RGB = (0.63, 0.15, 0.13)  # --color-error, drawn at 22% opacity as in mock 6c


def _stamp(page, text: str, at, size: float, font: str, color, opacity: float = 1, angle: float = 0, pivot=None) -> None:
    """Write text so it reads upright as the page is shown, even on pages with their own /Rotate.
    `at` and `pivot` are in the visible page's coordinates."""
    d = page.derotation_matrix
    morph = (pivot * d, imaging.fitz.Matrix(angle)) if angle else None
    page.insert_text(at * d, text, fontsize=size, fontname=font, color=color, fill_opacity=opacity, rotate=page.rotation, morph=morph)


def protect(p: ProtectParams, src: Path, base: str, job: Path) -> Result:
    if not (p.watermark or p.numbers != "off" or p.password):
        raise errors.bad_params("protect")
    fitz = imaging.fitz
    out = job / "output.pdf"
    with _open(src) as doc:
        count = doc.page_count
        for i, page in enumerate(doc, 1):
            vis = page.rect
            if p.watermark:
                # Diagonal, rising left to right, sized to the page and kept inside it.
                diag = (vis.width ** 2 + vis.height ** 2) ** 0.5
                size = min(min(vis.width, vis.height) * 0.16, 0.7 * diag / max(fitz.get_text_length(p.watermark, fontname="hebo", fontsize=1), 1))
                w = fitz.get_text_length(p.watermark, fontname="hebo", fontsize=size)
                c = fitz.Point(vis.width / 2, vis.height / 2)
                _stamp(page, p.watermark, fitz.Point(c.x - w / 2, c.y + size * 0.35), size, "hebo", WATERMARK_RGB, 0.22, 35, c)
            if p.numbers != "off":
                label, size, margin = f"{i} / {count}", 9, 24
                w = fitz.get_text_length(label, fontname="helv", fontsize=size)
                x = {"left": margin, "center": (vis.width - w) / 2, "right": vis.width - margin - w}[p.numbers]
                _stamp(page, label, fitz.Point(x, vis.height - 16), size, "helv", (0.34, 0.33, 0.45))
        opts = {}
        if p.password:
            # AES-256. FileMill never keeps the password: it's only in this request.
            opts = {"encryption": fitz.PDF_ENCRYPT_AES_256, "user_pw": p.password, "owner_pw": p.password}
        doc.save(out, garbage=3, deflate=True, **opts)
    note = "Keep the password safe: FileMill doesn't store it, so it can't be recovered." if p.password else ""
    return Result(out, PDF, f"{base}_protected.pdf", note)


def run(tool: str, params: _Strict, src: Path, kind: Kind, base: str, job: Path) -> Result:
    if kind.family != "pdf":
        imaging.check_engine(kind)
        raise errors.pdf_only()
    imaging.check_engine(kind)
    if tool == "split":
        return split(params, src, base, job)  # type: ignore[arg-type]
    if tool == "pdfcompress":
        return compress(params, src, base, job)  # type: ignore[arg-type]
    if tool == "pages":
        return organize(params, src, base, job)  # type: ignore[arg-type]
    if tool == "protect":
        return protect(params, src, base, job)  # type: ignore[arg-type]
    raise errors.unknown_tool(tool)


def thumbs(src: Path, kind: Kind) -> dict:
    """Small upright thumbnails of every page, for the page organizer."""
    if kind.family != "pdf":
        raise errors.pdf_only()
    imaging.check_engine(kind)
    fitz = imaging.fitz
    with _open(src) as doc:
        if doc.page_count > MAX_ORGANIZE_PAGES:
            raise errors.too_many_pages(MAX_ORGANIZE_PAGES)
        pages = []
        for page in doc:
            r = page.rect  # already includes the page's own /Rotate
            zoom = THUMB_PX / max(r.width, r.height)
            pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            data = base64.b64encode(pix.tobytes("jpeg", jpg_quality=70)).decode()
            pages.append({"w": pix.width, "h": pix.height, "thumb": f"data:image/jpeg;base64,{data}"})
    return {"pages": pages}
