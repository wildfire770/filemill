"""The Check area's server-side checks (mock "FileMill Check and Fix", docs/plans/check-area.md).

Each check reads an uploaded file in the job's worker process (app/worker.py), after ClamAV, and returns a verdict for
the page's card: {"tone": "safe" | "careful" | "dont", "label", "reason", "ev": [up to 3], "next", "fix"}. `fix` names
what FileMill can do about it (None when nothing): "repair_pdf", "rename:<ext>" or "convert:<format>"."""
import re
import shutil
import zipfile
from pathlib import Path

from . import errors, imaging
from .convert import Result

# File endings people see, and what each one should really be.
EXPECT = {
    "pdf": "pdf", "docx": "zip", "xlsx": "zip", "pptx": "zip", "odt": "zip", "ods": "zip", "odp": "zip", "zip": "zip",
    "doc": "ole", "xls": "ole", "ppt": "ole", "msg": "ole", "jpg": "jpg", "jpeg": "jpg", "png": "png", "gif": "gif",
    "webp": "webp", "heic": "heic", "heif": "heic", "tif": "tiff", "tiff": "tiff", "bmp": "bmp",
    "pages": "zip", "numbers": "zip", "key": "zip", "txt": "text", "csv": "text",
}
NAME = {"pdf": "a PDF", "zip": "a ZIP archive", "ole": "an older Office file", "jpg": "a JPG picture", "png": "a PNG picture", "gif": "a GIF picture",
        "webp": "a WEBP picture", "heic": "an iPhone photo (HEIC)", "tiff": "a TIFF picture", "bmp": "a BMP picture", "exe": "a program", "text": "plain text"}
ENDING = {"pdf": "pdf", "zip": "zip", "jpg": "jpg", "png": "png", "gif": "gif", "webp": "webp", "heic": "heic", "tiff": "tif", "bmp": "bmp"}
APPLE = {"pages": "Apple Pages document", "numbers": "Apple Numbers spreadsheet", "key": "Apple Keynote presentation"}
# OpenDocument files, and other formats that are ZIP packages inside: never "rename it to .zip".
ODF = {"odt": ("OpenDocument text file", "Word"), "ods": ("OpenDocument spreadsheet", "Excel"), "odp": ("OpenDocument presentation", "PowerPoint"), "odg": ("OpenDocument drawing", "LibreOffice")}
ZIP_BASED = {"epub", "jar", "apk", "xpi", "vsix", "msix", "appx", "nupkg", "kmz", "3mf", "whl", "cbz", "ipa", "xps", "oxps", "sketch", "dwfx", "aab", "crx"}
# Endings people expect to be documents or pictures: text inside one is usually a web page saved by mistake.
NOT_TEXT = {"pdf", "docx", "xlsx", "pptx", "doc", "xls", "ppt", "jpg", "jpeg", "png", "gif", "zip", "heic", "tif", "tiff", "webp", "bmp", "odt", "ods", "odp"}
RENAME_TO = {"pdf", "zip", "jpg", "png", "gif", "webp", "tif", "bmp", "heic", "docx", "xlsx", "pptx"}


def verdict(tone: str, label: str, reason: str, ev: list[str], next_: str, fix: str | None = None) -> dict:
    return {"tone": tone, "label": label, "reason": reason, "ev": ev[:3], "next": next_, "fix": fix}


def _real_type(head: bytes) -> str | None:
    if head.startswith(b"PK\x03\x04") or head.startswith(b"PK\x05\x06"):
        return "zip"
    if head.startswith(b"%PDF") or b"%PDF-" in head[:1024]:
        return "pdf"
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return "ole"
    if head.startswith(b"MZ"):
        return "exe"
    for k, sig in (("jpg", b"\xff\xd8\xff"), ("png", b"\x89PNG\r\n\x1a\n"), ("gif", b"GIF8"), ("bmp", b"BM")):
        if head.startswith(sig):
            return k
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head[:4] in (b"II*\x00", b"MM\x00*"):
        return "tiff"
    if head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"heif", b"hevc"):
        return "heic"
    try:
        head[:2048].decode("utf-8")
        return "text" if head.strip() else None
    except UnicodeDecodeError:
        return None


