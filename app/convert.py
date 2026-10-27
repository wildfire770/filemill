"""Format conversion: one upload in, one file (or a ZIP of pages) out."""
import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from . import errors, imaging
from .config import Settings
from .imaging import FORMATS, Fmt
from .sniff import Kind

PDF_DPI_OUT = 150
PDF_DPI_IN = 200
LOSSY_SOURCES = {"jpg", "heic", "webp"}


@dataclass
class Result:
    path: Path
    media_type: str
    filename: str
    note: str = ""


def convert(src: Path, kind: Kind, to: str, base: str, job: Path, settings: Settings) -> Result:
    fmt = FORMATS.get(to)
    if fmt is None:
        raise errors.unknown_format(to)
    imaging.check_engine(kind)
    if kind.family == "pdf":
        return _from_pdf(src, fmt, base, job, settings)
    img = imaging.open_image(src, kind, settings)
    if fmt.id == "pdf":
        return _to_pdf(img, kind, base, job)
    return _image_to_image(img, fmt, base, job)


def _image_to_image(img: Image.Image, fmt: Fmt, base: str, job: Path) -> Result:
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
        imaging.save(first, fmt, out, all_frames=frames)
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
        imaging.save(still, fmt, out)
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


def _from_pdf(src: Path, fmt: Fmt, base: str, job: Path, settings: Settings) -> Result:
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
        zoom = fitz.Matrix(PDF_DPI_IN / 72, PDF_DPI_IN / 72)
        rendered: list[Path] = []
        notes: set[str] = set()
        for i, page in enumerate(doc):
            r = page.rect
            if (r.width * PDF_DPI_IN / 72) * (r.height * PDF_DPI_IN / 72) > settings.max_pixels:
                raise errors.too_many_pixels(settings.max_pixels)
            pix = page.get_pixmap(matrix=zoom, alpha=False)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img, note = imaging.prepare(img, fmt)
            if note:
                notes.add(note)
            p = job / f"page{i + 1}.{fmt.ext}"
            imaging.save(img, fmt, p)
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
