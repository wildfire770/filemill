"""PDF tools: split (FM-055), compress (FM-064), the page organizer (FM-054), protect (FM-057) and redact (FM-056). Contract in docs/api.md.
Built on PyMuPDF (ADR 0003). Each tool takes one PDF and returns one PDF, or a ZIP when there are several."""
import base64
import binascii
import io
import re
import zipfile
from pathlib import Path
from typing import Literal

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from . import errors, imaging
from .convert import Result
from .sniff import Kind

MAX_ORGANIZE_PAGES = 300
MAX_REDACT_PAGES = 100
MAX_MARKS = 2000
THUMB_PX = 200
PAGE_PX = 1000  # redaction preview: big enough to read the text you're marking
PDF = "application/pdf"
# Images above `threshold` DPI are resampled to `target` DPI and saved as JPEG at `quality`. Text and vector art are untouched.
LEVELS = {"small": (110, 96, 60), "balanced": (170, 144, 75), "light": (240, 200, 85)}
# Sign a PDF (FM-117). The form field holding the params is capped at 1 MB, so pictures are sent once and referred to.
MAX_SIGN_IMAGES, MAX_SIGN_IMAGE_CHARS, MAX_SIGN_ITEMS, MAX_SIGN_PAGES, MAX_SIGN_PX = 4, 240_000, 40, 60, 2400
SIGN_PAGE_PX = 900
SIGN_INK = (27 / 255, 31 / 255, 94 / 255)  # #1B1F5E, the ink colour on the page
# Tried in this order to get under a target size; the last one is only used for that.
TARGET_STEPS = [("light", "Best quality"), ("balanced", "Balanced"), ("small", "Smallest"), ("tiny", "the smallest possible")]
LEVELS["tiny"] = (80, 72, 45)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SplitParams(_Strict):
    mode: Literal["each", "extract", "ranges"] = "each"
    ranges: str = Field("", max_length=200)


class PdfCompressParams(_Strict):
    level: Literal["small", "balanced", "light"] = "balanced"
    # Shrink to a target size (FM-116): when set, the lightest level that fits wins.
    target_kb: int | None = Field(None, ge=20, le=500_000)
    # When it can't get there (FM-143 A2): split into this many PDFs of about equal pages, each as small as it gets.
    split: int | None = Field(None, ge=2, le=20)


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


class Box(_Strict):
    """One area to remove, on page `page` (1-based), as fractions 0–1 of the page as it's shown (after its own rotation)."""
    page: int = Field(ge=1)
    x0: float = Field(ge=0, le=1)
    y0: float = Field(ge=0, le=1)
    x1: float = Field(ge=0, le=1)
    y1: float = Field(ge=0, le=1)


class RedactParams(_Strict):
    boxes: list[Box] = Field(default_factory=list, max_length=MAX_MARKS)


class SignItem(_Strict):
    """One thing placed on a page (FM-117), as fractions of the page as it's shown: a picture from `images` (a signature
    or initials, drawn on the page in the browser) or plain text (a date or a note)."""
    page: int = Field(ge=1)
    x0: float = Field(ge=0, le=1)
    y0: float = Field(ge=0, le=1)
    x1: float = Field(ge=0, le=1)
    y1: float = Field(ge=0, le=1)
    image: int | None = Field(None, ge=0, lt=MAX_SIGN_IMAGES)
    text: str = Field("", max_length=120)

    @model_validator(mode="after")
    def _one(self) -> "SignItem":
        if (self.image is None) == (not self.text.strip()) or self.x1 - self.x0 < 0.01 or self.y1 - self.y0 < 0.005:
            raise ValueError("an item is a picture or text, with a size")
        return self


class SignParams(_Strict):
    images: list[str] = Field(default_factory=list, max_length=MAX_SIGN_IMAGES)  # PNG, base64 or a data: URL
    items: list[SignItem] = Field(min_length=1, max_length=MAX_SIGN_ITEMS)

    @model_validator(mode="after")
    def _refs(self) -> "SignParams":
        if any(len(i) > MAX_SIGN_IMAGE_CHARS for i in self.images) or any(it.image is not None and it.image >= len(self.images) for it in self.items):
            raise ValueError("bad picture")
        return self


