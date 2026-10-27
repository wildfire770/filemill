import io
import json

import pytest
from PIL import Image

from app.tools import CropParams, crop_rect
from conftest import fixture, upload

# Outputs of cropRect() in web/filemill-tools.js, computed with Node. If either side changes, this breaks.
JS_CROP = [
    [4032, 3024, {"ratio": "orig", "scale": 0.9, "cx": 0.5, "cy": 0.5, "rot": 0}, {"Wr": 4032, "Hr": 3024, "x": 201.60000000000014, "y": 151.20000000000005, "w": 3628.7999999999997, "h": 2721.6, "rot": 0, "side": False}],
    [4032, 3024, {"ratio": "sq", "scale": 1, "cx": 0.1, "cy": 0.9, "rot": 90}, {"Wr": 3024, "Hr": 4032, "x": 0, "y": 1008, "w": 3024, "h": 3024, "rot": 90, "side": True}],
    [1200, 800, {"ratio": "169", "scale": 0.6, "cx": 0.8, "cy": 0.3, "rot": -90}, {"Wr": 800, "Hr": 1200, "x": 320, "y": 225, "w": 480, "h": 270, "rot": 270, "side": True}],
    [640, 480, {"ratio": "43", "scale": 0.3, "cx": 0, "cy": 1, "rot": 180}, {"Wr": 640, "Hr": 480, "x": 0, "y": 336, "w": 192, "h": 144, "rot": 180, "side": False}],
    [333, 777, {"ratio": "169", "scale": 0.75, "cx": 0.42, "cy": 0.61, "rot": 270}, {"Wr": 777, "Hr": 333, "x": 104.33999999999997, "y": 78.255, "w": 444, "h": 249.75, "rot": 270, "side": True}],
    [4032, 3024, {"ratio": "32", "scale": 0.8, "cx": 0.3, "cy": 0.7, "rot": 0}, {"Wr": 4032, "Hr": 3024, "x": 0, "y": 873.5999999999999, "w": 3225.6000000000004, "h": 2150.4, "rot": 0, "side": False}],
    [3000, 2000, {"ratio": "32", "scale": 1, "cx": 0.5, "cy": 0.5, "rot": 90}, {"Wr": 2000, "Hr": 3000, "x": 0, "y": 833.3333333333334, "w": 2000, "h": 1333.3333333333333, "rot": 90, "side": True}],
]


@pytest.mark.parametrize("W, H, params, expected", JS_CROP)
def test_crop_rect_matches_js(W, H, params, expected):
    r = crop_rect(W, H, CropParams(**params))
    for k, v in expected.items():
        assert getattr(r, k) == pytest.approx(v, abs=1e-9), k


def tool(client, name, file, params=None):
    return upload(client, f"/api/tools/{name}", file, {"params": json.dumps(params or {})})


def img_of(r):
    return Image.open(io.BytesIO(r.content))


def test_crop_square_rotated(client):
    r = tool(client, "crop", "logo_padded.png", {"ratio": "sq", "scale": 0.5, "cx": 0.5, "cy": 0.5, "rot": 90})
    assert r.status_code == 200
    assert img_of(r).size == (100, 100)
    assert 'filename="logo_padded_cropped.png"' in r.headers["content-disposition"]


def test_crop_uses_upright_dimensions(client):
    # Upright the fixture is 200x300; Original ratio at scale 1 keeps all of it.
    r = tool(client, "crop", "photo_rotated.jpg", {"ratio": "orig", "scale": 1})
    assert img_of(r).size == (200, 300)


def halves(tmp_path):
    """40x20: red left half, blue right half."""
    img = Image.new("RGB", (40, 20), (220, 30, 30))
    img.paste((30, 30, 220), (20, 0, 40, 20))
    path = tmp_path / "halves.png"
    img.save(path)
    return path


def tool_file(client, name, path, params):
    with open(path, "rb") as fh:
        return client.post(f"/api/tools/{name}", files={"file": (path.name, fh)}, data={"params": json.dumps(params)})


