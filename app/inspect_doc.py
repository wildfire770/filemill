"""Check a document before sending (IK-126, Check area; docs/plans/check-area.md).

Reads Word, Excel and PowerPoint files (their XML, no Office needed), PDFs and photos for what leaks when they're
sent outside: comments, tracked changes, hidden sheets, rows and slides, speaker notes, author and company in the
file details, embedded files, PDF annotations and attachments, photo location. Then a clean copy of what FileMill can
safely remove. Runs in the job's worker process; XML is parsed without external entities or network."""
import re
import zipfile
from pathlib import Path

from lxml import etree

from . import errors, imaging
from .checks import verdict
from .convert import Result

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS = {"w": W, "s": S, "p": P, "dc": "http://purl.org/dc/elements/1.1/", "cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
      "ep": "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"}
MAX_PART = 64 * 1024 * 1024
PARSER = etree.XMLParser(resolve_entities=False, no_network=True, huge_tree=False, remove_blank_text=False)
# Word parts that hold text, so comments, tracked changes and hidden text can be in any of them.
WORD_TEXT = re.compile(r"word/(document|header\d*|footer\d*|footnotes|endnotes)\.xml")


def _vanished(root) -> list:
    """Hidden-text marks that are on (<w:vanish/> or val=1/true), not ones switched off with val=0/false."""
    return [el for el in root.findall(".//w:vanish", NS) if (el.get(f"{{{W}}}val") or "true").lower() not in ("0", "false", "off")]


def _xml(z: zipfile.ZipFile, name: str):
    info = z.getinfo(name)
    if info.file_size > MAX_PART:
        raise errors.FileMillError(413, "Part of this file is too big to check.")
    return etree.fromstring(z.read(name), PARSER)


def _people(z: zipfile.ZipFile, names: set[str]) -> list[str]:
    out = []
    if "docProps/core.xml" in names:
        core = _xml(z, "docProps/core.xml")
        for tag in ("dc:creator", "cp:lastModifiedBy"):
            for el in core.findall(tag, NS):
                if (el.text or "").strip() and el.text.strip() not in out:
                    out.append(el.text.strip())
    company = ""
    if "docProps/app.xml" in names:
        el = _xml(z, "docProps/app.xml").find("ep:Company", NS)
        company = (el.text or "").strip() if el is not None else ""
    return out + ([f"company {company}"] if company else [])


