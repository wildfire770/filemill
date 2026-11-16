"""Format conversion: one upload in, one file (or a ZIP of pages) out."""
import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

from typing import Literal

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import errors, imaging
from .config import Settings
from .imaging import FORMATS, Fmt
from .sniff import Kind

PDF_DPI_OUT = 150
PDF_DPI_IN = 200
LOSSY_SOURCES = {"jpg", "heic", "webp"}


class Options(BaseModel):
    """Optional settings from "More options" on step 2 (FM-065). Anything left out keeps the default."""
    model_config = ConfigDict(extra="forbid")
    quality: int | None = Field(None, ge=40, le=100)          # JPG and WEBP output
    dpi: Literal[72, 200, 300] | None = None                   # PDF pages rendered as pictures
    ico_sizes: tuple[int, ...] | None = None                   # sizes stored in an ICO
    strip: bool = False                                        # leave out date, camera and place (EXIF), FM-143 D
    ext: str | None = Field(None, pattern=r"^[a-z0-9]{1,5}$")  # the upload's own extension: old .doc/.xls/.ppt look alike inside

    @field_validator("ico_sizes")
    @classmethod
    def _known_sizes(cls, v):
        if v is not None and (not v or any(n not in imaging.ICO_SIZES for n in v)):
            raise ValueError("unknown icon size")
        return tuple(sorted(set(v))) if v else v


@dataclass
class Result:
    path: Path
    media_type: str
    filename: str
    note: str = ""
    meta: dict | None = None  # sent as the X-FileMill-Meta header (JSON, ASCII): see docs/api.md


def convert(src: Path, kind: Kind, to: str, base: str, job: Path, settings: Settings, opts: Options | None = None) -> Result:
    fmt = FORMATS.get(to)
    if fmt is None:
        raise errors.unknown_format(to)
    opts = opts or Options()
    imaging.check_engine(kind)
    if kind.family == "office":
        # Office documents (FM-058) become a PDF with LibreOffice; any picture format goes on from there (FM-066).
        from . import office
        # Stop LibreOffice a little before the job limit, so the message says what happened.
        pdf = office.to_pdf(src, f"document.{opts.ext}" if opts.ext else "", job, max(10.0, settings.job_timeout_s - 8))
        if fmt.id == "pdf":
            return Result(pdf, fmt.mime, f"{base}.pdf", "Made with LibreOffice. Check the layout: fonts and spacing can differ a little from the original.")
        return _from_pdf(pdf, fmt, base, job, settings, opts)
    if kind.family == "pdf":
        return _from_pdf(src, fmt, base, job, settings, opts)
    img = imaging.open_image(src, kind, settings)
    if fmt.id == "pdf":
        return _to_pdf(img, kind, base, job)
    return _image_to_image(img, fmt, base, job, opts)


def _square(img: Image.Image) -> Image.Image:
    """Centre on a transparent square canvas, so icons keep their shape."""
    img = img.convert("RGBA")
    side = max(img.size)
    if img.width == img.height:
        return img
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    canvas.info = dict(img.info)
    return canvas


def _image_to_image(img: Image.Image, fmt: Fmt, base: str, job: Path, opts: Options) -> Result:
    notes = []
    n = imaging.frames(img)
    out = job / f"output.{fmt.ext}"
    if n > 1 and fmt.id in ("gif", "webp") and img.format in ("GIF", "WEBP"):
        frames = []
        for i in range(n):
            img.seek(i)
            frames.append(imaging.prepare(img.copy(), fmt)[0])
        first = frames[0]
        first.info.update({k: img.info[k] for k in ("duration", "loop") if k in img.info})
        imaging.save(first, fmt, out, all_frames=frames, quality=opts.quality, keep_exif=not opts.strip)
    else:
        if n > 1:
            img.seek(0)
            if img.format in ("GIF", "WEBP"):
                notes.append("Animated file: only the first frame was kept.")
            elif img.format == "TIFF":
                notes.append(f"This TIFF has {n} pages; only the first was kept. Convert to PDF to keep them all.")
        still, note = imaging.prepare(imaging.upright(img), fmt)
        if note:
            notes.append(note)
        if fmt.id == "ico":
            still = _square(still)
            sizes = opts.ico_sizes or (16, 32, 48, 256)
            if max(still.size) < max(sizes):
                notes.append(f"The picture is {max(still.size)} px, so icon sizes above that were left out.")
        imaging.save(still, fmt, out, quality=opts.quality, ico_sizes=opts.ico_sizes, keep_exif=not opts.strip)
    return Result(out, fmt.mime, f"{base}.{fmt.ext}", " ".join(notes))


