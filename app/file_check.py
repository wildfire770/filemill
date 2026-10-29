"""Check area: "Check a link or file", the file half (IK-012; docs/plans/check-area.md).

After ClamAV: a program pretending to be a document (Statement.pdf.exe, or a document name on a program inside),
programs and scripts, web pages with a sign-in form, Office files with macros, PDFs that run things when opened,
archives with programs inside or a password that hides them from the scanner. Nothing is fetched from the internet.
Per docs/proposals/suspicious-check.md the best answer is "No known problems found", never "Safe": no check proves it."""
import re
import zipfile
from pathlib import Path

from .checks import _real_type, verdict

# Endings that run something when opened on Windows (or a Mac).
RUNS = {"exe", "scr", "com", "pif", "bat", "cmd", "msi", "msix", "appx", "cpl", "hta", "js", "jse", "vbs", "vbe", "wsf", "wsh", "ps1", "psm1", "lnk",
        "reg", "jar", "dll", "sys", "iso", "img", "vhd", "vhdx", "application", "gadget", "inf", "scf", "url", "chm", "app", "dmg", "pkg", "command", "sh"}
DOCS = {"pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "rtf", "jpg", "jpeg", "png", "gif", "zip", "odt", "ods", "mp3", "mp4", "wav", "html", "htm"}
MACRO_ENDINGS = {"docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "potm", "ppam", "xlsb"}
WEB = {"html", "htm", "shtml", "xhtml", "svg", "mht", "mhtml"}
NOTHING = "No known problems found"
ARCHIVE_SIGS = ((b"Rar!\x1a\x07", "RAR"), (b"7z\xbc\xaf\x27\x1c", "7-Zip"), (b"\x1f\x8b", "gzip"))


def _endings(name: str) -> list[str]:
    return [p.lower() for p in name.split(".")[1:]]


def _zip_findings(src: Path, ending: str) -> tuple[list[str], list[str]]:
    """(bad, warn) from inside a zip: an Office file's macros, or an archive's programs and passwords."""
    bad, warn = [], []
    try:
        with zipfile.ZipFile(src) as z:
            infos = z.infolist()
            names = [i.filename for i in infos]
            if any(n.lower().endswith("vbaproject.bin") for n in names):
                warn.append("It has macros: small programs that run inside Office")
            if ending in ("docx", "xlsx", "pptx", "docm", "xlsm", "pptm") or "[Content_Types].xml" in names:
                return bad, warn
            programs = [n for n in names if _endings(n.rsplit("/", 1)[-1]) and _endings(n.rsplit("/", 1)[-1])[-1] in RUNS]
            if programs:
                bad.append(f"Inside it is a program ({programs[0].rsplit('/', 1)[-1]})")
            if any(i.flag_bits & 0x1 for i in infos):
                warn.append("It’s locked with a password, so the virus scanner can’t see inside")
            if any(_endings(n)[-1:] and _endings(n)[-1] in ("zip", "rar", "7z", "iso", "img") for n in names):
                warn.append("It has another archive inside, a common way to hide things from scanners")
    except (zipfile.BadZipFile, OSError, ValueError):
        warn.append("It looks like a zip file but FileMill couldn’t open it")
    return bad, warn


def file_check(src: Path, filename: str, scanned: bool) -> dict:
    name = Path(filename).name or "file"
    ends = _endings(name)
    ending = ends[-1] if ends else ""
    data = src.read_bytes()
    head = data[:4096]
    real = _real_type(head)
    bad, warn = [], []
    if not data:
        return verdict("careful", "It’s empty", "The file has nothing in it, so there’s nothing to check.", ["0 bytes"], "Check another file")
    # A program pretending to be a document.
    if len(ends) >= 2 and ending in RUNS and ends[-2] in DOCS:
        bad.append(f"It’s named like a .{ends[-2]} but it’s really a .{ending} program")
    elif real == "exe" and ending not in RUNS:
        bad.append(f"It’s named .{ending or 'nothing'} but it’s really a program")
    elif ending in RUNS or real == "exe" or head[:4] == b"\x7fELF":
        bad.append(f"It’s a program (.{ending or 'program'}): opening it runs it")
    if re.search(r"[‮‭]", name):
        bad.append("Its name uses a hidden character that reverses the letters, to hide the real ending")
    # Web pages are a common way to deliver a fake sign-in page as an attachment.
    if ending in WEB:
        text = data[:2_000_000].decode("utf-8", "replace").lower()
        if re.search(r"<input[^>]+type=[\"']?password", text) or (re.search(r"<form\b", text) and re.search(r"sign ?in|log ?in|password|verify", text)):
            bad.append("It’s a web page with a sign-in form: attachments like this steal passwords")
        elif "<script" in text:
            warn.append("It’s a web page with code that runs when you open it")
    # Office macros.
    if ending in MACRO_ENDINGS:
        warn.append("It’s an Office file that can hold macros (small programs)")
    if real == "zip":
        b, w = _zip_findings(src, ending)
        bad += b
        warn += [x for x in w if not ("macros" in x and any("macros" in y for y in warn))]
    elif real == "ole" and (b"_VBA_PROJECT" in data or b"V\x00B\x00A\x00" in data):
        warn.append("It has macros: small programs that run inside Office")
    elif real == "pdf" and re.search(rb"/(JavaScript|JS|Launch|EmbeddedFile)\b", data):
        warn.append("It’s a PDF with code or files inside that can run when it opens")
    for sig, kind in ARCHIVE_SIGS:
        if head.startswith(sig):
            warn.append(f"It’s a {kind} archive: FileMill can’t look inside it")
    scan_line = "The virus scanner found no known malware" if scanned else "No virus scanner is set up on this FileMill"
    if bad:
        return verdict("dont", "Don’t open it", f"{bad[0]}.", bad + warn, "Report to IT")
    if warn:
        nxt = "Only click Enable Content if you were expecting it from someone you know; ask IT if unsure" if any("macros" in w for w in warn) else "Ask the sender, using a number or address you already have"
        return verdict("careful", "Be careful", f"{warn[0]}.", warn + [scan_line], nxt)
    return verdict("none", NOTHING, "Nothing FileMill knows to look for is in it. This doesn’t prove it’s safe.",
                   [scan_line, "It isn’t a program and has no programs inside", "No macros, sign-in forms or hidden endings"],
                   "Check another file")