def _pdf(src: Path, size: int, ending: str) -> dict:
    tail = src.read_bytes()[-2048:]
    complete = b"%%EOF" in tail
    try:
        doc = imaging.fitz.open(src)
    except Exception:
        return verdict("dont", "It can’t be opened", "The PDF is too damaged to read, even by FileMill.",
                       ["The file starts like a PDF but the rest can’t be read", "It may not have finished downloading" if not complete else "Part of it is missing or scrambled", f"Size: {size:,} bytes"], "Download it again")
    with doc:
        if doc.needs_pass:
            return verdict("careful", "It has a password", "The PDF is locked, so it opens only with its password.",
                           ["It’s a PDF that asks for a password to open", "FileMill can’t remove a password it doesn’t know", "The sender can send an unlocked copy"], "Ask the sender for the password")
        bad, total = 0, doc.page_count
        for page in doc:
            try:
                page.get_text("text")
            except Exception:
                bad += 1
        repaired = doc.is_repaired
    if total == 0:
        return verdict("dont", "There’s nothing in it", "The PDF has no pages.", ["It opens, but has 0 pages", "It may have been saved wrongly", "Ask the sender to save it again"], "Ask for a new copy")
    if not complete or repaired or bad:
        good = total - bad
        return verdict("careful", "Part of it is damaged", f"FileMill can save a repaired copy{'' if not bad else f' with the {good} pages it can read'}.",
                       [("The file ends early, as if the download stopped" if not complete else "Parts of the file’s index are broken"),
                        (f"{bad} of {total} pages can’t be read" if bad else f"All {total} pages can still be read"), "Some apps give up on files like this"], "Save a repaired copy", "repair_pdf")
    if ending != "pdf":
        return verdict("careful", "It’s a PDF with the wrong ending", f"It’s really a PDF, but its name ends in .{ending or 'nothing'}, so your computer picks the wrong app.",
                       [f"The name ends in .{ending}" if ending else "The name has no ending", "The contents are a normal PDF", f"{total} page{'s' if total != 1 else ''}, nothing damaged"], "Save it as a .pdf", "rename:pdf")
    return verdict("safe", "The file is fine", f"It’s a normal PDF with {total} page{'s' if total != 1 else ''}. Try opening it in your web browser instead.",
                   ["Nothing in it is damaged", "No password", "Your PDF app may be out of date or stuck"], "Open it in a browser")


