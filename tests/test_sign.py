"""Sign a PDF (FM-117): pictures and text placed where they were put on the page, the right way up on turned pages."""
import base64
import io
import json

import pymupdf
import pytest
from PIL import Image

from conftest import upload


def signature_png(w: int = 200, h: int = 50) -> str:
    """Red on the left, blue on the right, so a sideways or mirrored result is easy to spot."""
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    img.paste((220, 0, 0, 255), (0, 0, w // 2, h))
    img.paste((0, 0, 220, 255), (w // 2, 0, w, h))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def blank_pdf(path, pages: int = 2, rotate: int = 0):
    doc = pymupdf.open()
    for _ in range(pages):
        doc.new_page(width=600, height=800).set_rotation(rotate)
    doc.save(path)
    return path


def post(client, path, params):
    with open(path, "rb") as fh:
        return client.post("/api/tools/sign", files={"file": ("agreement.pdf", fh)}, data={"params": json.dumps(params)})


def colour_at(pix, x, y):
    return tuple(pix.pixel(int(x), int(y))[:3])


def test_signature_date_and_text_go_where_they_were_placed(client, tmp_path):
    params = {"images": [signature_png()], "items": [
        {"page": 2, "x0": 0.1, "y0": 0.7, "x1": 0.6, "y1": 0.75, "image": 0},
        {"page": 2, "x0": 0.6, "y0": 0.75, "x1": 0.9, "y1": 0.8, "text": "28 Oct 2026"},
        {"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.6, "y1": 0.15, "text": "Approved"},
    ]}
    r = post(client, blank_pdf(tmp_path / "a.pdf"), params)
    assert r.status_code == 200, r.text
    assert "agreement_signed.pdf" in r.headers["content-disposition"]
    assert r.headers["x-filemill-note"] == "Signed: 3 items on 2 pages. This adds a picture of your signature. It isn't a certified digital signature."
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc[0].get_text().strip() == "Approved" and "28 Oct 2026" in doc[1].get_text()
    hit = doc[1].search_for("28 Oct 2026")[0]
    assert 0.6 * 600 <= hit.x0 < 0.65 * 600 and 0.75 * 800 <= hit.y0 and hit.y1 <= 0.8 * 800
    # The picture keeps its shape (4:1) against the box's left edge: 160 x 40 pt inside a 300 x 40 box.
    pix = doc[1].get_pixmap(dpi=72)
    assert colour_at(pix, 60 + 20, 560 + 20) == (220, 0, 0)
    assert colour_at(pix, 60 + 140, 560 + 20) == (0, 0, 220)
    assert colour_at(pix, 60 + 200, 560 + 20) == (255, 255, 255)


@pytest.mark.parametrize("rotate", [90, 180, 270])
def test_signature_is_the_right_way_up_on_turned_pages(client, tmp_path, rotate):
    params = {"images": [signature_png()], "items": [{"page": 1, "x0": 0.1, "y0": 0.4, "x1": 0.5, "y1": 0.5, "image": 0}]}
    r = post(client, blank_pdf(tmp_path / "t.pdf", 1, rotate), params)
    assert r.status_code == 200, r.text
    page = pymupdf.open(stream=r.content, filetype="pdf")[0]
    pix = page.get_pixmap(dpi=72)  # as shown
    w, h = pix.width, pix.height
    box = (0.1 * w, 0.4 * h, 0.5 * w, 0.5 * h)
    bw = min(box[2] - box[0], (box[3] - box[1]) * 4)
    mid_y = (box[1] + box[3]) / 2
    assert colour_at(pix, box[0] + bw * 0.1, mid_y) == (220, 0, 0)
    assert colour_at(pix, box[0] + bw * 0.9, mid_y) == (0, 0, 220)


def test_page_pictures_for_placing(client, tmp_path):
    with open(blank_pdf(tmp_path / "p.pdf", 3, 90), "rb") as fh:
        r = client.post("/api/pdf/sign-pages", files={"file": ("p.pdf", fh)})
    assert r.status_code == 200
    pages = r.json()["pages"]
    assert len(pages) == 3 and (pages[0]["w"], pages[0]["h"]) == (900, 675) and pages[0]["image"].startswith("data:image/jpeg;base64,")


def test_pictures_only(client):
    r = upload(client, "/api/pdf/sign-pages", "photo_rotated.jpg")
    assert r.status_code == 415


@pytest.mark.parametrize("params", [
    {"items": []},
    {"images": [], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2, "image": 0}]},  # no such picture
    {"images": [], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2}]},  # neither picture nor text
    {"images": [], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.1, "y1": 0.2, "text": "x"}]},  # no width
    {"images": [], "items": [{"page": 9, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2, "text": "x"}]},  # no page 9
    {"images": ["data:image/png;base64,bm90IGEgcGljdHVyZQ=="], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2, "image": 0}]},
    {"images": ["A" * 240_001], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2, "image": 0}]},
])
def test_bad_settings_are_refused(client, tmp_path, params):
    r = post(client, blank_pdf(tmp_path / "b.pdf"), params)
    assert (r.status_code, r.json()["detail"]) == (400, "The sign settings weren't valid. Reload the page and try again.")


def test_a_jpeg_is_not_accepted_as_a_signature(client, tmp_path):
    buf = io.BytesIO()
    Image.new("RGB", (40, 10), "red").save(buf, "JPEG")
    params = {"images": [base64.b64encode(buf.getvalue()).decode()], "items": [{"page": 1, "x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.2, "image": 0}]}
    assert post(client, blank_pdf(tmp_path / "j.pdf"), params).status_code == 400
