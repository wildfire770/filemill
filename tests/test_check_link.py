"""Check area: "Check a link or file", the file half (IK-012). Never "Safe": the best is "No known problems found"."""
import io
import zipfile

from conftest import fixture


def check(client, name, data):
    r = client.post("/api/check/link", files={"file": (name, data)})
    assert r.status_code == 200, r.text
    return r.json()


def zipped(files: dict[str, bytes], password: bool = False) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n, d in files.items():
            z.writestr(n, d)
    data = bytearray(buf.getvalue())
    if password:  # set the "encrypted" flag on every entry, as a locked zip would
        for sig in (b"PK\x03\x04", b"PK\x01\x02"):
            i = data.find(sig)
            while i != -1:
                off = i + (6 if sig == b"PK\x03\x04" else 8)
                data[off] |= 1
                i = data.find(sig, i + 4)
    return bytes(data)


def test_an_ordinary_pdf_has_no_known_problems_but_is_never_called_safe(client):
    v = check(client, "Agreement.pdf", fixture("agreement.pdf").read_bytes())
    assert (v["tone"], v["label"]) == ("none", "No known problems found")
    assert v["reason"].endswith("This doesn’t prove it’s safe.")
    assert "safe" not in v["label"].lower()


def test_a_program_pretending_to_be_a_document(client):
    v = check(client, "Statement.pdf.exe", b"MZ\x90\x00" + b"\x00" * 100)
    assert (v["tone"], v["label"]) == ("dont", "Don’t open it")
    assert "named like a .pdf but it’s really a .exe program" in v["reason"]
    v = check(client, "Invoice.docx", b"MZ\x90\x00" + b"\x00" * 100)
    assert v["tone"] == "dont" and "really a program" in v["reason"]


def test_archives_with_programs_or_passwords(client):
    v = check(client, "Photos.zip", zipped({"photos/IMG_001.jpg.scr": b"MZ"}))
    assert v["tone"] == "dont" and "Inside it is a program (IMG_001.jpg.scr)" in v["reason"]
    v = check(client, "Remittance.zip", zipped({"remittance.pdf": b"%PDF-1.4"}, password=True))
    assert v["tone"] == "careful" and "password" in v["reason"]


def test_macros_and_a_fake_sign_in_page(client):
    v = check(client, "Budget.xlsm", zipped({"[Content_Types].xml": b"<Types/>", "xl/vbaProject.bin": b"\x00"}))
    assert v["tone"] == "careful" and "macros" in v["reason"] and "Enable Content" in v["next"]
    v = check(client, "Voicemail.html", b'<html><form action="https://x.top/p"><input type="password" name="p"></form>Sign in to listen</html>')
    assert v["tone"] == "dont" and "sign-in form" in v["reason"]


def test_reports_are_accepted_for_the_link_check(client):
    assert client.post("/api/check/link", files={"file": ("e.txt", b"")}).json()["label"] == "It’s empty"
