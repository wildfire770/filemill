"""Text recognition (FM-059 Searchable PDF, FM-112 Copy text from a picture or scan).

Uses Tesseract from the Docker image (apt package `tesseract-ocr`) and OCRmyPDF from the Python dependencies,
both called as programs. OCRmyPDF 17 renders and writes pages with pypdfium2 and fpdf2, so no Ghostscript is
needed for plain (non-PDF/A) output. Without them, both tools say they aren't set up
(501) and the page shows them as "Not set up on this server". Runs inside the job's worker process (app/worker.py),
so the same memory cap applies; OCR jobs get their own, longer time limit (FILEMILL_OCR_TIMEOUT_S)."""
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import errors, imaging
from .convert import Result
from .config import Settings
from .sniff import Kind

MAX_PAGES = 200
TEXT_DPI = 300


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OcrParams(_Strict):
    """`lang`: Tesseract language codes joined with +, e.g. "eng" or "eng+deu"; only installed ones are accepted."""
    lang: str = Field("eng", max_length=40)

    @field_validator("lang")
    @classmethod
    def _known(cls, v: str) -> str:
        parts = v.split("+")
        if not all(p.isascii() and p.replace("_", "").isalnum() and 2 <= len(p) <= 12 for p in parts):
            raise ValueError("bad language")
        return v


class TextParams(OcrParams):
    layout: Literal["lines", "paragraphs"] = "paragraphs"


PARAMS: dict[str, type[_Strict]] = {"ocr": OcrParams, "text": TextParams}


@lru_cache(maxsize=1)
def available() -> bool:
    return bool(shutil.which("tesseract") and shutil.which("ocrmypdf"))


@lru_cache(maxsize=1)
def languages() -> tuple[str, ...]:
    """Installed Tesseract languages (osd, the orientation model, isn't one people pick)."""
    if not shutil.which("tesseract"):
        return ()
    try:
        out = subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return ()
    return tuple(sorted(l.strip() for l in out.splitlines()[1:] if l.strip() and l.strip() != "osd"))


def _need(p: OcrParams) -> None:
    if not available():
        raise errors.FileMillError(501, "Text recognition isn't set up on this server yet (it needs Tesseract and OCRmyPDF). Ask IT.", "engine_missing")
    if any(l not in languages() for l in p.lang.split("+")):
        raise errors.bad_params("text recognition")


def _run(cmd: list[str], timeout: float = 3600) -> subprocess.CompletedProcess:
    # The worker's own time limit stops the whole job; this is only a backstop.
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def _pages_with_text(src: Path) -> tuple[int, int]:
    with imaging.fitz.open(src) as doc:
        if doc.needs_pass:
            raise errors.pdf_locked()
        if doc.page_count > MAX_PAGES:
            raise errors.too_many_pages(MAX_PAGES, "Text recognition")
        return sum(1 for page in doc if page.get_text().strip()), doc.page_count


def _as_png(src: Path, kind: Kind, job: Path, settings: Settings, keep: tuple[str, ...]) -> Path:
    """The picture itself if the OCR programs read its format, otherwise an upright PNG copy (HEIC, ICO…)."""
    if kind.id in keep:
        return src
    out = job / "page.png"
    imaging.upright(imaging.open_image(src, kind, settings)).convert("RGB").save(out)
    return out


def searchable(p: OcrParams, src: Path, kind: Kind, base: str, job: Path, settings: Settings) -> Result:
    """A PDF (or a picture) with an invisible text layer over the scanned pages, so it can be searched and copied."""
    _need(p)
    out = job / "output.pdf"
    if kind.family == "pdf":
        with_text, total = _pages_with_text(src)
        if with_text == total:
            return Result(src, "application/pdf", f"{base}_searchable.pdf", "Every page already has text you can search and copy. You get the original.")
        source, note = src, (f"{total - with_text} of {total} pages were scans; those now have text you can search and copy." if with_text else "")
    elif kind.family == "image":
        imaging.check_engine(kind)
        # OCRmyPDF takes PNG, JPG and TIFF directly; the page size comes from the picture's DPI, or 300 if it has none.
        source, note = _as_png(src, kind, job, settings, ("png", "jpg", "tiff")), ""
    else:
        raise errors.FileMillError(415, "Text recognition works on PDFs and pictures.")
    cmd = ["ocrmypdf", "--skip-text", "--rotate-pages", "--deskew", "--output-type", "pdf", "--optimize", "1", "--jobs", "1", "-l", p.lang, "--quiet"]
    if kind.family == "image":
        cmd += ["--image-dpi", "300"]
    r = _run(cmd + [str(source), str(out)])
    if r.returncode not in (0, 4) or not out.is_file():  # 4: a page had to be rasterised, still a good result
        raise errors.FileMillError(422, "FileMill couldn't read the text in this file. Try a clearer scan (300 dpi, straight, good contrast).", "ocr_failed")
    return Result(out, "application/pdf", f"{base}_searchable.pdf", note or "Now you can search and copy the text. The pages look the same.")