def test_crop_flip_horizontal(client, tmp_path):
    out = img_of(tool_file(client, "crop", halves(tmp_path), {"scale": 1, "flipH": True})).convert("RGB")
    assert out.getpixel((5, 10))[2] > 150 and out.getpixel((35, 10))[0] > 150  # blue now on the left


def test_crop_flips_are_in_screen_space(client, tmp_path):
    # Rotated 90 clockwise the red half is on top; Flip vertical then puts it at the bottom.
    out = img_of(tool_file(client, "crop", halves(tmp_path), {"scale": 1, "rot": 90, "flipV": True})).convert("RGB")
    assert out.size == (20, 40)
    assert out.getpixel((10, 35))[0] > 150 and out.getpixel((10, 5))[2] > 150


def test_crop_grayscale_keeps_transparency(client):
    out = img_of(tool(client, "crop", "logo_transparent.png", {"scale": 1, "gray": True})).convert("RGBA")
    src = Image.open(fixture("logo_transparent.png")).convert("RGBA")
    assert all(r == g == b for r, g, b, a in out.get_flattened_data())
    assert list(out.getchannel("A").get_flattened_data()) == list(src.getchannel("A").get_flattened_data())


def test_crop_three_two(client):
    # 200x200, 3:2 at full size: 200 wide, 133 high.
    assert img_of(tool(client, "crop", "logo_padded.png", {"ratio": "32", "scale": 1})).size == (200, 133)


def test_resize_smaller(client):
    r = tool(client, "resize", "logo_padded.png", {"max": 100})
    assert img_of(r).size == (100, 100)
    assert "x-filemill-note" not in r.headers


def test_resize_already_small_returns_original(client):
    r = tool(client, "resize", "logo_padded.png", {"max": 1920})
    assert r.content == fixture("logo_padded.png").read_bytes()
    assert r.headers["x-filemill-note"] == "Already 200 px or smaller. You get the original."


def test_compress_jpg_gets_smaller(client):
    r = tool(client, "compress", "photo_rotated.jpg", {"quality": 40})
    assert len(r.content) < fixture("photo_rotated.jpg").stat().st_size
    assert 'filename="photo_rotated_compressed.jpg"' in r.headers["content-disposition"]


def test_compress_not_smaller_returns_original(client):
    small = tool(client, "compress", "photo_rotated.jpg", {"quality": 40}).content
    r = client.post("/api/tools/compress", files={"file": ("small.jpg", small)}, data={"params": '{"quality": 95}'})
    assert r.content == small
    assert r.headers["x-filemill-note"] == "Already as small as it gets. You get the original."


def test_clean_removes_exif_and_keeps_upright(client):
    r = tool(client, "clean", "photo_rotated.jpg")
    out = img_of(r)
    assert not out.getexif()
    assert out.size == (200, 300)
    assert r.headers["x-filemill-note"] == "Location, camera and date data removed."
    assert 'filename="photo_rotated_clean.jpg"' in r.headers["content-disposition"]


def test_clean_heic_stays_heic(client):
    r = tool(client, "clean", "photo.heic")
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/heic"


def test_trim_padded(client):
    r = tool(client, "trim", "logo_padded.png")
    assert img_of(r).size == (100, 60)
    assert 'filename="logo_padded_trimmed.png"' in r.headers["content-disposition"]


@pytest.mark.parametrize("name", ["logo_transparent.png", "photo_rotated.jpg"])
def test_trim_nothing_to_trim(client, name):
    r = tool(client, "trim", name)
    assert r.content == fixture(name).read_bytes()
    assert r.headers["x-filemill-note"] == "No transparent edges found. You get the original."


def test_ico_tools_save_png(client):
    r = tool(client, "resize", "icon.ico", {"max": 32})
    assert r.headers["content-type"] == "image/png"
    assert img_of(r).size == (32, 32)


def test_tools_reject_pdf(client):
    r = tool(client, "crop", "two_pages.pdf")
    assert r.status_code == 415
