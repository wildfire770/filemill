import io
import zipfile

import pymupdf
import pytest
from PIL import Image

from conftest import upload

INPUTS = ["photo.heic", "photo_rotated.jpg", "logo_transparent.png", "logo_padded.png", "anim.gif", "scan.tiff", "icon.ico"]
OUTPUTS = {"png": "PNG", "jpg": "JPEG", "webp": "WEBP", "tiff": "TIFF", "gif": "GIF", "bmp": "BMP", "ico": "ICO"}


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


# "More options" on step 2 (FM-065)

def test_quality_option_changes_jpg_size(client):
    low = upload(client, "/api/convert", "photo.heic", {"to": "jpg", "quality": "40"})
    high = upload(client, "/api/convert", "photo.heic", {"to": "jpg", "quality": "100"})
    assert low.status_code == high.status_code == 200
    assert len(low.content) < len(high.content)


def test_dpi_option_sets_pdf_page_resolution(client):
    r72 = upload(client, "/api/convert", "two_pages.pdf", {"to": "png", "dpi": "72"})
    r300 = upload(client, "/api/convert", "two_pages.pdf", {"to": "png", "dpi": "300"})
    w72 = Image.open(io.BytesIO(zipfile.ZipFile(io.BytesIO(r72.content)).read("two_pages_page1.png"))).width
    w300 = Image.open(io.BytesIO(zipfile.ZipFile(io.BytesIO(r300.content)).read("two_pages_page1.png"))).width
    assert w300 == pytest.approx(w72 * 300 / 72, abs=2)


def test_ico_output_with_chosen_sizes(client):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "ico", "ico_sizes": "16,32,128"})
    assert r.status_code == 200, r.text
    assert 'filename="logo_padded.ico"' in r.headers["content-disposition"]
    ico = Image.open(io.BytesIO(r.content))
    assert ico.format == "ICO" and sorted(ico.info["sizes"]) == [(16, 16), (32, 32), (128, 128)]


def test_ico_default_sizes_skip_sizes_bigger_than_the_picture(client):
    # 200x300 upright photo → squared to 300; all default sizes fit.
    r = upload(client, "/api/convert", "photo_rotated.jpg", {"to": "ico"})
    assert sorted(Image.open(io.BytesIO(r.content)).info["sizes"]) == [(16, 16), (32, 32), (48, 48), (256, 256)]
    # A 64 px icon asked for 256: note says why it's missing.
    r = upload(client, "/api/convert", "icon.ico", {"to": "ico", "ico_sizes": "16,256"})
    assert "icon sizes above that were left out" in r.headers["x-filemill-note"]


@pytest.mark.parametrize("field, value", [("quality", "20"), ("quality", "abc"), ("dpi", "150"), ("ico_sizes", "16,17"), ("ico_sizes", ",")])
def test_bad_options_are_rejected(client, field, value):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "png", field: value})
    assert r.status_code == 400
    assert r.json()["detail"] == "The convert settings weren't valid. Reload the page and try again."


def test_tools_still_turn_ico_into_png(client):
    r = upload(client, "/api/tools/clean", "icon.ico", {"params": "{}"})
    assert 'filename="icon_clean.png"' in r.headers["content-disposition"]


def test_pdf_to_ico_is_square(client):
    r = upload(client, "/api/convert", "two_pages.pdf", {"to": "ico", "ico_sizes": "32,64"})
    z = zipfile.ZipFile(io.BytesIO(r.content))
    ico = Image.open(io.BytesIO(z.read(z.namelist()[0])))
    assert sorted(ico.info["sizes"]) == [(32, 32), (64, 64)]


# ---- Keep or remove photo details (FM-143 D, mock "FileMill Convert v2") ----------------------------------------------

def test_convert_keeps_photo_details_unless_asked_to_strip(client):
    from PIL import Image
    import io
    kept = upload(client, "/api/convert", "photo_gps.jpg", {"to": "png"})
    assert kept.status_code == 200
    ex = Image.open(io.BytesIO(kept.content)).getexif()
    assert ex.get(0x0110) == "TestCam 1" and dict(ex.get_ifd(0x8825))
    gone = upload(client, "/api/convert", "photo_gps.jpg", {"to": "png", "strip": "1"})
    assert gone.status_code == 200
    ex = Image.open(io.BytesIO(gone.content)).getexif()
    assert ex.get(0x0110) is None and not dict(ex.get_ifd(0x8825))
    webp = upload(client, "/api/convert", "photo_gps.jpg", {"to": "webp", "strip": "1"})
    assert not dict(Image.open(io.BytesIO(webp.content)).getexif())


# ---- A locked PDF, tried again with its password (FM-143 B, mock "FileMill App Moments v2") ----------------------------

def test_locked_pdf_says_so_then_opens_with_its_password(client):
    r = upload(client, "/api/convert", "locked.pdf", {"to": "png"})
    assert r.status_code == 422 and r.headers["x-filemill-locked"] == "1" and "Type its password" in r.json()["detail"]
    r = upload(client, "/api/convert", "locked.pdf", {"to": "png", "pdf_password": "nope"})
    assert r.status_code == 422 and r.headers["x-filemill-locked"] == "wrong" and "didn't open it" in r.json()["detail"]
    r = upload(client, "/api/convert", "locked.pdf", {"to": "png", "pdf_password": "harbour7"})
    assert r.status_code == 200 and r.content[:8] == b"\x89PNG\r\n\x1a\n"
    r = upload(client, "/api/tools/pdfcompress", "locked.pdf", {"params": "{}", "pdf_password": "harbour7"})
    assert r.status_code == 200 and r.content[:5] == b"%PDF-"
    # A PDF without a password ignores one sent with it.
    assert upload(client, "/api/convert", "two_pages.pdf", {"to": "png", "pdf_password": "x"}).status_code == 200
