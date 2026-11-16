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


def ring_png(path, size=(2000, 1500)):
    """White, with a red ring whose inside is also white: the wand outside the ring must not reach in."""
    from PIL import ImageDraw
    im = Image.new("RGB", size, "white")
    d = ImageDraw.Draw(im)
    d.ellipse([500, 300, 1500, 1200], outline=(200, 30, 30), width=40)
    d.rectangle([1700, 100, 1900, 300], fill=(250, 250, 250))  # near-white: in with tolerance, out without
    im.save(path)
    return path


def wand(client, path, **params):
    with open(path, "rb") as fh:
        return client.post("/api/tools/cutout", files={"file": (path.name, fh)}, data={"params": json.dumps(params)})


def test_magic_wand_removes_a_backdrop_but_not_enclosed_areas(client, tmp_path):
    out = img(wand(client, ring_png(tmp_path / "ring.png"), wand=[[0.02, 0.02]], keep="out"))
    assert out.size == (2000, 1500)
    assert out.getpixel((50, 50))[3] == 0  # backdrop gone
    assert out.getpixel((1000, 750))[3] == 255  # white inside the ring: not connected, kept
    assert out.getpixel((1000, 320))[3] == 255  # the ring itself
    assert out.getpixel((1800, 200))[3] == 0  # near-white square: within the default tolerance
    # Edges come from the full-resolution colours: the pixel just outside the ring is gone, the ring's edge stays.
    assert out.getpixel((1000, 299))[3] == 0 and out.getpixel((1000, 301))[3] == 255


def test_magic_wand_tolerance(client, tmp_path):
    out = img(wand(client, ring_png(tmp_path / "ring.png"), wand=[[0.02, 0.02]], tolerance=0, keep="out"))
    assert out.getpixel((1800, 200))[3] == 255


def test_magic_wand_keep_inside_is_trimmed(client, tmp_path):
    out = img(wand(client, ring_png(tmp_path / "ring.png"), wand=[[0.5, 0.5]]))
    assert abs(out.width - 920) <= 2 and abs(out.height - 820) <= 2  # just the white inside the ring, trimmed to it
    assert out.getpixel((460, 410))[3] == 255 and out.getpixel((0, 0))[3] == 0


def test_magic_wand_with_an_outline(client, tmp_path):
    out = img(wand(client, ring_png(tmp_path / "ring.png"), wand=[[0.02, 0.02]], points=[[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], keep="out"))
    assert out.getpixel((50, 50))[3] == 0 and out.getpixel((1000, 750))[3] == 0  # both selected, both gone
    assert out.getpixel((1000, 320))[3] == 255


def test_cutout_needs_an_outline_or_the_wand(client, tmp_path):
    assert wand(client, ring_png(tmp_path / "ring.png"), keep="out").status_code == 400


def _pattern():
    """12×8: a stripy pattern, a red wall at x=6 with a gap in the bottom row, and a grey block top right."""
    im = Image.new("RGBA", (12, 8))
    for y in range(8):
        for x in range(12):
            v = (x * 37 + y * 91) % 7 * 12
            im.putpixel((x, y), (200, 0, 0, 255) if x == 6 and y < 7 else (90, 90, 90, 255) if x > 8 and y < 3 else (v, v, 40, 255))
    return im


@pytest.mark.parametrize("seeds, tol, rows", [
    # Computed with wandFull() in web/filemill-tools.js (node), on the same picture.
    ([[0.05, 0.05]], 20, ["###........."] * 8),
    ([[0.05, 0.05]], 40, ["######.#####"] * 7 + ["############"]),
    ([[0.9, 0.1], [0.05, 0.9]], 10, ["##......####"] * 3 + ["##......#..#"] + ["##.........."] * 4),
])
def test_wand_mask_matches_js(seeds, tol, rows):
    from app.tools import wand_mask
    m = wand_mask(_pattern(), CutoutParams(wand=seeds, tolerance=tol))
    assert ["".join("#" if m.getpixel((x, y)) else "." for x in range(12)) for y in range(8)] == rows


# Combining selections (FM-084): more outlines added, taken out or overlapped, in order.
def sq(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def combined(client, base, *extra):
    buf = io.BytesIO()
    Image.new("RGB", (100, 100), (200, 30, 30)).save(buf, "PNG")
    r = client.post("/api/tools/cutout", files={"file": ("square.png", buf.getvalue())},
                    data={"params": json.dumps({"points": base, "extra": [{"op": op, "points": pts} for op, pts in extra]})})
    assert r.status_code == 200, r.text
    return img(r)


def test_add_keeps_both_outlines(client):
    out = combined(client, sq(0, 0, 0.4, 0.4), ("add", sq(0.6, 0.6, 1, 1)))
    assert out.size == (100, 100)  # trimmed to both together
    assert out.getpixel((20, 20))[3] == out.getpixel((80, 80))[3] == 255 and out.getpixel((20, 80))[3] == 0


def test_subtract_makes_a_hole(client):
    out = combined(client, sq(0, 0, 1, 1), ("subtract", sq(0.25, 0.25, 0.75, 0.75)))
    assert out.getpixel((10, 10))[3] == 255 and out.getpixel((50, 50))[3] == 0


def test_intersect_keeps_only_the_overlap(client):
    out = combined(client, sq(0, 0, 0.6, 0.6), ("intersect", sq(0.4, 0.4, 1, 1)))
    assert abs(out.width - 20) <= 2 and abs(out.height - 20) <= 2
    assert out.getpixel((out.width // 2, out.height // 2))[3] == 255


def test_in_order(client):
    # Take a hole out, then add part of it back.
    out = combined(client, sq(0, 0, 1, 1), ("subtract", sq(0.2, 0.2, 0.8, 0.8)), ("add", sq(0.4, 0.4, 0.6, 0.6)))
    assert out.getpixel((30, 30))[3] == 0 and out.getpixel((50, 50))[3] == 255


def test_more_outlines_check_their_points(client):
    r = upload(client, "/api/tools/cutout", "photo_rotated.jpg", {"params": json.dumps({"points": TOP, "extra": [{"op": "add", "points": [[0, 0], [1, 1]]}]})})
    assert r.status_code == 400
    r = upload(client, "/api/tools/cutout", "photo_rotated.jpg", {"params": json.dumps({"points": TOP, "extra": [{"op": "xor", "points": TOP}]})})
    assert r.status_code == 400


def test_remove_a_plain_background_takes_the_colour_everywhere(client):
    """FM-143 G: "Remove a plain background" removes the clicked colour everywhere, even inside a letter O; the wand
    alone stops at the ring."""
    import io
    import json
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (200, 200), "white")
    ImageDraw.Draw(img).ellipse((40, 40, 160, 160), outline="black", width=20)
    buf = io.BytesIO(); img.save(buf, "PNG")
    def cut(everywhere):
        p = {"wand": [[0.02, 0.02]], "keep": "out", "tolerance": 10, "everywhere": everywhere}
        r = client.post("/api/tools/cutout", files={"file": ("logo.png", buf.getvalue())}, data={"params": json.dumps(p)})
        assert r.status_code == 200, r.text
        return Image.open(io.BytesIO(r.content)).convert("RGBA")
    every, wand = cut(True), cut(False)
    # The centre of the O (white, inside the ring): gone with "everywhere", kept by the wand alone.
    cx = lambda im: im.getpixel((im.width // 2, im.height // 2))[3]  # noqa: E731
    assert cx(every) == 0 and cx(wand) == 255
