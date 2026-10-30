"""Check area: "Check a document before sending" (IK-126). What leaks, and a clean copy."""
import io
import zipfile

import pymupdf
from PIL import Image

from conftest import fixture

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Jane Okafor</dc:creator><cp:lastModifiedBy>Jane Okafor</cp:lastModifiedBy></cp:coreProperties>')


def docx(comments=True, changes=True, author=True) -> bytes:
    body = f'<w:document {W}><w:body><w:p>'
    if comments:
        body += '<w:commentRangeStart w:id="0"/>'
    body += '<w:r><w:t>Our price is </w:t></w:r>'
    if changes:
        body += '<w:del w:id="1" w:author="Jane"><w:r><w:delText>$9,000</w:delText></w:r></w:del><w:ins w:id="2" w:author="Jane"><w:r><w:t>$12,000</w:t></w:r></w:ins>'
    else:
        body += '<w:r><w:t>$12,000</w:t></w:r>'
    if comments:
        body += '<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>'
    body += '</w:p></w:body></w:document>'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/comments.xml" ContentType="x"/></Types>')
        z.writestr("word/document.xml", body)
        z.writestr("word/_rels/document.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="comments.xml" Type="c"/></Relationships>')
        if comments:
            z.writestr("word/comments.xml", f'<w:comments {W}><w:comment w:id="0" w:author="Jane"><w:p><w:r><w:t>Can we go lower?</w:t></w:r></w:p></w:comment></w:comments>')
        if author:
            z.writestr("docProps/core.xml", CORE)
    return buf.getvalue()


def check(client, name, data):
    r = client.post("/api/check/inspect", files={"file": (name, data)})
    assert r.status_code == 200, r.text
    return r.json()


def test_a_word_file_with_comments_and_changes_then_a_clean_copy(client):
    v = check(client, "Tender response v6.docx", docx())
    assert (v["tone"], v["fix"]) == ("careful", "clean")
    assert any("1 comment" in e for e in v["ev"]) and any("Tracked changes" in e for e in v["ev"]) and any("Jane Okafor" in e for e in v["ev"])
    r = client.post("/api/check/inspect/clean", files={"file": ("Tender response v6.docx", docx())})
    assert r.status_code == 200 and "Tender response v6_clean.docx" in r.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        doc = z.read("word/document.xml").decode()
        assert "$12,000" in doc and "$9,000" not in doc and "w:ins" not in doc and "commentReference" not in doc
        assert "word/comments.xml" not in z.namelist() and "Jane Okafor" not in z.read("docProps/core.xml").decode()
        assert "comments.xml" not in z.read("word/_rels/document.xml.rels").decode()
    assert check(client, "clean.docx", r.content)["tone"] == "safe"


def test_a_clean_word_file_is_safe_to_send(client):
    v = check(client, "Quote.docx", docx(comments=False, changes=False, author=False))
    assert (v["tone"], v["label"]) == ("safe", "Safe to send")


def test_a_hidden_sheet_is_a_dont(client):
    buf = io.BytesIO()
    S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook {S}><sheets><sheet name="Staff" sheetId="1"/><sheet name="Payroll_raw" sheetId="2" state="hidden"/></sheets></workbook>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {S}><sheetData><row r="2" hidden="1"/></sheetData></worksheet>')
    v = check(client, "Staff list.xlsx", buf.getvalue())
    assert (v["tone"], v["label"], v["fix"]) == ("dont", "Don’t send it yet", None)
    assert "Payroll_raw" in v["reason"] and any("Hidden rows" in e for e in v["ev"])


def test_a_pdf_with_a_comment_and_an_attachment(client, tmp_path):
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Contract")
    page.add_text_annot((100, 100), "Check clause 4 with legal")
    doc.embfile_add("notes.txt", b"internal notes")
    doc.set_metadata({"author": "Jane Okafor"})
    out = tmp_path / "c.pdf"
    doc.save(out)
    v = check(client, "Contract.pdf", out.read_bytes())
    assert (v["tone"], v["fix"]) == ("dont", "clean") and any("attached" in e for e in v["ev"]) and any("comment" in e for e in v["ev"])
    r = client.post("/api/check/inspect/clean", files={"file": ("Contract.pdf", out.read_bytes())})
    clean = pymupdf.open(stream=r.content, filetype="pdf")
    assert clean.embfile_count() == 0 and not list(clean[0].annots()) and not (clean.metadata or {}).get("author")


def test_photo_location(client):
    im = Image.open(fixture("photo_rotated.jpg"))
    exif = im.getexif()
    exif[0x010F] = "Apple"
    exif[0x8825] = {1: "N", 2: (51.0, 30.0, 0.0)}
    buf = io.BytesIO()
    im.save(buf, "JPEG", exif=exif)
    v = check(client, "Garden.jpg", buf.getvalue())
    assert v["tone"] == "careful" and "GPS" in v["reason"]
    r = client.post("/api/check/inspect/clean", files={"file": ("Garden.jpg", buf.getvalue())})
    assert check(client, "Garden_clean.jpg", r.content)["tone"] == "safe"


def test_hidden_text_is_deleted_from_the_clean_copy_not_revealed(client):
    body = (f'<w:document {W}><w:body><w:p><w:r><w:t>Our price is $12,000. </w:t></w:r>'
            '<w:r><w:rPr><w:vanish/></w:rPr><w:t>Our floor is $9,000.</w:t></w:r>'
            '<w:r><w:rPr><w:vanish w:val="0"/></w:rPr><w:t>Visible.</w:t></w:r></w:p></w:body></w:document>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", body)
        z.writestr("word/footnotes.xml", f'<w:footnotes {W}><w:footnote><w:p><w:del w:id="9" w:author="J"><w:r><w:delText>old note</w:delText></w:r></w:del></w:p></w:footnote></w:footnotes>')
    v = check(client, "Quote.docx", buf.getvalue())
    assert any("Hidden text in 1 place" in e for e in v["ev"]), v["ev"]
    r = client.post("/api/check/inspect/clean", files={"file": ("Quote.docx", buf.getvalue())})
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        doc, notes = z.read("word/document.xml").decode(), z.read("word/footnotes.xml").decode()
    assert "$9,000" not in doc and "$12,000" in doc and "Visible." in doc
    assert "old note" not in notes
