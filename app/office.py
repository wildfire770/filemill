"""Office documents to PDF (FM-058), and through PDF to pictures (FM-066), with LibreOffice in headless mode.

Runs inside the job's worker process (no network, memory and time limits), with a LibreOffice profile of its own in the
job folder, so jobs never share settings or a lock and nothing is left behind. LibreOffice doesn't run a document's
macros when converting. Password-protected documents are refused with a plain message instead of hanging on a prompt.
"""
import os
import shutil
import subprocess
import zipfile
from pathlib import Path

from . import errors

# OOXML and OpenDocument are zips; the part names say which program they belong to.
_ZIP_KINDS = (("word/", "docx"), ("xl/", "xlsx"), ("ppt/", "pptx"))
_ODF = {"application/vnd.oasis.opendocument.text": "odt", "application/vnd.oasis.opendocument.spreadsheet": "ods",
        "application/vnd.oasis.opendocument.presentation": "odp"}
_LEGACY = {"doc", "xls", "ppt", "rtf"}
TIMEOUT_S = 180


def binary() -> str | None:
    return shutil.which("soffice") or shutil.which("libreoffice")


def available() -> bool:
    return binary() is not None


def kind_of(src: Path, filename: str) -> str:
    """The document's own extension (docx, xlsx, pptx, odt, …), from what's inside it rather than its name, so a
    wrongly named file still converts. Old binary formats (.doc, .xls, .ppt) look alike inside, so their name decides."""
    head = src.open("rb").read(8)
    if head.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(src) as z:
                names = z.namelist()
                if "mimetype" in names:
                    ext = _ODF.get(z.read("mimetype").decode("ascii", "ignore").strip())
                    if ext:
                        return ext
                for prefix, ext in _ZIP_KINDS:
                    if any(n.startswith(prefix) for n in names):
                        return ext
        except zipfile.BadZipFile:
            raise errors.damaged()
        raise errors.FileMillError(415, "This is a ZIP of other files, not a document. Open it and convert the files inside.")
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        data = src.read_bytes()
        # A password-protected .docx/.xlsx/.pptx is stored inside an old-style container with an encrypted stream.
        if "EncryptedPackage".encode("utf-16-le") in data:
            raise errors.FileMillError(422, "This document has a password. Open it in Word, Excel or PowerPoint, remove the password (File → Info → Protect), save it and try again.", "office_locked")
        ext = Path(filename or "").suffix.lower().lstrip(".")
        return ext if ext in _LEGACY else "doc"
    if head.startswith(b"{\\rtf"):
        return "rtf"
    raise errors.unknown_type()


def to_pdf(src: Path, filename: str, job: Path, timeout: float = TIMEOUT_S) -> Path:
    """The document as a PDF in the job folder. Raises a FileMillError a person can act on."""
    exe = binary()
    if exe is None:
        raise errors.engine_missing("Office", "LibreOffice")
    ext = kind_of(src, filename)
    work = job / "office"
    work.mkdir(exist_ok=True)
    doc = work / f"document.{ext}"
    shutil.copyfile(src, doc)
    profile = work / "profile"
    cmd = [exe, "--headless", "--norestore", "--nolockcheck", "--nodefault", "--nologo", f"-env:UserInstallation={profile.as_uri()}",
           "--convert-to", "pdf", "--outdir", str(work), str(doc)]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env={"HOME": str(work), "PATH": os.environ.get("PATH", "/usr/bin:/bin")})
    except subprocess.TimeoutExpired:
        raise errors.FileMillError(422, "This document took too long to turn into a PDF. If it's very long, split it, or save it as a PDF from Word.", "office_timeout")
    out = work / "document.pdf"
    if r.returncode != 0 or not out.is_file() or out.stat().st_size == 0:
        raise errors.FileMillError(422, "FileMill couldn't turn this document into a PDF. If it opens in Word, Excel or PowerPoint, save it again and try.", "office_failed")
    return out
