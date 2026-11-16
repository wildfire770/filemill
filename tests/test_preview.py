import base64
import io

import pytest
from PIL import Image

from conftest import upload


def thumb_of(body) -> Image.Image:
    head, data = body["thumb"].split(",", 1)
    assert head in ("data:image/jpeg;base64", "data:image/png;base64")
    return Image.open(io.BytesIO(base64.b64decode(data)))


def test_heic_preview(client):
    r = upload(client, "/api/preview", "photo.heic")
    assert r.status_code == 200
    body = r.json()
    assert (body["w"], body["h"], body["alpha"], body["kind"]) == (400, 300, False, "photo")
    assert body["thumb"].startswith("data:image/jpeg;base64,")
    assert thumb_of(body).size == (400, 300)


def test_preview_is_upright(client):
    body = upload(client, "/api/preview", "photo_rotated.jpg").json()
    assert (body["w"], body["h"]) == (200, 300)
    assert thumb_of(body).size == (200, 300)


def test_transparent_preview_keeps_alpha(client):
    body = upload(client, "/api/preview", "logo_padded.png").json()
    assert (body["alpha"], body["kind"]) == (True, "graphic")
    assert thumb_of(body).mode == "RGBA"


def test_flat_graphic_is_not_a_photo(client):
    assert upload(client, "/api/preview", "scan.tiff").json()["kind"] == "graphic"


def test_large_picture_thumb_is_capped(client, tmp_path):
    big = tmp_path / "big.png"
    Image.new("RGB", (3000, 1500), (10, 120, 200)).save(big)
    with big.open("rb") as fh:
        body = client.post("/api/preview", files={"file": ("big.png", fh)}).json()
    assert (body["w"], body["h"]) == (3000, 1500)
    assert thumb_of(body).size == (800, 400)


def test_pdf_preview_reports_output_size_and_pages(client):
    body = upload(client, "/api/preview", "two_pages.pdf").json()
    assert (body["w"], body["h"]) == (round(298 * 200 / 72), round(420 * 200 / 72))
    assert body["pages"] == 2
    assert max(thumb_of(body).size) == 800


def test_preview_leaves_nothing_on_disk(client, settings):
    upload(client, "/api/preview", "photo.heic")
    assert list(settings.tmp.iterdir()) == []


@pytest.mark.parametrize("name, status", [("fake.png", 415), ("empty.txt", 415), ("huge_dims.png", 413)])
def test_preview_errors(client, settings, name, status):
    r = upload(client, "/api/preview", name)
    assert r.status_code == status
    assert "detail" in r.json()
    assert list(settings.tmp.iterdir()) == []


def test_a_locked_pdf_is_accepted_without_a_picture(client):
    """FM-143 B: a locked PDF isn't refused when it's added; its password is asked for when a job runs."""
    r = upload(client, "/api/preview", "locked.pdf")
    assert r.status_code == 200 and r.json()["protected"] is True and r.json()["thumb"] == ""