def _pdf_page_bytes(img: Image.Image, lossy: bool) -> tuple[bytes, str]:
    img, note = imaging.prepare(imaging.upright(img), FORMATS["pdf"])
    buf = io.BytesIO()
    if lossy:
        img.save(buf, "JPEG", quality=92, icc_profile=img.info.get("icc_profile"))
    else:
        img.save(buf, "PNG", icc_profile=img.info.get("icc_profile"))
    return buf.getvalue(), note


def _to_pdf(img: Image.Image, kind: Kind, base: str, job: Path) -> Result:
    pages, notes = [], set()
    lossy = kind.id in LOSSY_SOURCES
    # Multi-page TIFFs become multi-page PDFs; animated GIF/WEBP keep the first frame.
    count = imaging.frames(img) if img.format == "TIFF" else 1
    for i in range(count):
        img.seek(i)
        data, note = _pdf_page_bytes(img.copy() if count > 1 else img, lossy)
        pages.append(data)
        if note:
            notes.add(note)
    if imaging.frames(img) > 1 and img.format in ("GIF", "WEBP"):
        notes.add("Animated file: only the first frame was kept.")
    out = job / "output.pdf"
    out.write_bytes(imaging.img2pdf.convert(pages, layout_fun=imaging.img2pdf.get_fixed_dpi_layout_fun((PDF_DPI_OUT, PDF_DPI_OUT))))
    return Result(out, "application/pdf", f"{base}.pdf", " ".join(sorted(notes)))


def _from_pdf(src: Path, fmt: Fmt, base: str, job: Path, settings: Settings, opts: Options) -> Result:
    fitz = imaging.fitz
    if fmt.id == "pdf":
        return Result(src, fmt.mime, f"{base}.pdf", "Already a PDF. You get the original.")
    try:
        doc = fitz.open(src)
    except Exception:
        raise errors.damaged()
    with doc:
        if doc.needs_pass:
            raise errors.pdf_locked()
        if doc.page_count == 0:
            raise errors.damaged()
        dpi = opts.dpi or PDF_DPI_IN
        zoom = fitz.Matrix(dpi / 72, dpi / 72)
        rendered: list[Path] = []
        notes: set[str] = set()
        for i, page in enumerate(doc):
            r = page.rect
            if (r.width * dpi / 72) * (r.height * dpi / 72) > settings.max_pixels:
                raise errors.too_many_pixels(settings.max_pixels)
            pix = page.get_pixmap(matrix=zoom, alpha=False)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img, note = imaging.prepare(img, fmt)
            if note:
                notes.add(note)
            if fmt.id == "ico":
                img = _square(img)
            p = job / f"page{i + 1}.{fmt.ext}"
            imaging.save(img, fmt, p, quality=opts.quality, ico_sizes=opts.ico_sizes)
            rendered.append(p)
    if len(rendered) == 1:
        return Result(rendered[0], fmt.mime, f"{base}.{fmt.ext}", " ".join(notes))
    out = job / "pages.zip"
    width = len(str(len(rendered)))
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        for i, p in enumerate(rendered, 1):
            z.write(p, f"{base}_page{str(i).zfill(width)}.{fmt.ext}")
    notes.add(f"This PDF has {len(rendered)} pages, so you get a ZIP with one {fmt.label} per page.")
    return Result(out, "application/zip", f"{base}.zip", " ".join(sorted(notes)))
