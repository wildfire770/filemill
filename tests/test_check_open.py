"""Check area: "Why won't this file open?" (IK-135, docs/plans/check-area.md). What's really wrong, and the fix."""
import io
import zipfile

import pymupdf

from conftest import fixture


def check(client, name, data):
    r = client.post("/api/check/open", files={"file": (name, data)})
    assert r.status_code == 200, r.text
    return r.json()


def test_empty_file(client):
    v = check(client, "Minutes 14 Oct.docx", b"")
    assert (v["tone"], v["label"], v["fix"]) == ("dont", "Don’t keep trying", None)
    assert "Size: 0 bytes" in v["ev"]


def test_a_fine_pdf_and_one_with_the_wrong_ending(client):
    pdf = fixture("two_pages.pdf").read_bytes()
    v = check(client, "Report.pdf", pdf)
    assert (v["tone"], v["label"]) == ("safe", "The file is fine")
    v = check(client, "Report.docx", pdf)
    assert (v["tone"], v["fix"]) == ("careful", "rename:pdf")
    r = client.post("/api/check/open/fix", files={"file": ("Report.docx", pdf)}, data={"fix": "rename:pdf"})
    assert r.status_code == 200 and "Report.pdf" in r.headers["content-disposition"] and r.content == pdf


def test_a_pdf_cut_short_gets_a_repaired_copy(client):
    pdf = fixture("two_pages.pdf").read_bytes()
    cut = pdf[: int(len(pdf) * 0.8)]
    v = check(client, "Site survey.pdf", cut)
    assert v["tone"] in ("careful", "dont")
    if v["fix"] == "repair_pdf":
        r = client.post("/api/check/open/fix", files={"file": ("Site survey.pdf", cut)}, data={"fix": "repair_pdf"})
        assert r.status_code == 200 and "Site survey_repaired.pdf" in r.headers["content-disposition"]
        assert pymupdf.open(stream=r.content, filetype="pdf").page_count >= 1


def test_a_locked_pdf(client, tmp_path):
    doc = pymupdf.open()
    doc.new_page()
    out = tmp_path / "locked.pdf"
    doc.save(out, encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="secret", owner_pw="owner")
    v = check(client, "Statement.pdf", out.read_bytes())
    assert (v["tone"], v["label"]) == ("careful", "It has a password")


def test_a_zip_cut_short_and_a_word_file_named_wrong(client):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", "<w:document/>" * 200)
    data = buf.getvalue()
    v = check(client, "Letter.zip", data)
    assert (v["label"], v["fix"]) == ("It’s a Word document with the wrong ending", "rename:docx")
    v = check(client, "Letter.docx", data[: len(data) // 2])
    assert (v["tone"], v["next"]) == ("dont", "Download it again")


def test_a_program_pretending_to_be_a_document(client):
    v = check(client, "Statement.pdf.exe", b"MZ\x90\x00" + b"\x00" * 200)
    assert (v["tone"], v["label"]) == ("dont", "Don’t open it")


def test_an_iphone_photo_is_offered_as_a_jpg(client):
    v = check(client, "IMG_4821.heic", fixture("photo.heic").read_bytes())
    assert (v["label"], v["fix"]) == ("It’s an iPhone photo", "convert:jpg")


def test_unknown_files_are_checked_not_refused(client):
    v = check(client, "data.bin", bytes(range(256)) * 4)
    assert v["tone"] == "careful" and v["next"] == "Report to IT"


def _zip(entries: dict[str, bytes]) -> bytes:
    import io
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n, d in entries.items():
            z.writestr(n, d)
    return buf.getvalue()


def test_opendocument_and_other_packages_are_not_renamed_to_zip(client):
    for name, entries in (("Minutes.odt", {"mimetype": b"application/vnd.oasis.opendocument.text", "content.xml": b"<x/>"}),
                          ("Handbook.epub", {"mimetype": b"application/epub+zip", "OEBPS/a.xhtml": b"<x/>"})):
        v = client.post("/api/check/open", files={"file": (name, _zip(entries))}).json()
        assert (v["tone"], v["fix"]) == ("safe", None), (name, v)
    assert "OpenDocument" in client.post("/api/check/open", files={"file": ("Minutes.odt", _zip({"mimetype": b"x"}))}).json()["reason"]


def test_a_web_page_saved_as_a_pdf(client):
    v = client.post("/api/check/open", files={"file": ("Report.pdf", b"<!DOCTYPE html><html><head><title>Sign in</title></head></html>")}).json()
    assert (v["tone"], v["label"]) == ("careful", "It isn’t really a .pdf file") and "sign-in or error page" in v["reason"]


def test_the_rename_fix_only_offers_known_endings(client):
    r = client.post("/api/check/open/fix", files={"file": ("x.pdf", b"%PDF-1.4")}, data={"fix": "rename:exe"})
    assert r.status_code == 400
