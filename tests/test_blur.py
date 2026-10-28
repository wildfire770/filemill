"""Blur or pixelate part of a picture (FM-106): only inside the boxes, for good, with EXIF (and its preview) gone."""
import io
import json

import pytest
from PIL import Image, ImageStat

from conftest import upload


def noisy_png(w=400, h=300) -> bytes:
    buf = io.BytesIO()
    Image.effect_noise((w, h), 90).convert("RGB").save(buf, "PNG")
    return buf.getvalue()


def post(client, data: bytes, params: dict, name="shot.png"):
    return client.post("/api/tools/blur", files={"file": (name, data)}, data={"params": json.dumps(params)})


BOX = {"x0": 0.25, "y0": 0.2, "x1": 0.75, "y1": 0.8}  # 100..300 x 60..240 on a 400 x 300 picture


@pytest.mark.parametrize("style", ["blur", "pixelate", "box"])
def test_only_the_boxes_change(client, style):
    src = noisy_png()
    r = post(client, src, {"boxes": [BOX], "style": style})
    assert r.status_code == 200, r.text
    before, after = Image.open(io.BytesIO(src)).convert("RGB"), Image.open(io.BytesIO(r.content)).convert("RGB")
    assert after.size == before.size
    outside = (0, 0, 90, 300)
    assert list(after.crop(outside).tobytes()) == list(before.crop(outside).tobytes())
    inside = after.crop((110, 70, 290, 230))
    spread = ImageStat.Stat(inside.convert("L")).stddev[0]
    assert spread < ImageStat.Stat(before.crop((110, 70, 290, 230)).convert("L")).stddev[0] / 3
    if style == "box":
        assert inside.getextrema() == ((0, 0), (0, 0), (0, 0))
    if style == "pixelate":
        px = inside.tobytes()
        assert len({px[i:i + 3] for i in range(0, len(px), 3)}) < 600  # flat blocks, not noise
    word = {"blur": "blurred", "pixelate": "pixelated", "box": "covered"}[style]
    assert r.headers["x-filemill-note"] == f"1 area {word} for good. Camera and location details removed too."
    assert "shot_blurred.png" in r.headers["content-disposition"]


def test_exif_and_its_preview_are_dropped(client):
    img = Image.effect_noise((300, 200), 90).convert("RGB")
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # camera make
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif.tobytes())
    r = post(client, buf.getvalue(), {"boxes": [BOX], "style": "pixelate"}, "photo.jpg")
    assert r.status_code == 200
    assert not Image.open(io.BytesIO(r.content)).getexif()


def test_turned_photos_are_blurred_where_they_were_marked(client):
    # photo_rotated.jpg is stored sideways with an orientation tag; boxes are on the picture as people see it.
    r = upload(client, "/api/tools/blur", "photo_rotated.jpg", {"params": json.dumps({"boxes": [{"x0": 0, "y0": 0, "x1": 0.5, "y1": 1}], "style": "box"})})
    out = Image.open(io.BytesIO(r.content)).convert("L")
    assert out.width < out.height  # upright
    left, right = out.crop((0, 0, out.width // 2 - 2, out.height)), out.crop((out.width // 2 + 2, 0, out.width, out.height))
    assert ImageStat.Stat(left).mean[0] < 10 and ImageStat.Stat(right).mean[0] > 10


@pytest.mark.parametrize("params", [{"boxes": []}, {}, {"boxes": [BOX], "style": "swirl"}, {"boxes": [{"x0": 0, "y0": 0, "x1": 2, "y1": 1}]}])
def test_bad_settings(client, params):
    r = post(client, noisy_png(), params)
    assert (r.status_code, r.json()["detail"]) == (400, "The blur settings weren't valid. Reload the page and try again.")
