"""Shrink to a target size (FM-116): pictures by quality then dimensions, PDFs by the Compress PDF levels."""
import io
import json

import pytest
from PIL import Image

from app import imaging
from conftest import upload

fitz = imaging.fitz


def noisy(w: int, h: int, fmt: str = "JPEG") -> bytes:
    """A photo-like picture that doesn't compress well, so sizes are meaningful."""
    img = Image.effect_noise((w, h), 60).convert("RGB")
    img = Image.merge("RGB", (img.getchannel(0), img.rotate(90, expand=False).getchannel(0), img.getchannel(0).point(lambda v: 255 - v)))
    buf = io.BytesIO()
    img.save(buf, fmt, **({"quality": 95} if fmt == "JPEG" else {}))
    return buf.getvalue()


def post(client, name: str, data: bytes, tool: str, params: dict):
    return client.post(f"/api/tools/{tool}", files={"file": (name, data)}, data={"params": json.dumps(params)})


def test_photo_gets_under_the_target_by_quality(client):
    src = noisy(1200, 900)
    r = post(client, "photo.jpg", src, "compress", {"target_kb": 300})
    assert r.status_code == 200, r.text
    assert len(r.content) <= 300_000 < len(src)
    note = r.headers["x-filemill-note"]
    assert note.startswith("Now ") and "quality" in note and "made smaller" not in note
    assert Image.open(io.BytesIO(r.content)).size == (1200, 900)


def test_photo_is_made_smaller_when_quality_alone_isnt_enough(client):
    src = noisy(1600, 1200)
    r = post(client, "photo.jpg", src, "compress", {"target_kb": 60})
    assert r.status_code == 200, r.text
    assert len(r.content) <= 60_000
    out = Image.open(io.BytesIO(r.content))
    assert out.width < 1600 and out.width >= 320 and "made smaller" in r.headers["x-filemill-note"]


def test_png_shrinks_by_dimensions_and_stays_png(client):
    src = noisy(900, 700, "PNG")
    r = post(client, "shot.png", src, "compress", {"target_kb": 400})
    assert r.status_code == 200, r.text
    assert r.content[:4] == b"\x89PNG" and len(r.content) <= 400_000
    assert "quality" not in r.headers["x-filemill-note"]


def test_already_under_gives_the_original(client):
    r = upload(client, "/api/tools/compress", "photo_rotated.jpg", {"params": '{"target_kb": 500}'})
    assert r.status_code == 200 and r.headers["x-filemill-note"] == "Already under 500 KB. You get the original."


def test_unreachable_size_says_so(client):
    r = post(client, "shot.png", noisy(1200, 900, "PNG"), "compress", {"target_kb": 20})  # lossless noise: no quality to lower
    assert r.status_code == 422
    d = r.json()["detail"]
    assert d.startswith("This can't get under 20 KB. The smallest FileMill could make was ") and "too small to use" in d


@pytest.mark.parametrize("kb", [10, 600_000, "big"])
def test_bad_target_is_refused(client, kb):
    r = post(client, "photo.jpg", noisy(100, 100), "compress", {"target_kb": kb})
    assert r.status_code == 400


def scanned_pdf(pages: int = 3) -> bytes:
    doc = fitz.open()
    pic = noisy(1700, 2200)
    for _ in range(pages):
        page = doc.new_page(width=612, height=792)
        page.insert_image(page.rect, stream=pic)
    return doc.tobytes()


def test_pdf_gets_under_the_target_at_the_lightest_level_that_fits(client):
    src = scanned_pdf()
    target_kb = len(src) // 4000  # a quarter of the original
    r = post(client, "scan.pdf", src, "pdfcompress", {"target_kb": target_kb})
    assert r.status_code == 200, r.text
    assert len(r.content) <= target_kb * 1000 and r.content[:4] == b"%PDF"
    assert r.headers["x-filemill-note"].startswith("Now ") and ", at " in r.headers["x-filemill-note"]
    assert fitz.open(stream=r.content, filetype="pdf").page_count == 3


def test_pdf_already_under_and_unreachable(client):
    r = upload(client, "/api/tools/pdfcompress", "two_pages.pdf", {"params": '{"target_kb": 100}'})
    assert r.headers["x-filemill-note"] == "Already under 100 KB. You get the original."
    # Unreachable (FM-143 A2): the smallest copy it could make comes back, with how far it got and a split to offer.
    r = post(client, "scan.pdf", scanned_pdf(), "pdfcompress", {"target_kb": 20})
    assert r.status_code == 200 and r.content[:5] == b"%PDF-" and r.headers["x-filemill-note"].startswith("It can't get under 20 KB.")
    import json
    m = json.loads(r.headers["x-filemill-meta"])["missed"]
    assert m["target_kb"] == 20 and m["after"] == len(r.content) and m["after"] < m["before"]


def test_pdf_split_to_get_smaller(client):
    import io
    import json
    import zipfile
    data = scanned_pdf(5)
    r = post(client, "survey.pdf", data, "pdfcompress", {"target_kb": 20, "split": 2})
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    parts = json.loads(r.headers["x-filemill-meta"])["parts"]
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert names == ["survey_part1.pdf", "survey_part2.pdf"] and [p["pages"] for p in parts] == ["1-3", "4-5"]
    assert "Same pages, same order." in r.headers["x-filemill-note"]


def test_size_labels():
    assert [imaging.size_label(k) for k in (500, 1000, 2000, 2500, 10000)] == ["500 KB", "1 MB", "2 MB", "2.5 MB", "10 MB"]
