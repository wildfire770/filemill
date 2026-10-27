import io
import json
import zipfile

import pymupdf
import pytest
from PIL import Image

from app.pdftools import parse_ranges
from app.errors import FileMillError
from conftest import upload


def five_pages(path):
    """Pages say "Page 1"…"Page 5", page 1 links to page 4, and there are two bookmarks."""
    doc = pymupdf.open()
    for i in range(1, 6):
        page = doc.new_page(width=300, height=400)
        page.insert_text((40, 60), f"Page {i}", fontsize=24)
    doc[0].insert_link({"kind": pymupdf.LINK_GOTO, "from": pymupdf.Rect(40, 40, 140, 70), "page": 3})
    doc.set_toc([[1, "Intro", 1], [1, "Results", 4]])
    doc.save(path)
    return path


def photo_pdf(path):
    """One A4 page holding a 2400×1800 noisy photo (≈ 290 DPI), the kind of scan people email."""
    img = Image.effect_noise((2400, 1800), 60).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=95)
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_image(pymupdf.Rect(0, 0, 595, 446), stream=buf.getvalue())
    doc.save(path)
    return path


def post(client, tool, path, params, name=None):
    with open(path, "rb") as fh:
        return client.post(f"/api/tools/{tool}", files={"file": (name or path.name, fh)}, data={"params": json.dumps(params)})


def texts(content):
    doc = pymupdf.open(stream=content, filetype="pdf")
    return [p.get_text().strip() for p in doc]


@pytest.mark.parametrize("text, want", [
    ("1-3, 5, 8-", [(1, 3), (5, 5), (8, 10)]),
    ("-2;4 6", [(1, 2), (4, 4), (6, 6)]),
    ("2 – 4", [(2, 4)]),
    ("7", [(7, 7)]),
])
def test_parse_ranges(text, want):
    assert parse_ranges(text, 10) == want


@pytest.mark.parametrize("text, detail", [
    ("", "Type the pages like this: 1-3, 5, 8-"),
    ("a-b", "Type the pages like this: 1-3, 5, 8-"),
    ("-", "Type the pages like this: 1-3, 5, 8-"),
    ("4-12", 'Pages "4-12" aren\'t in this PDF. It has 10 pages.'),
    ("0", 'Pages "0" aren\'t in this PDF. It has 10 pages.'),
    ("5-3", 'Pages "5-3" aren\'t in this PDF. It has 10 pages.'),
])
def test_parse_ranges_errors(text, detail):
    with pytest.raises(FileMillError) as e:
        parse_ranges(text, 10)
    assert e.value.detail == detail


def test_split_every_page_gives_a_zip(client, tmp_path):
    r = post(client, "split", five_pages(tmp_path / "report.pdf"), {"mode": "each"})
    assert r.status_code == 200, r.text
    assert 'filename="report_split.zip"' in r.headers["content-disposition"]
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert z.namelist() == [f"report_page{i}.pdf" for i in range(1, 6)]
    assert texts(z.read("report_page3.pdf")) == ["Page 3"]


def test_split_extract_gives_one_pdf(client, tmp_path):
    r = post(client, "split", five_pages(tmp_path / "report.pdf"), {"mode": "extract", "ranges": "4-, 1"})
    assert r.status_code == 200, r.text
    assert 'filename="report_pages_4-5_1.pdf"' in r.headers["content-disposition"]
    assert texts(r.content) == ["Page 4", "Page 5", "Page 1"]


def test_split_ranges_gives_one_pdf_per_group(client, tmp_path):
    r = post(client, "split", five_pages(tmp_path / "report.pdf"), {"mode": "ranges", "ranges": "1-2, 3-5"})
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert z.namelist() == ["report_pages_1-2.pdf", "report_pages_3-5.pdf"]
    assert texts(z.read("report_pages_3-5.pdf")) == ["Page 3", "Page 4", "Page 5"]
    assert "2 PDFs" in r.headers["x-filemill-note"]


def test_split_bad_pages_says_why(client, tmp_path):
    r = post(client, "split", five_pages(tmp_path / "report.pdf"), {"mode": "extract", "ranges": "2-9"})
    assert r.status_code == 400
    assert r.json()["detail"] == 'Pages "2-9" aren\'t in this PDF. It has 5 pages.'


def test_split_one_page_returns_original(client, tmp_path):
    doc = pymupdf.open()
    doc.new_page()
    doc.save(tmp_path / "one.pdf")
    r = post(client, "split", tmp_path / "one.pdf", {"mode": "each"})
    assert r.headers["x-filemill-note"] == "This PDF has only one page. You get the original."


