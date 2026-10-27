"""Cut out with a lasso (FM-051, mock 5a): the outline comes in as fractions of the upright picture."""
import io
import json

import pytest
from PIL import Image

from app.tools import CutoutParams, cutout_box
from conftest import upload

# The top half of photo_rotated.jpg as it's seen (upright 200×300, red on top), with a margin.
TOP = [[0.05, 0.05], [0.95, 0.05], [0.95, 0.45], [0.05, 0.45]]


def cut(client, name, **params):
    return upload(client, "/api/tools/cutout", name, {"params": json.dumps({"points": TOP, **params})})


def img(r):
    return Image.open(io.BytesIO(r.content))


def test_keep_inside_is_a_transparent_png_trimmed_to_the_outline(client):
    r = cut(client, "photo_rotated.jpg")
    assert r.status_code == 200, r.text
    assert 'filename="photo_rotated_cutout.png"' in r.headers["content-disposition"]
    out = img(r)
    assert out.format == "PNG" and out.mode == "RGBA"
    assert out.size == (180, 120)  # 0.9 × 200 by 0.4 × 300: the upright picture, not the stored one
    red, _, blue, a = out.getpixel((90, 60))
    assert a == 255 and red > 150 and blue < 100


def test_keep_outside_keeps_the_whole_picture_with_a_hole(client):
    out = img(cut(client, "photo_rotated.jpg", keep="out"))
    assert out.size == (200, 300)
    assert out.getpixel((100, 60))[3] == 0  # inside the outline: gone
    assert out.getpixel((100, 250))[3] == 255  # outside: kept


def test_white_background_is_a_jpg(client):
    r = cut(client, "photo_rotated.jpg", keep="out", background="white")
    assert 'filename="photo_rotated_cutout.jpg"' in r.headers["content-disposition"]
    out = img(r)
    assert out.format == "JPEG" and out.size == (200, 300)
    assert all(c > 240 for c in out.getpixel((100, 60)))


def test_feather_softens_the_edge_and_leaves_room_for_it(client):
    hard, soft = img(cut(client, "photo_rotated.jpg")), img(cut(client, "photo_rotated.jpg", feather=6))
    assert soft.size == (200, 120 + 24)  # 12 px of room each side, but never past the picture's own edges
    assert hard.getpixel((0, 60))[3] == 255
    edge = soft.getpixel((10, 72))[3]  # on the outline: half see-through
    assert 60 < edge < 200


def test_keeps_existing_transparency(client):
    out = img(upload(client, "/api/tools/cutout", "logo_transparent.png", {"params": json.dumps({"points": [[0, 0], [1, 0], [1, 1], [0, 1]]})}))
    assert out.getpixel((0, 0))[3] == 0 and out.getpixel((100, 100))[3] == 255


def test_heic_comes_back_as_png(client):
    r = cut(client, "photo.heic")
    assert r.status_code == 200
    assert img(r).format == "PNG"


def test_an_outline_with_no_area_is_refused(client):
    r = upload(client, "/api/tools/cutout", "photo_rotated.jpg", {"params": json.dumps({"points": [[0.1, 0.1], [0.5, 0.5], [0.9, 0.9]]})})
    assert r.status_code == 422
    assert r.json()["detail"] == "Nothing is left inside the selection. Draw it again around the part to keep."


@pytest.mark.parametrize("params", [
    {"points": [[0.1, 0.1], [0.2, 0.2]]},
    {"points": [[0.1, 0.1], [2, 0.2], [0.3, 0.9]]},
    {"points": TOP, "feather": 11},
    {"points": TOP, "keep": "both"},
])
def test_bad_settings(client, params):
    r = upload(client, "/api/tools/cutout", "photo_rotated.jpg", {"params": json.dumps(params)})
    assert r.status_code == 400


@pytest.mark.parametrize("W, H, params, expected", [
    # Computed with cutoutBox() in web/filemill-tools.js (node).
    (200, 300, {"points": TOP}, [10, 15, 190, 135]),
    (200, 300, {"points": TOP, "feather": 6}, [0, 3, 200, 147]),
    (640, 480, {"points": [[0.123, 0.456], [0.789, 0.111], [0.5, 0.999]], "feather": 3}, [72, 47, 511, 480]),
    (640, 480, {"points": TOP, "keep": "out", "feather": 4}, [0, 0, 640, 480]),
])
def test_cutout_box_matches_js(W, H, params, expected):
    assert list(cutout_box(W, H, CutoutParams(**params))) == expected
