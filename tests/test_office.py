"""Office documents to PDF (FM-058) and on to pictures (FM-066). LibreOffice itself is checked against the Docker image
(docs/testing.md); here a stand-in plays its part, so the rest is tested everywhere."""
import io
import subprocess
import zipfile
from pathlib import Path

import pymupdf
import pytest

from app import errors, office


def zipped(tmp_path: Path, name: str, parts: dict[str, bytes]) -> Path:
    p = tmp_path / name
    with zipfile.ZipFile(p, "w") as z:
        for k, v in parts.items():
            z.writestr(k, v)
    return p


@pytest.mark.parametrize("parts, ext", [
    ({"[Content_Types].xml": b"", "word/document.xml": b""}, "docx"),
    ({"[Content_Types].xml": b"", "xl/workbook.xml": b""}, "xlsx"),
    ({"[Content_Types].xml": b"", "ppt/presentation.xml": b""}, "pptx"),
    ({"mimetype": b"application/vnd.oasis.opendocument.text", "content.xml": b""}, "odt"),
    ({"mimetype": b"application/vnd.oasis.opendocument.spreadsheet", "content.xml": b""}, "ods"),
])
def test_what_kind_of_document(tmp_path, parts, ext):
    # The name doesn't matter: a .docx called "report.pdf.zip" is still a .docx.
    assert office.kind_of(zipped(tmp_path, "report.pdf.zip", parts), "report.pdf.zip") == ext


def test_a_plain_zip_is_not_a_document(tmp_path):
    with pytest.raises(errors.FileMillError) as e:
        office.kind_of(zipped(tmp_path, "photos.zip", {"a.jpg": b"x"}), "photos.zip")
    assert e.value.status == 415 and "ZIP of other files" in e.value.detail


def test_old_formats_go_by_their_name_and_passwords_are_refused(tmp_path):
    ole = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + bytes(504)
    old = tmp_path / "budget"; old.write_bytes(ole)
    assert office.kind_of(old, "Budget 2026.XLS") == "xls"
    assert office.kind_of(old, "") == "doc"
    locked = tmp_path / "locked"; locked.write_bytes(ole + "EncryptedPackage".encode("utf-16-le"))
    with pytest.raises(errors.FileMillError) as e:
        office.kind_of(locked, "Payroll.xlsx")
    assert "has a password" in e.value.detail
    rtf = tmp_path / "note"; rtf.write_bytes(b"{\\rtf1 hello}")
    assert office.kind_of(rtf, "note.rtf") == "rtf"


def fake_soffice(monkeypatch, *, fail: bool = False, hang: bool = False):
    """Stands in for LibreOffice: writes a two-page PDF where it would, and records the command."""
    seen = {}
    monkeypatch.setattr(office, "binary", lambda: "/usr/bin/soffice")

    def run(cmd, **kw):
        seen["cmd"], seen["env"] = cmd, kw.get("env")
        if hang:
            raise subprocess.TimeoutExpired(cmd, kw.get("timeout"))
        outdir = Path(cmd[cmd.index("--outdir") + 1])
        if not fail:
            doc = pymupdf.open()
            for i in range(2):
                doc.new_page().insert_text((72, 72), f"Page {i + 1}")
            doc.save(outdir / "document.pdf")
        return subprocess.CompletedProcess(cmd, 1 if fail else 0, "", "")
    monkeypatch.setattr(office.subprocess, "run", run)
    return seen


def test_to_pdf_uses_a_profile_of_its_own(monkeypatch, tmp_path):
    seen = fake_soffice(monkeypatch)
    src = zipped(tmp_path, "input", {"word/document.xml": b""})
    out = office.to_pdf(src, "letter.docx", tmp_path)
    assert out.read_bytes()[:5] == b"%PDF-"
    assert "--headless" in seen["cmd"] and any(c.startswith("-env:UserInstallation=file:") and str(tmp_path.name) in c for c in seen["cmd"])
    assert seen["cmd"][-1].endswith("document.docx") and seen["env"]["HOME"].startswith(str(tmp_path))


def test_to_pdf_failures_are_explained(monkeypatch, tmp_path):
    src = zipped(tmp_path, "input", {"word/document.xml": b""})
    fake_soffice(monkeypatch, fail=True)
    with pytest.raises(errors.FileMillError, match="couldn't turn this document into a PDF"):
        office.to_pdf(src, "a.docx", tmp_path)
    fake_soffice(monkeypatch, hang=True)
    with pytest.raises(errors.FileMillError, match="took too long"):
        office.to_pdf(src, "a.docx", tmp_path)


def test_convert_a_document_to_pdf_and_to_pictures(monkeypatch, client):
    fake_soffice(monkeypatch)
    monkeypatch.setattr(office, "available", lambda: True)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "")
        z.writestr("word/document.xml", "")
    r = client.post("/api/convert", files={"file": ("Minutes.docx", buf.getvalue())}, data={"to": "pdf"})
    assert r.status_code == 200 and r.content[:5] == b"%PDF-" and "Minutes.pdf" in r.headers["content-disposition"]
    assert "LibreOffice" in r.headers["x-filemill-note"]
    # FM-066: on to pictures in one step, a picture per page.
    r = client.post("/api/convert", files={"file": ("Minutes.docx", buf.getvalue())}, data={"to": "png"})
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    assert sorted(zipfile.ZipFile(io.BytesIO(r.content)).namelist())[0].endswith(".png")
    assert client.get("/api/health").json()["engines"]["office"] is True


def test_without_libreoffice_it_says_so(monkeypatch, client):
    monkeypatch.setattr(office, "available", lambda: False)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", "")
    r = client.post("/api/convert", files={"file": ("a.docx", buf.getvalue())}, data={"to": "pdf"})
    assert r.status_code in (415, 422, 501) and "LibreOffice" in r.json()["detail"]