def test_pdf_tools_refuse_pictures(client):
    r = upload(client, "/api/tools/split", "logo_padded.png", {"params": "{}"})
    assert r.status_code == 415
    assert r.json()["detail"] == "This tool works on PDFs. Pictures have their own tools."


def test_pdf_tool_params_are_strict(client, tmp_path):
    r = post(client, "split", five_pages(tmp_path / "r.pdf"), {"mode": "each", "extra": 1})
    assert r.status_code == 400
    assert r.json()["detail"] == "The split settings weren't valid. Reload the page and try again."


@pytest.mark.parametrize("level", ["small", "balanced", "light"])
def test_compress_shrinks_photo_pdfs(client, tmp_path, level):
    src = photo_pdf(tmp_path / "scan.pdf")
    r = post(client, "pdfcompress", src, {"level": level})
    assert r.status_code == 200, r.text
    assert 'filename="scan_compressed.pdf"' in r.headers["content-disposition"]
    assert len(r.content) < src.stat().st_size * 0.7
    assert pymupdf.open(stream=r.content, filetype="pdf").page_count == 1


def test_compress_levels_are_ordered(client, tmp_path):
    src = photo_pdf(tmp_path / "scan.pdf")
    sizes = [len(post(client, "pdfcompress", src, {"level": lv}).content) for lv in ("small", "balanced", "light")]
    assert sizes == sorted(sizes)


def test_compress_text_pdf_returns_original(client, tmp_path):
    # A text-only PDF that's already saved compactly has nothing left to shrink.
    tight = tmp_path / "tight.pdf"
    pymupdf.open(five_pages(tmp_path / "report.pdf")).save(tight, garbage=4, deflate=True, use_objstms=1, clean=True)
    r = post(client, "pdfcompress", tight, {"level": "small"})
    assert r.status_code == 200
    assert r.headers["x-filemill-note"] == "Already as small as it gets. You get the original."


def test_organize_reorders_rotates_and_deletes(client, tmp_path):
    pages = [{"n": 4, "rot": 90}, {"n": 1}, {"n": 2, "rot": -90}, {"n": 5}]
    r = post(client, "pages", five_pages(tmp_path / "report.pdf"), {"pages": pages})
    assert r.status_code == 200, r.text
    assert 'filename="report_organized.pdf"' in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert [p.get_text().strip() for p in doc] == ["Page 4", "Page 1", "Page 2", "Page 5"]
    assert [p.rotation for p in doc] == [90, 0, 270, 0]
    # Bookmarks and links follow their pages: "Results" was page 4, now page 1; page 1's link to page 4 still works.
    assert doc.get_toc() == [[1, "Intro", 2], [1, "Results", 1]]
    assert [link["page"] for link in doc[1].get_links()] == [0]


def test_organize_without_changes_returns_original(client, tmp_path):
    pages = [{"n": i} for i in range(1, 6)]
    r = post(client, "pages", five_pages(tmp_path / "report.pdf"), {"pages": pages})
    assert r.headers["x-filemill-note"] == "No changes made. You get the original."


@pytest.mark.parametrize("params", [{"pages": []}, {"pages": [{"n": 9}]}, {"pages": [{"n": 1, "rot": 45}]}])
def test_organize_rejects_bad_pages(client, tmp_path, params):
    r = post(client, "pages", five_pages(tmp_path / "report.pdf"), params)
    assert r.status_code == 400
    assert r.json()["detail"] == "The pages settings weren't valid. Reload the page and try again."


def test_thumbs(client, tmp_path):
    with open(five_pages(tmp_path / "report.pdf"), "rb") as fh:
        r = client.post("/api/pdf/thumbs", files={"file": ("report.pdf", fh)})
    assert r.status_code == 200
    pages = r.json()["pages"]
    assert len(pages) == 5
    assert pages[0]["thumb"].startswith("data:image/jpeg;base64,")
    assert (pages[0]["w"], pages[0]["h"]) == (150, 200)
    assert not any((tmp_path / "work").iterdir())  # nothing kept after answering


def test_thumbs_limit(client, tmp_path, monkeypatch):
    monkeypatch.setattr("app.pdftools.MAX_ORGANIZE_PAGES", 3)
    with open(five_pages(tmp_path / "report.pdf"), "rb") as fh:
        r = client.post("/api/pdf/thumbs", files={"file": ("report.pdf", fh)})
    assert r.status_code == 413
    assert r.json()["detail"] == "The page organizer handles up to 3 pages. Split this PDF first."


