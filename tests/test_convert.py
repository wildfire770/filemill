import io
import zipfile

import pymupdf
import pytest
from PIL import Image

from conftest import upload

INPUTS = ["photo.heic", "photo_rotated.jpg", "logo_transparent.png", "logo_padded.png", "anim.gif", "scan.tiff", "icon.ico"]
OUTPUTS = {"png": "PNG", "jpg": "JPEG", "webp": "WEBP", "tiff": "TIFF", "gif": "GIF", "bmp": "BMP"}


@pytest.mark.parametrize("name", INPUTS)
@pytest.mark.parametrize("to", [*OUTPUTS, "pdf"])
def test_every_input_to_every_output(client, name, to):
    r = upload(client, "/api/convert", name, {"to": to})
    assert r.status_code == 200, r.text
    base = name.rsplit(".", 1)[0]
    assert f'filename="{base}.{to}"' in r.headers["content-disposition"]
    if to == "pdf":
        assert r.headers["content-type"] == "application/pdf"
        assert pymupdf.open(stream=r.content, filetype="pdf").page_count >= 1
    else:
        assert Image.open(io.BytesIO(r.content)).format == OUTPUTS[to]


def test_format_alias_and_jpeg_spelling(client):
    assert upload(client, "/api/convert", "logo_padded.png", {"format": "webp"}).status_code == 200
    assert upload(client, "/api/convert", "logo_padded.png", {"to": "jpeg"}).status_code == 200


def test_orientation_applied(client):
    r = upload(client, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    img = Image.open(io.BytesIO(r.content))
    assert img.size == (200, 300)
    # Rotated 90 CW: the red left half ends up on top.
    assert img.getpixel((100, 20))[0] > 150 and img.getpixel((100, 280))[2] > 150


def test_jpg_flattens_alpha_with_note(client):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "jpg"})
    img = Image.open(io.BytesIO(r.content))
    assert img.mode == "RGB"
    assert img.getpixel((5, 5)) >= (250, 250, 250)
    assert r.headers["x-filemill-note"] == "Transparency replaced with white for JPG."


def test_png_keeps_alpha_no_note(client):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "webp"})
    assert Image.open(io.BytesIO(r.content)).mode == "RGBA"
    assert "x-filemill-note" not in r.headers


def test_animated_to_still_keeps_first_frame(client):
    r = upload(client, "/api/convert", "anim.gif", {"to": "png"})
    assert "first frame" in r.headers["x-filemill-note"]


def test_animated_gif_to_webp_stays_animated(client):
    r = upload(client, "/api/convert", "anim.gif", {"to": "webp"})
    assert getattr(Image.open(io.BytesIO(r.content)), "n_frames", 1) == 3


def test_multipage_tiff_to_pdf_keeps_pages(client):
    r = upload(client, "/api/convert", "scan.tiff", {"to": "pdf"})
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc.page_count == 2
    # 300 px at 150 DPI = 2 inches = 144 pt
    assert round(doc[0].rect.width) == 144


def test_pdf_with_two_pages_returns_zip(client):
    r = upload(client, "/api/convert", "two_pages.pdf", {"to": "png"})
    assert r.headers["content-type"] == "application/zip"
    assert 'filename="two_pages.zip"' in r.headers["content-disposition"]
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert names == ["two_pages_page1.png", "two_pages_page2.png"]
    assert "2 pages" in r.headers["x-filemill-note"]


def test_pdf_page_rendered_at_200_dpi(client):
    r = upload(client, "/api/convert", "two_pages.pdf", {"to": "jpg"})
    page = Image.open(zipfile.ZipFile(io.BytesIO(r.content)).open("two_pages_page1.jpg"))
    assert page.size == (round(298 * 200 / 72), round(420 * 200 / 72))


def test_unicode_filename(client):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "png"}, as_name="Ångström logo.png")
    assert "filename*=UTF-8''%C3%85ngstr%C3%B6m%20logo.png" in r.headers["content-disposition"]


def test_upload_is_not_modified(client, settings):
    upload(client, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    (job,) = list(settings.tmp.iterdir())
    from conftest import fixture

    assert (job / "input").read_bytes() == fixture("photo_rotated.jpg").read_bytes()