def _office(src: Path) -> tuple[str, list[tuple[int, str]]]:
    """What leaks from a Word, Excel or PowerPoint file: [(2 serious / 1 worth knowing, plain words)]."""
    found: list[tuple[int, str]] = []
    with zipfile.ZipFile(src) as z:
        names = set(z.namelist())
        kind = "word" if "word/document.xml" in names else "excel" if "xl/workbook.xml" in names else "powerpoint" if "ppt/presentation.xml" in names else None
        if not kind:
            raise errors.FileMillError(415, "FileMill can check Word, Excel and PowerPoint files, PDFs and photos.")
        if kind == "word":
            doc = _xml(z, "word/document.xml")
            ins, dels = len(doc.findall(".//w:ins", NS)), len(doc.findall(".//w:del", NS))
            comments = len(_xml(z, "word/comments.xml").findall("w:comment", NS)) if "word/comments.xml" in names else 0
            hidden = sum(len(_vanished(_xml(z, n))) for n in names if WORD_TEXT.fullmatch(n))
            if comments:
                found.append((1, f"{comments} comment{'s' if comments != 1 else ''} the reader will see"))
            if ins or dels:
                found.append((1, f"Tracked changes ({ins + dels}) that show what was added and deleted"))
            if hidden:
                found.append((1, f"Hidden text in {hidden} place{'s' if hidden != 1 else ''}"))
        elif kind == "excel":
            wb = _xml(z, "xl/workbook.xml")
            hid = [sh.get("name") for sh in wb.findall(".//s:sheet", NS) if sh.get("state") in ("hidden", "veryHidden")]
            for name in hid:
                found.append((2, f"Sheet “{name}” is hidden, not deleted. Anyone who opens the file can unhide it"))
            rows = cols = 0
            for n in names:
                if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n):
                    sh = _xml(z, n)
                    rows += len(sh.findall(".//s:row[@hidden='1']", NS))
                    cols += len(sh.findall(".//s:col[@hidden='1']", NS))
            if rows or cols:
                found.append((1, f"Hidden {'rows' if rows else ''}{' and ' if rows and cols else ''}{'columns' if cols else ''} ({rows + cols})"))
            notes = sum(len(_xml(z, n).findall(".//s:comment", NS)) for n in names if re.fullmatch(r"xl/comments\d*\.xml", n))
            if notes:
                found.append((1, f"{notes} comment{'s' if notes != 1 else ''} on cells"))
            if any(n.startswith("xl/externalLinks/") for n in names):
                found.append((1, "Links to other files, which can show folder names on your network"))
        else:
            notes = sum(1 for n in names if re.fullmatch(r"ppt/notesSlides/notesSlide\d+\.xml", n))
            hidden = sum(1 for n in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", n) and _xml(z, n).get("show") == "0")
            comments = sum(1 for n in names if n.startswith("ppt/comments/"))
            if notes:
                found.append((1, f"Speaker notes on {notes} slide{'s' if notes != 1 else ''}"))
            if hidden:
                found.append((1, f"{hidden} hidden slide{'s' if hidden != 1 else ''}"))
            if comments:
                found.append((1, "Comments on slides"))
        embedded = sum(1 for n in names if re.match(r"(word|xl|ppt)/embeddings/", n))
        if embedded:
            found.append((1, f"{embedded} other file{'s' if embedded != 1 else ''} embedded inside"))
        people = _people(z, names)
        if people:
            found.append((0, f"The file details name {', '.join(people)}"))
    return kind, found


def _pdf(src: Path) -> list[tuple[int, str]]:
    found = []
    with imaging.fitz.open(src) as doc:
        if doc.needs_pass:
            raise errors.pdf_locked()
        # A sticky note's pop-up is its own annotation; count the note once.
        notes = sum(1 for page in doc for a in (page.annots() or []) if a.type[1] not in ("Link", "Widget", "Popup"))
        if notes:
            found.append((1, f"{notes} comment{'s' if notes != 1 else ''} or highlight{'s' if notes != 1 else ''} on the pages"))
        if doc.embfile_count():
            found.append((2, f"{doc.embfile_count()} file{'s' if doc.embfile_count() != 1 else ''} attached inside the PDF"))
        meta = doc.metadata or {}
        people = [v for k, v in meta.items() if k in ("author", "creator") and (v or "").strip() and not re.search(r"word|excel|acrobat|pdf|office|writer|chrome|libre|mupdf|quartz", v, re.I)]
        if people:
            found.append((0, f"The file details name {', '.join(dict.fromkeys(people))}"))
    return found


def _photo(src: Path, kind) -> list[tuple[int, str]]:
    from PIL import Image
    found = []
    with Image.open(src) as im:
        exif = im.getexif()
        gps = exif.get_ifd(0x8825) if exif else None
        if gps:
            found.append((1, "It records where the photo was taken (GPS location)"))
        if exif and (exif.get(0x0110) or exif.get(0x010F)):
            found.append((0, f"Camera details ({(exif.get(0x010F) or '').strip()} {(exif.get(0x0110) or '').strip()})".replace("( ", "(").replace(" )", ")")))
    return found


def inspect(src: Path, kind, filename: str) -> dict:
    """What would leak if this were sent outside, as a verdict for the Check card."""
    if kind.family == "pdf":
        what, found, can_clean = "PDF", _pdf(src), True
    elif kind.family == "image":
        what, found, can_clean = "photo", _photo(src, kind), kind.id in ("jpg", "png", "webp", "tiff")
    elif kind.family == "office" or zipfile.is_zipfile(src):
        if not zipfile.is_zipfile(src):
            raise errors.FileMillError(415, "This is an older Office file (97–2003). Save it as .docx, .xlsx or .pptx in Office, then check it again.")
        k, found = _office(src)
        # Word files get a full clean copy; for Excel and PowerPoint FileMill only clears the names in the file details.
        what, can_clean = {"word": "Word document", "excel": "spreadsheet", "powerpoint": "presentation"}[k], k == "word" or all(sev == 0 for sev, _ in found)
    else:
        raise errors.FileMillError(415, "FileMill can check Word, Excel and PowerPoint files, PDFs and photos.")
    if not found:
        return verdict("safe", "Safe to send", f"Nothing hidden: no comments, tracked changes or personal details in this {what}.",
                       ["No comments or tracked changes", "No names in the file details", "Nothing hidden or embedded"], "Check another file")
    found.sort(key=lambda f: -f[0])
    worst = found[0][0]
    ev = [t for _, t in found]
    if worst == 2:
        return verdict("dont", "Don’t send it yet", f"{found[0][1]}.", ev,
                       "Remove them and save a copy" if can_clean and kind.family == "pdf" else "Delete the hidden parts in Excel, then check again", "clean" if can_clean and kind.family == "pdf" else None)
    if worst == 1:
        return verdict("careful", "Be careful", f"It still has {found[0][1][0].lower() + found[0][1][1:]}.", ev, "Remove them and save a copy" if can_clean else "Check another file", "clean" if can_clean else None)
    return verdict("careful", "Almost ready", f"{found[0][1]}. Remove them if the reader shouldn’t see who made it.", ev, "Remove them and save a copy" if can_clean else "Check another file", "clean" if can_clean else None)


# ---- Clean copies -------------------------------------------------------------------------------------------------

def _accept_and_strip(doc) -> None:
    """Word: accept tracked changes and take out comments, in place."""
    for tag in ("del", "moveFrom", "rPrChange", "pPrChange", "sectPrChange", "tblPrChange", "trPrChange", "tcPrChange", "numberingChange",
                "commentRangeStart", "commentRangeEnd", "commentReference"):
        for el in doc.findall(f".//w:{tag}", NS):
            el.getparent().remove(el)
    for tag in ("ins", "moveTo"):
        for el in doc.findall(f".//w:{tag}", NS):
            parent, i = el.getparent(), el.getparent().index(el)
            for child in reversed(list(el)):
                parent.insert(i, child)
            parent.remove(el)
    # Hidden text is deleted, not unhidden: a run marked hidden goes, and so does the paragraph mark's own flag.
    for el in _vanished(doc):
        rpr = el.getparent()
        holder = rpr.getparent() if rpr is not None else None
        if holder is not None and holder.tag == f"{{{W}}}r" and holder.getparent() is not None:
            holder.getparent().remove(holder)
        elif rpr is not None:
            rpr.remove(el)


def _blank_props(data: bytes, core: bool) -> bytes:
    root = etree.fromstring(data, PARSER)
    tags = ("dc:creator", "cp:lastModifiedBy") if core else ("ep:Company", "ep:Manager")
    for t in tags:
        for el in root.findall(t, NS):
            el.text = ""
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def _clean_office(src: Path, out: Path) -> None:
    comment_parts = re.compile(r"word/(comments|commentsExtended|commentsIds|commentsExtensible|people)\.xml$")
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            name = info.filename
            if info.file_size > MAX_PART:
                raise errors.FileMillError(413, "Part of this file is too big to clean.")
            if comment_parts.match(name):
                continue
            data = zin.read(name)
            if WORD_TEXT.fullmatch(name):
                root = etree.fromstring(data, PARSER)
                _accept_and_strip(root)
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            elif name == "word/_rels/document.xml.rels":
                root = etree.fromstring(data, PARSER)
                for rel in list(root):
                    if re.search(r"(comments|commentsExtended|commentsIds|commentsExtensible|people)\.xml$", rel.get("Target", "")):
                        root.remove(rel)
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            elif name == "[Content_Types].xml":
                root = etree.fromstring(data, PARSER)
                for o in list(root):
                    if comment_parts.match((o.get("PartName") or "").lstrip("/")):
                        root.remove(o)
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            elif name == "docProps/core.xml":
                data = _blank_props(data, True)
            elif name == "docProps/app.xml":
                data = _blank_props(data, False)
            zout.writestr(info, data)


def clean(src: Path, kind, filename: str, job: Path) -> Result:
    """A clean copy: comments and tracked changes (accepted) out of Word files, names out of Office file details,
    comments, attachments and details out of PDFs, location and camera details out of photos."""
    stem, ext = Path(filename).stem or "document", Path(filename).suffix.lower() or ""
    if kind.family == "pdf":
        out = job / "clean.pdf"
        with imaging.fitz.open(src) as doc:
            for page in doc:
                for a in list(page.annots() or []):
                    if a.type[1] not in ("Link", "Widget"):
                        page.delete_annot(a)
            for name in list(doc.embfile_names()):
                doc.embfile_del(name)
            doc.set_metadata({})
            doc.del_xml_metadata()
            doc.save(out, garbage=4, deflate=True)
        return Result(out, "application/pdf", f"{stem}_clean.pdf", "Comments, attachments and file details removed.")
    if kind.family == "image":
        from PIL import Image
        out = job / f"clean{ext or '.jpg'}"
        with Image.open(src) as im:
            im = imaging.upright(im)
            fmt = {"jpg": "JPEG", "png": "PNG", "webp": "WEBP", "tiff": "TIFF"}.get(kind.id)
            if not fmt:
                raise errors.FileMillError(415, "FileMill can't clean this kind of picture. Convert it to JPG first.")
            # Keep the colour profile (colours, not personal details) so the picture really does look the same.
            keep = {"icc_profile": im.info["icc_profile"]} if im.info.get("icc_profile") else {}
            im.save(out, fmt, **keep, **({"quality": 95} if fmt in ("JPEG", "WEBP") else {}))
        return Result(out, {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "tiff": "image/tiff"}[kind.id], f"{stem}_clean{ext}", "Location and camera details removed. The picture looks the same.")
    out = job / f"clean{ext}"
    _clean_office(src, out)
    types = {".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
             ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation"}
    return Result(out, types.get(ext, "application/octet-stream"), f"{stem}_clean{ext}", "A clean copy. Open it once to check before you send it.")


def clean_job(src: Path, kind, base: str, job: Path, filename: str) -> Result:
    """Entry point for the job runner (app/main.py process): fn(src, kind, base, job, *extra)."""
    return clean(src, kind, filename, job)