class FindParams(_Strict):
    """Words or names to look for (whole phrases, any case), and whether to send page pictures back too."""
    terms: list[str] = Field(default_factory=list, max_length=20)
    images: bool = True

    @field_validator("terms")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out = [" ".join(t.split()) for t in v]
        if any(len(t) > 100 for t in out):
            raise ValueError("term too long")
        return [t for t in out if len(t) >= 2]


PARAMS: dict[str, type[_Strict]] = {"split": SplitParams, "pdfcompress": PdfCompressParams, "pages": PagesParams, "protect": ProtectParams, "redact": RedactParams,
                                     "sign": SignParams}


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
    if p.target_kb:
        return compress_to(p.target_kb, src, base, job, p.split)
    out = job / "output.pdf"
    _rewrite(src, out, p.level)
    if out.stat().st_size >= src.stat().st_size * 0.98:
        return Result(src, PDF, f"{base}_compressed.pdf", "Already as small as it gets. You get the original.")
    return Result(out, PDF, f"{base}_compressed.pdf")


def compress_to(target_kb: int, src: Path, base: str, job: Path, split: int | None = None) -> Result:
    target, label = target_kb * 1000, imaging.size_label(target_kb)
    if split:
        return _split_small(src, split, base, job)
    if src.stat().st_size <= target:
        return Result(src, PDF, f"{base}_compressed.pdf", f"Already under {label}. You get the original.")
    best: Path | None = None
    for level, name in TARGET_STEPS:
        out = job / f"output-{level}.pdf"
        _rewrite(src, out, level)
        size = out.stat().st_size
        if size <= target:
            return Result(out, PDF, f"{base}_compressed.pdf", f"Now {imaging.bytes_label(size)}, at {name}.")
        if best is None or size < best.stat().st_size:
            if best is not None:
                best.unlink()
            best = out
        else:
            out.unlink()
    # It can't get there (mock "FileMill Edit v2"): hand back the smallest it made, say why, and offer to split.
    with _open(src) as doc:
        pages = doc.page_count
    before, after = src.stat().st_size, best.stat().st_size
    parts = min(pages, max(2, -(-after // target))) if pages > 1 else 0
    meta = {"missed": {"target_kb": target_kb, "before": before, "after": after, "pages": pages, "parts": parts,
                       "part_bytes": after // parts if parts else None}}
    note = (f"It can't get under {label}. The smallest it can make is {imaging.bytes_label(after)}"
            + (f", because {pages} pages of pictures are a lot for one file." if pages > 1 else ", because its pictures are already as small as they can be and still be readable."))
    return Result(best, PDF, f"{base}_compressed.pdf", note, meta)


def _split_small(src: Path, n: int, base: str, job: Path) -> Result:
    """The smallest rewrite, split into n PDFs of about equal pages, same order."""
    small = job / "output-tiny.pdf"
    _rewrite(src, small, "tiny")
    with _open(small) as doc:
        count = doc.page_count
        n = min(n, count)
        if n < 2:
            raise errors.FileMillError(422, "This PDF has only one page, so it can't be split.")
        size, extra = divmod(count, n)
        groups, start = [], 1
        for i in range(n):
            end = start + size - 1 + (1 if i < extra else 0)
            groups.append((start, end))
            start = end + 1
        parts = [(_part(doc, [g], job / f"part{i + 1}.pdf"), f"{base}_part{i + 1}.pdf") for i, g in enumerate(groups)]
    sizes = [path.stat().st_size for path, _ in parts]
    meta = {"parts": [{"name": name, "pages": f"{a}-{b}" if a != b else str(a), "bytes": sz} for (_, name), (a, b), sz in zip(parts, groups, sizes)]}
    return Result(_zip(parts, job / "split.zip"), "application/zip", f"{base}_split.zip",
                  f"Split into {n} PDFs: {', '.join(imaging.bytes_label(s) for s in sizes)}. Same pages, same order.", meta)


def _rewrite(src: Path, out: Path, level: str) -> None:
    threshold, target, quality = LEVELS[level]
    with _open(src) as doc:
        # Lossy and lossless pictures alike (scanners and img2pdf often store Flate/PNG images); black-and-white fax images stay as they are.
        doc.rewrite_images(dpi_threshold=threshold, dpi_target=target, quality=quality, lossy=True, lossless=True, bitonal=False)
        doc.save(out, garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, use_objstms=1, clean=True)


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


# What "Find and mark" looks for (mock 3d). Matching runs over each line of text, so a match never spans two lines.
# Finding is a helper, not a guarantee: the page tells people to check every page before saving.
PATTERNS = {
    "email": re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"),
    # (402) 555-0148 · 402-555-0148 · 402.555.0148 · 402 555 0148 · +44 20 7946 0958 · 01632 960983
    "phone": re.compile(r"(?<![\w+])(?:\+\d{1,3}(?:[ .-]?\(?\d{1,5}\)?){2,5}|(?:\+?1[ .-]?)?\(\d{3}\)[ .-]?\d{3}[ .-]\d{4}"
                        r"|\d{3}[.-]\d{3}[.-]\d{4}|\d{3} \d{3} \d{4}|0\d{3,4} ?\d{6})(?!\w)"),
    # Cards and accounts in groups of four, long runs of digits, IBANs and US SSNs.
    "account": re.compile(r"(?<![\w.-])(?:(?:\d{4}[ -]){2,4}\d{1,4}|\d{8,19}|[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?|\d{3}-\d{2}-\d{4})(?![\w-])"),
    # Suggestions to confirm one by one (FM-143 G, mock "FileMill Edit v2"): they will sometimes be wrong.
    # Names after a title (Mr Jordan Mitchell, Dr. A. Patel) or a label (Tenant: Sam Lee).
    "name": re.compile(r"\b(?P<v>(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sir|Dame)\.?\s+(?:[A-Z]\.\s*)?[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})"
                       r"|\b(?:Name|Tenant|Landlord|Employee|Customer|Patient|Applicant|Signed|Witness|Attn|Dear)[:,]?\s+(?P<w>[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){1,2})"),
    # A street line (12 Harbour Road, 4471 W. Oak St.), a UK postcode, or a US state and ZIP code.
    "address": re.compile(r"\b\d{1,5}[A-Za-z]?\s+(?:[NSEW]\.?\s+)?(?:[A-Z][a-z]+\.?\s+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Way|Court|Ct|Place|Pl|Close|Crescent|Terrace|Gardens|Square|Sq|Parkway|Pkwy|Highway|Hwy)\b\.?"
                          r"|\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b|\b(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\s\d{5}(?:-\d{4})?\b"),
    # 04/11/2026, 2026-11-04, 4 November 2026, Nov 4, 2026, 4th Nov.
    "date": re.compile(r"\b(?:\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2}"
                       r"|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?(?:,?\s+\d{4})?"
                       r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?)\b"),
}


def _lines(page):
    """Each line of text as (string, one bbox per character), in unrotated page coordinates."""
    for block in page.get_text("rawdict", flags=0)["blocks"]:
        for line in block.get("lines", []):
            chars = [c for span in line["spans"] for c in span["chars"]]
            if chars:
                yield "".join(c["c"] for c in chars), [c["bbox"] for c in chars]


def _shown(page, rect) -> list[float]:
    """Unrotated page rect → fractions 0–1 of the page as it's shown."""
    r = imaging.fitz.Rect(rect) * page.rotation_matrix
    w, h = page.rect.width, page.rect.height
    return [round(max(0, r.x0 / w), 5), round(max(0, r.y0 / h), 5), round(min(1, r.x1 / w), 5), round(min(1, r.y1 / h), 5)]


def _unshown(page, b: Box):
    """The reverse of _shown: a Box → an unrotated page rect."""
    w, h = page.rect.width, page.rect.height
    r = imaging.fitz.Rect(b.x0 * w, b.y0 * h, b.x1 * w, b.y1 * h) * page.derotation_matrix
    return r.normalize()


def find(p: FindParams, src: Path, kind: Kind) -> dict:
    """Page pictures and the places "Find and mark" suggests, for the redaction panel. Nothing is changed or kept."""
    if kind.family != "pdf":
        raise errors.pdf_only()
    imaging.check_engine(kind)
    fitz = imaging.fitz
    patterns = dict(PATTERNS)
    if p.terms:
        patterns["term"] = re.compile("|".join(r"\s+".join(map(re.escape, t.split())) for t in p.terms), re.IGNORECASE)
    with _open(src) as doc:
        if doc.page_count > MAX_REDACT_PAGES:
            raise errors.too_many_pages(MAX_REDACT_PAGES, "Redact a PDF")
        pages, marks = [], []
        for n, page in enumerate(doc, 1):
            info: dict = {"text": False}
            for text, boxes in _lines(page):
                if text.strip():
                    info["text"] = True
                for k, rx in patterns.items():
                    for m in rx.finditer(text):
                        part = next((g for g in ('v', 'w') if g in rx.groupindex and m.group(g)), None)
                        a, b = m.span(part) if part else m.span()
                        r = fitz.Rect()
                        for bb in boxes[a:b]:
                            r |= bb
                        if r.is_empty or len(marks) >= MAX_MARKS:
                            continue
                        marks.append({"page": n, "kind": k, "text": text[a:b], "rect": _shown(page, r + (-1, -1, 1, 1))})
            if p.images:
                r = page.rect
                zoom = PAGE_PX / max(r.width, r.height)
                pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
                data = base64.b64encode(pix.tobytes("jpeg", jpg_quality=75)).decode()
                info.update(w=pix.width, h=pix.height, image=f"data:image/jpeg;base64,{data}")
            pages.append(info)
    return {"pages": pages, "marks": marks}


def redact(p: RedactParams, src: Path, base: str, job: Path) -> Result:
    """Really remove what's under each box: text, picture pixels and drawings (PyMuPDF apply_redactions), then check
    no text is left under any box before saving. Also clears metadata, comments, attachments, scripts and hidden text."""
    fitz = imaging.fitz
    if not p.boxes:
        raise errors.nothing_marked()
    out = job / "output.pdf"
    with _open(src) as doc:
        if any(b.page > doc.page_count for b in p.boxes):
            raise errors.bad_params("redact")
        areas: dict[int, list] = {}
        for b in p.boxes:
            r = _unshown(doc[b.page - 1], b)
            if r.width > 0.5 and r.height > 0.5:
                areas.setdefault(b.page - 1, []).append(r)
        if not areas:
            raise errors.nothing_marked()
        for i, rects in areas.items():
            page = doc[i]
            def hit(other, rects=rects) -> bool:
                return any(fitz.Rect(other).intersects(r) for r in rects)
            for link in [lk for lk in page.get_links() if hit(lk["from"])]:
                page.delete_link(link)
            for w in [w for w in page.widgets() if hit(w.rect)]:
                page.delete_widget(w)
            for r in rects:
                page.add_redact_annot(r, fill=(0, 0, 0), cross_out=False)
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS, graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED, text=fitz.PDF_REDACT_TEXT_REMOVE)
        # Comments and other annotations can quote what was removed; form fields elsewhere are kept.
        for page in doc:
            for a in [a for a in page.annots() if a.type[0] != fitz.PDF_ANNOT_WIDGET]:
                page.delete_annot(a)
        doc.scrub(redactions=False, remove_links=False, reset_fields=False)
        # Fail closed: if any character still sits inside a box, don't hand out the file.
        for i, rects in areas.items():
            for _, boxes in _lines(doc[i]):
                for bb in boxes:
                    c = fitz.Rect(bb)
                    mid = fitz.Point((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2)
                    if any(mid in r for r in rects):
                        raise errors.redact_unconfirmed()
        doc.save(out, garbage=4, deflate=True, clean=True)
    n = sum(len(r) for r in areas.values())
    return Result(out, PDF, f"{base}_redacted.pdf", f"{n} area{'s' if n != 1 else ''} removed for good. Check every page before you send it.")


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
    if tool == "redact":
        return redact(params, src, base, job)  # type: ignore[arg-type]
    if tool == "sign":
        return sign(params, src, base, job)  # type: ignore[arg-type]
    raise errors.unknown_tool(tool)


def _signature(data: str) -> tuple[bytes, float]:
    """A placed picture, re-encoded through Pillow so only plain pixels reach the PDF. Returns PNG bytes and width/height."""
    try:
        raw = base64.b64decode(data.split(",", 1)[1] if data.startswith("data:") else data, validate=True)
        with Image.open(io.BytesIO(raw)) as im:
            if im.format != "PNG" or max(im.size) > MAX_SIGN_PX:
                raise errors.bad_params("sign")
            out = io.BytesIO()
            im.convert("RGBA").save(out, "PNG", optimize=True)
            return out.getvalue(), im.width / im.height
    except (binascii.Error, ValueError, UnidentifiedImageError, OSError):
        raise errors.bad_params("sign")


def sign(p: SignParams, src: Path, base: str, job: Path) -> Result:
    """Put each signature, initials, date or note where it was placed. A visible signature, not a certificate-based one."""
    fitz = imaging.fitz
    pics = [_signature(i) for i in p.images]
    out = job / "output.pdf"
    with _open(src) as doc:
        if doc.page_count > MAX_SIGN_PAGES:
            raise errors.too_many_pages(MAX_SIGN_PAGES, "Sign a PDF")
        if any(it.page > doc.page_count for it in p.items):
            raise errors.bad_params("sign")
        for it in p.items:
            page = doc[it.page - 1]
            vis = page.rect
            x0, y0, x1, y1 = it.x0 * vis.width, it.y0 * vis.height, it.x1 * vis.width, it.y1 * vis.height
            if it.image is not None:
                png, aspect = pics[it.image]
                # As on the page: as big as fits in the box, against its left edge, centred top to bottom.
                w = min(x1 - x0, (y1 - y0) * aspect)
                h = w / aspect
                top = y0 + (y1 - y0 - h) / 2
                shown = fitz.Rect(x0, top, x0 + w, top + h)
                page.insert_image((shown * page.derotation_matrix).normalize(), stream=png, rotate=page.rotation, overlay=True)
            else:
                text = " ".join(it.text.split())
                size = min((y1 - y0) * 0.6, (x1 - x0) * 0.94 / max(fitz.get_text_length(text, fontname="helv", fontsize=1), 0.01))
                _stamp(page, text, fitz.Point(x0 + (x1 - x0) * 0.02, (y0 + y1) / 2 + size * 0.35), size, "helv", SIGN_INK)
        doc.save(out, garbage=3, deflate=True)
    pages = len({it.page for it in p.items})
    n = len(p.items)
    what = f"{n} item{'s' if n != 1 else ''} on {pages} page{'s' if pages != 1 else ''}"
    return Result(out, PDF, f"{base}_signed.pdf", f"Signed: {what}. This adds a picture of your signature. It isn't a certified digital signature.")


def sign_pages(src: Path, kind: Kind) -> dict:
    """Page pictures big enough to place a signature on, for Sign a PDF. Nothing is changed or kept."""
    if kind.family != "pdf":
        raise errors.pdf_only()
    imaging.check_engine(kind)
    fitz = imaging.fitz
    with _open(src) as doc:
        if doc.page_count > MAX_SIGN_PAGES:
            raise errors.too_many_pages(MAX_SIGN_PAGES, "Sign a PDF")
        pages = []
        for page in doc:
            r = page.rect
            zoom = SIGN_PAGE_PX / max(r.width, r.height)
            pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            data = base64.b64encode(pix.tobytes("jpeg", jpg_quality=72)).decode()
            pages.append({"w": pix.width, "h": pix.height, "image": f"data:image/jpeg;base64,{data}"})
    return {"pages": pages}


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
