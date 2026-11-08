"""Redact a PDF (FM-056, mock 3d): find and mark, then real removal that fails closed."""
import io
import json

import pymupdf
import pytest
from PIL import Image

from app import pdftools
from conftest import upload

LINES = ["Equipment purchase agreement", "Buyer: Jordan Mitchell", "Phone: (402) 555-0148", "Email: jordan.m@example.com",
         "Account no. 4417 2290 8813", "Delivery on 2026-11-03 to the north yard."]


def agreement(path, rotate=0):
    """Mock 3d's agreement on page 1 (with a comment and an author), and a second page with a picture of a phone number."""
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    for i, line in enumerate(LINES):
        page.insert_text((72, 100 + 24 * i), line, fontsize=12)
    page.add_text_annot((400, 100), "Call Jordan on (402) 555-0148")
    page.set_rotation(rotate)
    scan = doc.new_page(width=595, height=842)
    img = Image.new("RGB", (400, 100), "white")
    buf = io.BytesIO()
    img.save(buf, "PNG")
    scan.insert_image(pymupdf.Rect(72, 72, 472, 172), stream=buf.getvalue())
    doc.set_metadata({"author": "Jordan Mitchell", "title": "Agreement"})
    doc.save(path)
    return path


def find(client, path, params=None):
    with open(path, "rb") as fh:
        return client.post("/api/pdf/find", files={"file": (path.name, fh)}, data={"params": json.dumps(params or {})})


def redact(client, path, boxes):
    with open(path, "rb") as fh:
        return client.post("/api/tools/redact", files={"file": (path.name, fh)}, data={"params": json.dumps({"boxes": boxes})})


def box(mark):
    x0, y0, x1, y1 = mark["rect"]
    return {"page": mark["page"], "x0": x0, "y0": y0, "x1": x1, "y1": y1}


@pytest.mark.parametrize("text, kind", [
    ("Phone: (402) 555-0148", "phone"), ("call 402-555-0148 now", "phone"), ("402.555.0148", "phone"), ("tel 402 555 0148", "phone"),
    ("+44 20 7946 0958", "phone"), ("01632 960983", "phone"),
    ("jordan.m@example.com", "email"), ("a.b+c@mail.co.uk", "email"),
    ("4417 2290 8813", "account"), ("4111-1111-1111-1111", "account"), ("acct 12345678", "account"), ("GB82 WEST 1234 5698 7654 32", "account"),
    ("SSN 123-45-6789", "account"),
])
def test_patterns_find(text, kind):
    assert pdftools.PATTERNS[kind].search(text)


@pytest.mark.parametrize("text", ["Page 12 of 40", "version 1.2.3", "Invoice 4417", "$1,250.00"])
def test_patterns_ignore_ordinary_text(text):
    assert not any(rx.search(text) for rx in pdftools.PATTERNS.values())


def test_find_marks_and_pages(client, tmp_path):
    r = find(client, agreement(tmp_path / "a.pdf"), {"terms": ["jordan  mitchell"]})
    assert r.status_code == 200
    body = r.json()
    kinds = {(m["kind"], m["text"]) for m in body["marks"]}
    assert kinds == {("phone", "(402) 555-0148"), ("email", "jordan.m@example.com"), ("account", "4417 2290 8813"), ("term", "Jordan Mitchell"), ("date", "2026-11-03")}
    assert all(m["page"] == 1 and 0 <= m["rect"][0] < m["rect"][2] <= 1 and 0 <= m["rect"][1] < m["rect"][3] <= 1 for m in body["marks"])
    p1, p2 = body["pages"]
    assert p1["text"] and not p2["text"]  # page 2 is only a picture: text search can't see it
    assert p1["image"].startswith("data:image/jpeg;base64,") and max(p1["w"], p1["h"]) == pdftools.PAGE_PX
    assert r.headers["cache-control"] == "no-store"


def test_find_without_images(client, tmp_path):
    body = find(client, agreement(tmp_path / "a.pdf"), {"images": False}).json()
    assert "image" not in body["pages"][0] and body["marks"]