def _zip(src: Path, ending: str) -> dict:
    try:
        with zipfile.ZipFile(src) as z:
            names = z.namelist()
            broken = z.testzip()
    except zipfile.BadZipFile:
        return verdict("dont", "Don’t keep trying", "The file is cut short. It didn’t finish downloading.",
                       ["The end of the file is missing", "Opening it again won’t help", "Programs that read it will say it’s damaged"], "Download it again")
    if broken:
        return verdict("careful", "Part of it is damaged", f"One part of the file ({broken}) can’t be read.", ["The file opens, but one part fails its check", "The rest may be fine", "It may have been damaged while copying"], "Download it again")
    office = "Word document" if any(n.startswith("word/") for n in names) else "Excel spreadsheet" if any(n.startswith("xl/") for n in names) else "PowerPoint presentation" if any(n.startswith("ppt/") for n in names) else None
    if any(n.startswith("Index/") and n.endswith(".iwa") for n in names) or ending in APPLE:
        what = APPLE.get(ending, "file from an Apple app (Pages, Numbers or Keynote)")
        return verdict("careful", "It’s from a Mac app", f"It’s an {what}. Windows doesn’t have that app, so it won’t open here.",
                       [f"It’s an {what}", "Nothing in it is damaged", "On a Mac, File → Export To → Word, Excel or PowerPoint"], "Ask the sender for a Word, Excel or PDF copy")
    if ending in ZIP_BASED:
        return verdict("safe", "The file is fine", f"It’s a .{ending} file, which is a kind of package. Nothing in it is damaged.",
                       ["The file is complete", f"It needs the app that makes .{ending} files", "IT can tell you which app that is"], "Ask IT which app opens it")
    if ending in ODF or ("mimetype" in names and not office):
        what, app = ODF.get(ending, ("OpenDocument file", "Word, Excel or PowerPoint"))
        return verdict("safe", "The file is fine", f"It’s an {what}, from LibreOffice or a similar app. Nothing in it is damaged.",
                       [f"It’s an {what}", f"{app} can open it (File → Open)", "LibreOffice opens it too"], f"Open it in {app}")
    if office:
        want = {"Word document": "docx", "Excel spreadsheet": "xlsx", "PowerPoint presentation": "pptx"}[office]
        if ending != want:
            return verdict("careful", f"It’s a {office} with the wrong ending", f"It’s really a {office}, but its name ends in .{ending or 'nothing'}.",
                           [f"The name ends in .{ending}" if ending else "The name has no ending", f"The contents are a normal {office}", "Nothing in it is damaged"], f"Save it as a .{want}", f"rename:{want}")
        return verdict("safe", "The file is fine", f"It’s a normal {office}. Nothing in it is damaged.", ["The file is complete", "No password", "Your Office app may need updating, or try Office on the web"], "Open it in Office on the web")
    if ending not in ("zip", ""):
        return verdict("careful", "It’s really a ZIP archive", f"Its name ends in .{ending}, but it’s a ZIP archive: a folder packed into one file.",
                       ["The contents are a normal ZIP archive", f"It holds {len(names)} file{'s' if len(names) != 1 else ''}", "Windows can open it once it ends in .zip"], "Save it as a .zip", "rename:zip")
    return verdict("safe", "The file is fine", f"It’s a ZIP archive with {len(names)} file{'s' if len(names) != 1 else ''}. Right-click it and choose Extract All.", ["The file is complete", "Nothing in it is damaged", "Windows opens ZIP files itself"], "Extract it")


def _ole(src: Path, ending: str) -> dict:
    data = src.read_bytes()
    if "EncryptionInfo".encode("utf-16-le") in data or "EncryptedPackage".encode("utf-16-le") in data:
        return verdict("careful", "It has a password", "It’s an Office file locked with a password, so it opens only with that password.",
                       ["The file is encrypted by Office", "FileMill can’t remove a password it doesn’t know", "The sender can send an unlocked copy"], "Ask the sender for the password")
    if "__substg1.0_".encode("utf-16-le") in data:
        return verdict("safe", "It’s an Outlook email", "It’s a saved Outlook message (.msg). Open it with Outlook, or check it in “Is this email real?”.",
                       ["It’s an Outlook .msg file", "Nothing in it is damaged", "Other mail apps can’t open .msg"], "Open it in Outlook")
    return verdict("safe", "It’s an older Office file", "It’s a Word, Excel or PowerPoint file in the 97–2003 format. Current Office opens it.",
                   ["It uses the old Office format", "Nothing about it looks damaged", "Office on the web or a current Office app can open it"], "Open it in Office")


