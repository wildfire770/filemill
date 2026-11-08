"""Text recognition (FM-059 Searchable PDF, FM-112 Copy text). The real-OCR tests need Tesseract and OCRmyPDF, which
the Docker image has; where they're missing (e.g. a Windows dev machine) those are skipped and the "not set up" path
is tested instead."""
import io
import json

import pymupdf
import pytest

from app import ocr
from conftest import upload

needs_ocr = pytest.mark.skipif(not ocr.available(), reason="Tesseract / OCRmyPDF not installed here")
LINE = "Invoice 4471 from Brightline Supplies"


def scan_pdf(tmp_path, pages=2, typed_first=False):
    """A PDF whose pages are pictures of text (like a scanner makes), optionally with one typed page first."""
    src = pymupdf.open()
    page = src.new_page(width=595, height=842)
    page.insert_text((60, 120), LINE, fontsize=22)
    pix = page.get_pixmap(dpi=200)
    out = pymupdf.open()
    if typed_first:
        out.new_page(width=595, height=842).insert_text((60, 120), "Typed cover page", fontsize=22)
    for _ in range(pages):
        out.new_page(width=595, height=842).insert_image(pymupdf.Rect(0, 0, 595, 842), stream=pix.tobytes("png"))
    path = tmp_path / "scan.pdf"
    out.save(path)
    return path, pix.tobytes("png")


def post(client, name, data, tool, params=None):
    return client.post(f"/api/tools/{tool}", files={"file": (name, data)}, data={"params": json.dumps(params or {})})


@pytest.mark.skipif(ocr.available(), reason="only where the OCR programs are missing")
@pytest.mark.parametrize("tool", ["ocr", "text"])
def test_not_set_up(client, tool):
    r = upload(client, f"/api/tools/{tool}", "two_pages.pdf", {"params": "{}"})
    assert (r.status_code, r.json()["detail"]) == (501, "Text recognition isn't set up on this server yet (it needs Tesseract and OCRmyPDF). Ask IT.")
    assert client.get("/api/health").json()["engines"]["ocr"] is False


@pytest.mark.parametrize("params", [{"lang": "eng; rm -rf /"}, {"lang": ""}, {"layout": "columns"}, {"extra": 1}])
def test_bad_settings(client, params):
    r = upload(client, "/api/tools/text", "two_pages.pdf", {"params": json.dumps(params)})
    assert r.status_code == 400


@needs_ocr
def test_searchable_pdf_from_a_scan(client, tmp_path):
    path, _ = scan_pdf(tmp_path)
    r = post(client, "scan.pdf", path.read_bytes(), "ocr")
    assert r.status_code == 200, r.text
    assert "scan_searchable.pdf" in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc.page_count == 2 and "Brightline" in doc[0].get_text() and "4471" in doc[1].get_text()


@needs_ocr
def test_searchable_pdf_only_reads_the_scanned_pages(client, tmp_path):
    path, _ = scan_pdf(tmp_path, pages=1, typed_first=True)
    r = post(client, "scan.pdf", path.read_bytes(), "ocr")
    assert r.headers["x-filemill-note"] == "1 of 2 pages were scans; those now have text you can search and copy."
    r = upload(client, "/api/tools/ocr", "two_pages.pdf", {"params": "{}"})
    assert r.headers["x-filemill-note"] == "Every page already has text you can search and copy. You get the original."


@needs_ocr
def test_searchable_pdf_from_a_photo(client, tmp_path):
    _, png = scan_pdf(tmp_path, pages=1)
    r = post(client, "letter.png", png, "ocr")
    assert r.status_code == 200, r.text
    assert "Brightline" in pymupdf.open(stream=r.content, filetype="pdf")[0].get_text()


@needs_ocr
def test_copy_text_from_a_picture_and_a_pdf(client, tmp_path):
    path, png = scan_pdf(tmp_path, pages=1, typed_first=True)
    r = post(client, "letter.png", png, "text")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    assert "Brightline Supplies" in r.text and "letter.txt" in r.headers["content-disposition"]
    assert "check names and numbers" in r.headers["x-filemill-note"]
    r = post(client, "scan.pdf", path.read_bytes(), "text")
    assert r.text.startswith("--- Page 1 ---\nTyped cover page") and "--- Page 2 ---" in r.text and "4471" in r.text


@needs_ocr
def test_a_blank_picture_says_no_text(client):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (400, 300), "white").save(buf, "PNG")
    r = post(client, "blank.png", buf.getvalue(), "text")
    assert (r.status_code, r.json()["detail"]) == (422, "No text was found. If there is text, try a clearer, straighter picture.")



def test_copy_text_lays_out_lines_and_marks_unsure_words(monkeypatch, tmp_path):
    """FM-143 A1: Tesseract's TSV becomes lines and paragraphs; words under 70% confidence are listed (letters and
    digits only)."""
    from types import SimpleNamespace
    from app import ocr
    head = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext"
    rows = [(1, 1, 1, 1, "Damp", 96), (1, 1, 1, 2, "survey", 91), (1, 1, 2, 1, "on", 95), (1, 1, 2, 2, "4", 52),
            (1, 1, 2, 3, "November", 88), (2, 1, 1, 1, "Northfield", 64), (2, 1, 1, 2, "--", 20)]
    tsv = "\n".join([head] + [f"5\t1\t{b}\t{p}\t{l}\t{w}\t0\t0\t0\t0\t{c}\t{t}" for b, p, l, w, t, c in rows])
    monkeypatch.setattr(ocr, "_run", lambda cmd, timeout=None: SimpleNamespace(returncode=0, stdout=tsv, stderr=""))
    unsure = []
    text = ocr._ocr_image(tmp_path / "x.png", "eng", "auto", unsure)
    assert text == "Damp survey\non 4 November\n\nNorthfield --"
    assert unsure == ["4", "Northfield"]
