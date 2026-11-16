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
    # "free" frames (FM-074): their own width and height, kept inside the picture.
    [4032, 3024, {"ratio": "free", "fw": 0.4, "fh": 0.9, "cx": 0.9, "cy": 0.5, "rot": 0}, {"Wr": 4032, "Hr": 3024, "x": 2419.2, "y": 151.20000000000005, "w": 1612.8000000000002, "h": 2721.6, "rot": 0, "side": False}],
    [1200, 800, {"ratio": "free", "fw": 0.25, "fh": 0.5, "cx": 0.2, "cy": 0.1, "rot": 90}, {"Wr": 800, "Hr": 1200, "x": 60, "y": 0, "w": 200, "h": 600, "rot": 90, "side": True}],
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


# Adjust photo (FM-050, mock 4a)

# Outputs of adjustMatrix() in web/filemill-tools.js, computed with Node. If either side changes, this breaks.
JS_ADJUST = [
    [{"b": 18, "c": 6, "s": 4, "w": 0}, [1.3295903935999998, -0.07156577280000005, -0.007224620800000004, -0.03000000000000002, -0.021273606400000027, 1.2792982272, -0.007224620800000004, -0.030000000000000027, -0.021273606400000027, -0.07156577280000005, 1.3436393792, -0.030000000000000023]],
    [{"b": 4, "c": 14, "s": 30, "w": 6}, [1.7980966099200006, -0.5240276121600003, -0.05290099776000002, -0.07210000000000007, -0.15123513600000005, 1.3881953280000001, -0.05136019200000002, -0.07000000000000005, -0.14669808192000003, -0.4935017318400002, 1.7902318137600004, -0.06790000000000006]],
    [{"b": -50, "c": 50, "s": -50, "w": -50}, [0.11958750000000001, 0.4023, 0.0406125, -0.1875, 0.15945, 0.5364, 0.054150000000000004, -0.25, 0.1993125, 0.6705, 0.06768750000000001, -0.3125]],
    [{"b": 0, "c": 12, "s": -50, "w": 0}, [0.23811200000000005, 0.8010240000000001, 0.080864, -0.060000000000000046, 0.23811200000000005, 0.8010240000000001, 0.080864, -0.060000000000000046, 0.23811200000000005, 0.8010240000000001, 0.080864, -0.060000000000000046]],
]


@pytest.mark.parametrize("params, expected", JS_ADJUST)
def test_adjust_matrix_matches_js(params, expected):
    from app.tools import AdjustParams, adjust_matrix
    assert adjust_matrix(AdjustParams(**params)) == pytest.approx(expected, abs=1e-12)


def test_adjust_black_and_white_preset(client):
    out = img_of(tool(client, "adjust", "photo_rotated.jpg", {"c": 12, "s": -50})).convert("RGB")
    assert out.size == (200, 300)  # upright, like the other tools
    assert all(max(px) - min(px) <= 2 for px in out.get_flattened_data())  # grey, allowing JPEG noise
    assert "filename=\"photo_rotated_adjusted.jpg\"" in tool(client, "adjust", "photo_rotated.jpg", {"b": 5}).headers["content-disposition"]


def test_adjust_brighter_and_warmer(client, tmp_path):
    path = tmp_path / "grey.png"
    Image.new("RGB", (8, 8), (100, 100, 100)).save(path)
    with open(path, "rb") as fh:
        r = client.post("/api/tools/adjust", files={"file": ("grey.png", fh)}, data={"params": json.dumps({"b": 20, "w": 40})})
    red, green, blue = img_of(r).convert("RGB").getpixel((4, 4))
    assert green == 120 and red == 144 and blue == 96  # 100 x 1.2, then red x 1.2 and blue x 0.8


def test_adjust_keeps_transparency(client):
    out = img_of(tool(client, "adjust", "logo_transparent.png", {"b": -30})).convert("RGBA")
    src = Image.open(fixture("logo_transparent.png")).convert("RGBA")
    assert list(out.getchannel("A").get_flattened_data()) == list(src.getchannel("A").get_flattened_data())


def test_adjust_without_changes_returns_original(client):
    r = tool(client, "adjust", "logo_padded.png", {})
    assert r.headers["x-filemill-note"] == "No changes made. You get the original."


@pytest.mark.parametrize("params", [{"b": 51}, {"w": -51}, {"x": 1}])
def test_adjust_rejects_bad_settings(client, params):
    assert tool(client, "adjust", "logo_padded.png", params).status_code == 400


def test_crop_to_an_exact_size(client):
    """FM-143 G: an exact size in pixels: the frame takes its shape and the picture is saved at exactly that size."""
    import io
    import json
    from PIL import Image
    from conftest import fixture
    with fixture("photo_rotated.jpg").open("rb") as fh:
        r = client.post("/api/tools/crop", files={"file": ("p.jpg", fh)}, data={"params": json.dumps({"ratio": "size", "ow": 600, "oh": 200, "scale": 1})})
    assert r.status_code == 200, r.text
    assert Image.open(io.BytesIO(r.content)).size == (600, 200)
    with fixture("photo_rotated.jpg").open("rb") as fh:
        assert client.post("/api/tools/crop", files={"file": ("p.jpg", fh)}, data={"params": json.dumps({"ratio": "size", "ow": 5, "oh": 200})}).status_code == 400