# Protect a PDF (FM-057, mock 6c)

def dark_pixels(pix, box):
    """Count dark pixels inside box (x0, y0, x1, y1) of a rendered page."""
    x0, y0, x1, y1 = box
    n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b = pix.pixel(x, y)[:3]
            n += r + g + b < 450
    return n


def test_protect_watermark_and_numbers(client, tmp_path):
    r = post(client, "protect", five_pages(tmp_path / "report.pdf"), {"watermark": " DRAFT ", "numbers": "center"})
    assert r.status_code == 200, r.text
    assert 'filename="report_protected.pdf"' in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert not doc.needs_pass
    for i, page in enumerate(doc, 1):
        text = page.get_text()
        assert "DRAFT" in text and f"{i} / 5" in text and f"Page {i}" in text
    # Centred footer near the bottom edge.
    box = doc[0].search_for("1 / 5")[0]
    assert abs((box.x0 + box.x1) / 2 - 150) < 2 and box.y1 > 380
    # Watermark rises left to right: its left end sits lower on the page than its right end.
    words = [w for w in doc[0].get_text("words") if w[4] == "DRAFT"]
    assert words
    pix = doc[0].get_pixmap()
    reds = [(x, y) for y in range(pix.height) for x in range(pix.width) if (lambda c: c[0] > 200 and c[1] < 225 and c[0] - c[1] > 15)(pix.pixel(x, y))]
    left = [y for x, y in reds if x < pix.width / 2]
    right = [y for x, y in reds if x >= pix.width / 2]
    assert sum(left) / len(left) > sum(right) / len(right)


@pytest.mark.parametrize("pos, check", [("left", lambda b: abs(b.x0 - 24) < 1), ("right", lambda b: abs(b.x1 - 276) < 1)])
def test_protect_number_positions(client, tmp_path, pos, check):
    r = post(client, "protect", five_pages(tmp_path / "report.pdf"), {"numbers": pos})
    assert check(pymupdf.open(stream=r.content, filetype="pdf")[0].search_for("1 / 5")[0])


def test_protect_numbers_upright_on_rotated_pages(client, tmp_path):
    src = tmp_path / "turned.pdf"
    doc = pymupdf.open(five_pages(tmp_path / "report.pdf"))
    doc[0].set_rotation(90)
    doc.save(src)
    r = post(client, "protect", src, {"numbers": "center"})
    page = pymupdf.open(stream=r.content, filetype="pdf")[0]
    pix = page.get_pixmap(dpi=144)  # rendered as shown: landscape
    assert (pix.width, pix.height) == (800, 600)
    # The number sits bottom-centre as the page is shown, not along a side or the top.
    assert dark_pixels(pix, (320, 528, 480, 600)) > 20
    assert dark_pixels(pix, (0, 0, 800, 60)) == dark_pixels(pix, (0, 0, 64, 600)) == dark_pixels(pix, (736, 0, 800, 600)) == 0


def test_protect_password(client, tmp_path):
    r = post(client, "protect", five_pages(tmp_path / "report.pdf"), {"password": "correct horse"})
    assert r.status_code == 200
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc.needs_pass and not doc.authenticate("wrong password")
    assert doc.authenticate("correct horse") and doc.page_count == 5
    assert "doesn't store it" in r.headers["x-filemill-note"]


@pytest.mark.parametrize("params", [{}, {"watermark": "   "}, {"password": "short"}, {"watermark": "x" * 25}, {"numbers": "top"}])
def test_protect_rejects_bad_settings(client, tmp_path, params):
    r = post(client, "protect", five_pages(tmp_path / "report.pdf"), params)
    assert r.status_code == 400
    assert r.json()["detail"] == "The protect settings weren't valid. Reload the page and try again."


def test_compress_shrinks_pdfs_with_lossless_pictures(client, tmp_path):
    # Scanners and img2pdf (FileMill's own picture → PDF) often store pictures losslessly.
    import img2pdf

    buf = io.BytesIO()
    Image.effect_noise((2400, 1800), 40).convert("RGB").save(buf, "PNG")
    src = tmp_path / "png_scan.pdf"
    src.write_bytes(img2pdf.convert(buf.getvalue(), layout_fun=img2pdf.get_fixed_dpi_layout_fun((300, 300))))
    r = post(client, "pdfcompress", src, {"level": "balanced"})
    assert "x-filemill-note" not in r.headers
    assert len(r.content) < src.stat().st_size * 0.2