def open_check(src: Path, filename: str) -> dict:
    """Why won't this file open? (IK-135): what's really wrong, and the fix FileMill can do."""
    size = src.stat().st_size
    ending = Path(filename).suffix.lower().lstrip(".")
    if size == 0:
        return verdict("dont", "Don’t keep trying", "The file is empty. It didn’t finish downloading or saving.",
                       ["Size: 0 bytes", "There’s nothing in it to open", "Opening it again won’t help"], "Download it again")
    with src.open("rb") as fh:
        head = fh.read(4096)
    real = _real_type(head)
    if real == "exe":
        return verdict("dont", "Don’t open it", "It’s a program, not a document. Programs can install things on your computer.",
                       [f"Its name ends in .{ending}" if ending else "It has no ending", "Inside, it’s a Windows program", "Documents never need to be programs"], "Report to IT")
    if real == "pdf":
        return _pdf(src, size, ending)
    if real == "zip":
        return _zip(src, ending)
    if real == "ole":
        return _ole(src, ending)
    if real in ("jpg", "png", "gif", "webp", "tiff", "bmp", "heic"):
        if real == "heic":
            return verdict("careful", "It’s an iPhone photo", "It’s a HEIC photo. Many Windows apps can’t open those, so FileMill can turn it into a JPG.",
                           ["It’s a HEIC picture from an iPhone or iPad", "Nothing in it is damaged", "JPG opens everywhere"], "Turn it into a JPG", "convert:jpg")
        try:
            from PIL import Image
            with Image.open(src) as im:
                im.verify()
        except Exception:
            return verdict("careful", "Part of it is damaged", "The picture is cut short or scrambled, so some apps refuse it.",
                           ["The file starts like a picture but doesn’t finish properly", "It may not have finished downloading", "Download it again if you can"], "Download it again")
        want = ENDING[real]
        if EXPECT.get(ending) != real:
            return verdict("careful", f"It’s {NAME[real]} with the wrong ending", f"It’s really {NAME[real]}, but its name ends in .{ending or 'nothing'}.",
                           [f"The name ends in .{ending}" if ending else "The name has no ending", f"The contents are {NAME[real]}", "Nothing in it is damaged"], f"Save it as a .{want}", f"rename:{want}")
        return verdict("safe", "The file is fine", f"It’s {NAME[real]} and nothing in it is damaged.", ["The picture is complete", "It opens here without problems", "Try another app, like your web browser"], "Open it in a browser")
    if real == "text" and ending in NOT_TEXT:
        page = re.search(rb"<(!doctype html|html|head|body)\b", head, re.I)
        return verdict("careful", f"It isn’t really a .{ending} file", f"It’s {'a web page' if page else 'plain text'} saved with a .{ending} name, so the app can’t read it."
                       + (" The download probably went to a sign-in or error page instead of the file." if page else ""),
                       [f"The name ends in .{ending}", f"Inside, it’s {'a web page (HTML)' if page else 'text'}", "Nothing can turn it back into the real file"],
                       "Sign in to the site and download it again")
    if real == "text":
        return verdict("safe", "It’s plain text", "It’s a text file. Notepad or any text app opens it.", ["The contents are readable text", f"Its name ends in .{ending}" if ending else "It has no ending", "Nothing in it is damaged"], "Open it in Notepad")
    return verdict("careful", "FileMill doesn’t know this kind of file", "It isn’t a document, picture, PDF or archive that FileMill recognises.",
                   [f"Its name ends in .{ending}" if ending else "It has no ending", f"Size: {size:,} bytes", "IT may know which app it needs"], "Report to IT")


def open_fix(src: Path, filename: str, fix: str, job: Path) -> Result:
    """The fix offered by open_check, as a file to save."""
    base = Path(filename).stem or "file"
    if fix == "repair_pdf":
        out = job / "repaired.pdf"
        with imaging.fitz.open(src) as doc:
            good = imaging.fitz.open()
            for i in range(doc.page_count):
                try:
                    doc[i].get_text("text")
                    good.insert_pdf(doc, from_page=i, to_page=i)
                except Exception:
                    continue
            if not good.page_count:
                raise errors.FileMillError(422, "None of the pages could be read, so there's nothing to save.")
            good.save(out, garbage=4, deflate=True)
        return Result(out, "application/pdf", f"{base}_repaired.pdf", "A repaired copy. Check it before you rely on it.")
    m = re.fullmatch(r"rename:([a-z]{2,4})", fix or "")
    if m and m.group(1) in RENAME_TO:
        out = job / "renamed"
        shutil.copyfile(src, out)
        types = {"pdf": "application/pdf", "zip": "application/zip", "jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp",
                 "tif": "image/tiff", "bmp": "image/bmp", "heic": "image/heic", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                 "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation"}
        return Result(out, types.get(m.group(1), "application/octet-stream"), f"{base}.{m.group(1)}", "The same file with the right ending.")
    raise errors.bad_params("fix")