@pytest.mark.parametrize("rotate", [0, 90, 270])
def test_redact_removes_text_and_more(client, tmp_path, rotate):
    src = agreement(tmp_path / "a.pdf", rotate)
    marks = find(client, src, {"terms": ["Jordan Mitchell"]}).json()["marks"]
    marks = [m for m in marks if m["kind"] not in ("name", "address", "date")]  # suggestions are confirmed one by one on the page
    r = redact(client, src, [box(m) for m in marks])
    assert r.status_code == 200, r.text
    assert 'filename="a_redacted.pdf"' in r.headers["content-disposition"]
    assert r.headers["x-filemill-note"] == "4 areas removed for good. Check every page before you send it."
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    text = doc[0].get_text()
    for gone in ["Jordan", "555-0148", "example.com", "4417"]:
        assert gone not in text
    for kept in ["Buyer:", "Phone:", "Email:", "Account no.", "north yard"]:
        assert kept in text
    assert doc[0].rotation == rotate
    assert not list(doc[0].annots())  # the comment quoting the phone number is gone
    assert not doc.metadata.get("author")
    # The same boxes really are black on the shown page.
    pix = doc[0].get_pixmap()
    x0, y0, x1, y1 = next(m["rect"] for m in marks if m["kind"] == "phone")
    assert pix.pixel(int((x0 + x1) / 2 * pix.width), int((y0 + y1) / 2 * pix.height)) == (0, 0, 0)


def test_redact_a_drawn_box_over_a_picture(client, tmp_path):
    src = agreement(tmp_path / "a.pdf")
    r = redact(client, src, [{"page": 2, "x0": 0.2, "y0": 0.1, "x1": 0.5, "y1": 0.15}])
    assert r.status_code == 200
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    pix = doc[1].get_pixmap()
    assert pix.pixel(int(0.35 * pix.width), int(0.125 * pix.height)) == (0, 0, 0)
    assert "Jordan" in doc[0].get_text()  # page 1 untouched


def test_redact_needs_a_mark(client, tmp_path):
    src = agreement(tmp_path / "a.pdf")
    for boxes in ([], [{"page": 1, "x0": 0.5, "y0": 0.5, "x1": 0.5, "y1": 0.5}]):
        r = redact(client, src, boxes)
        assert r.status_code == 400
        assert r.json()["detail"] == "Nothing is marked on this PDF, so nothing was removed. Mark what to hide, or leave this PDF out."


def test_redact_bad_page(client, tmp_path):
    r = redact(client, agreement(tmp_path / "a.pdf"), [{"page": 9, "x0": 0, "y0": 0, "x1": 1, "y1": 1}])
    assert r.status_code == 400


def test_redact_fails_closed(client, tmp_path, monkeypatch):
    """If text were somehow still under a box after applying, no file is handed out."""
    src = agreement(tmp_path / "a.pdf")
    monkeypatch.setattr(pymupdf.Page, "apply_redactions", lambda self, **kw: True)
    r = redact(client, src, [{"page": 1, "x0": 0, "y0": 0, "x1": 1, "y1": 0.5}])
    assert r.status_code == 422
    assert r.json()["detail"].startswith("FileMill couldn't confirm the marked text was removed")


def test_find_rejects_pictures_and_long_pdfs(client, tmp_path):
    r = upload(client, "/api/pdf/find", "photo_rotated.jpg")
    assert r.status_code == 415
    doc = pymupdf.open()
    for _ in range(pdftools.MAX_REDACT_PAGES + 1):
        doc.new_page()
    doc.save(tmp_path / "long.pdf")
    r = find(client, tmp_path / "long.pdf")
    assert r.status_code == 413
    assert r.json()["detail"] == f"Redact a PDF handles up to {pdftools.MAX_REDACT_PAGES} pages. Split this PDF first."


def test_find_bad_params(client, tmp_path):
    r = find(client, agreement(tmp_path / "a.pdf"), {"terms": ["x" * 101]})
    assert r.status_code == 400


def test_find_suggests_names_addresses_and_dates(client, tmp_path):
    """FM-143 G: names (after a title or a label, the label itself not marked), postal addresses and dates."""
    import pymupdf
    doc = pymupdf.open()
    page = doc.new_page()
    for i, line in enumerate(["Tenant: Sam Lee", "12 Harbour Road, Bristol BS1 4QA", "Survey on 4 November 2026", "Meeting Room 4, Version 1.2.3"]):
        page.insert_text((72, 100 + 24 * i), line, fontsize=12)
    src = tmp_path / "letter.pdf"
    doc.save(src)
    with src.open("rb") as fh:
        r = client.post("/api/pdf/find", files={"file": ("letter.pdf", fh)}, data={"params": '{"images": false}'})
    assert r.status_code == 200, r.text
    found = sorted((m["kind"], m["text"]) for m in r.json()["marks"] if m["kind"] in ("name", "address", "date"))
    assert found == [("address", "12 Harbour Road"), ("address", "BS1 4QA"), ("date", "4 November 2026"), ("name", "Sam Lee")]
