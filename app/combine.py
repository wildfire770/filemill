"""Combine pictures and PDFs, in the order given, into one PDF (backlog FM-053, FM-055). Contract in docs/api.md."""
from pathlib import Path

from . import convert, errors, imaging
from .config import Settings
from .sniff import Kind

MAX_FILES = 50


def combine(parts: list[tuple[Path, Kind, str]], job: Path, settings: Settings) -> convert.Result:
    """`parts` is (saved upload, kind, base name) in page order. Pictures become pages at 150 DPI, as in convert;
    PDFs are copied page for page, keeping links and annotations. Each file gets a bookmark with its name."""
    fitz = imaging.fitz
    out = fitz.open()
    toc: list[list] = []
    notes: list[str] = []
    for i, (src, kind, base) in enumerate(parts):
        try:
            if kind.family == "image":
                imaging.check_engine(kind)
                sub = job / f"part{i}"
                sub.mkdir()
                res = convert.convert(src, kind, "pdf", base, sub, settings)
                if res.note and res.note not in notes:
                    notes.append(res.note)
                pdf = res.path
            elif kind.family == "pdf":
                imaging.check_engine(kind)
                pdf = src
            else:
                raise errors.not_combinable()
            try:
                doc = fitz.open(pdf)
            except Exception:
                raise errors.damaged()
            with doc:
                if doc.needs_pass:
                    raise errors.pdf_locked()
                if doc.page_count == 0:
                    raise errors.damaged()
                start = out.page_count
                inner = doc.get_toc(simple=True) if kind.family == "pdf" else []
                out.insert_pdf(doc)
        except errors.FileMillError as e:
            raise errors.in_file(base, e)
        except Exception:
            raise errors.in_file(base, errors.damaged())
        toc.append([1, base, start + 1])
        toc.extend([lvl + 1, title, start + page] for lvl, title, page in inner)
    out.set_toc(toc)
    path = job / "combined.pdf"
    out.save(path, garbage=3, deflate=True)
    out.close()
    first = parts[0][2]
    return convert.Result(path, "application/pdf", f"{first}_combined.pdf", " ".join(notes))