UNSURE = 70  # Tesseract's confidence (0-100) under which a word is marked for checking (FM-143 A1)


def _ocr_image(path: Path, lang: str, layout: str, unsure: list[str] | None = None) -> str:
    """The text, with words laid out in lines and paragraphs as Tesseract found them. Words it wasn't sure of are added
    to `unsure` (letters and digits only, so stray punctuation isn't flagged)."""
    r = _run(["tesseract", str(path), "stdout", "-l", lang, "--psm", "4" if layout == "lines" else "3", "tsv"])
    if r.returncode != 0:
        raise errors.FileMillError(422, "FileMill couldn't read the text in this file. Try a clearer scan (300 dpi, straight, good contrast).", "ocr_failed")
    lines: dict[tuple[int, int, int], list[str]] = {}
    for row in r.stdout.splitlines()[1:]:
        c = row.split("\t")
        if len(c) < 12 or c[0] != "5" or not c[11].strip():
            continue
        word, conf = c[11].strip(), float(c[10])
        lines.setdefault((int(c[2]), int(c[3]), int(c[4])), []).append(word)
        if unsure is not None and 0 <= conf < UNSURE and any(ch.isalnum() for ch in word):
            unsure.append(word)
    out, last = [], None
    for (block, par, _), words in lines.items():
        if last is not None and (block, par) != last:
            out.append("")
        out.append(" ".join(words))
        last = (block, par)
    return "\n".join(out)


def _tidy(text: str) -> str:
    lines = [l.rstrip() for l in text.replace("\f", "\n").splitlines()]
    out: list[str] = []
    for l in lines:
        if l or (out and out[-1]):
            out.append(l)
    return "\n".join(out).strip() + "\n"


def text(p: TextParams, src: Path, kind: Kind, base: str, job: Path, settings: Settings) -> Result:
    """The text of a picture or PDF as a .txt file. PDF pages that already have text are read directly (exact);
    scanned pages go through Tesseract."""
    _need(p)
    parts: list[str] = []
    unsure: list[str] = []
    scanned = 0
    if kind.family == "pdf":
        _pages_with_text(src)
        fitz = imaging.fitz
        with fitz.open(src) as doc:
            for i, page in enumerate(doc, 1):
                t = page.get_text().strip()
                if not t:
                    img = job / f"page{i}.png"
                    page.get_pixmap(dpi=TEXT_DPI).save(img)
                    t = _ocr_image(img, p.lang, p.layout, unsure).strip()
                    img.unlink(missing_ok=True)
                    scanned += 1
                parts.append(t if doc.page_count == 1 else f"--- Page {i} ---\n{t}")
    elif kind.family == "image":
        imaging.check_engine(kind)
        # Tesseract reads PNG, JPG, TIFF, BMP, GIF and WEBP; anything else (HEIC, ICO) goes through Pillow first.
        path = _as_png(src, kind, job, settings, ("png", "jpg", "tiff", "bmp", "gif", "webp"))
        parts.append(_ocr_image(path, p.lang, p.layout, unsure))
    else:
        raise errors.FileMillError(415, "Text recognition works on PDFs and pictures.")
    body = _tidy("\n\n".join(parts))
    if not body.strip():
        raise errors.FileMillError(422, "FileMill found no words in this picture. Is it a photo of a document? Try a straighter, brighter one.", "no_text")
    out = job / "output.txt"
    out.write_text(body, encoding="utf-8")
    words = len(body.split())
    note = f"{words:,} words found." + (" Read with text recognition, so check names and numbers." if kind.family == "image" or scanned else "")
    marked = list(dict.fromkeys(unsure))[:200]
    return Result(out, "text/plain; charset=utf-8", f"{base}.txt", note, {"unsure": marked} if marked else None)


def run(tool: str, params: BaseModel, src: Path, kind: Kind, base: str, job: Path, settings: Settings) -> Result:
    fn = searchable if tool == "ocr" else text
    return fn(params, src, kind, base, job, settings)  # type: ignore[arg-type]
