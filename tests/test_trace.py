"""Trace to SVG (FM-067) with vtracer."""
import json
import re

import pytest
from PIL import Image, ImageDraw

from conftest import upload


def trace(client, name, **params):
    return upload(client, "/api/tools/trace", name, {"params": json.dumps(params)})


def size(svg: str):
    m = re.search(r'<svg[^>]* width="(\d+)" height="(\d+)"', svg)
    return int(m.group(1)), int(m.group(2))


def test_logo_becomes_an_svg(client):
    r = trace(client, "logo_transparent.png")
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/svg+xml"
    assert 'filename="logo_transparent_traced.svg"' in r.headers["content-disposition"]
    assert size(r.text) == (200, 200) and "<path" in r.text
    assert "<script" not in r.text


def test_traces_the_picture_upright(client):
    assert size(trace(client, "photo_rotated.jpg").text) == (200, 300)


def test_black_and_white_uses_one_colour(client):
    svg = trace(client, "logo_padded.png", colors="bw").text
    fills = set(re.findall(r'fill="(#[0-9A-Fa-f]{6})"', svg))
    assert fills and len(fills) <= 2  # black shapes (vtracer may add a white background shape)


def test_big_pictures_are_traced_smaller(client, tmp_path):
    im = Image.new("RGB", (3000, 1500), "white")
    ImageDraw.Draw(im).ellipse([500, 200, 2500, 1300], fill=(75, 63, 214))
    im.save(tmp_path / "big.png")
    with open(tmp_path / "big.png", "rb") as fh:
        r = client.post("/api/tools/trace", files={"file": ("big.png", fh)}, data={"params": "{}"})
    assert size(r.text) == (1200, 600)
    assert r.headers["x-filemill-note"] == "Traced at 1200 x 600 px; an SVG can be scaled to any size."


def test_photos_with_too_much_detail_are_refused(client, tmp_path, monkeypatch):
    monkeypatch.setattr("app.tools.TRACE_MAX_MB", 0.01)
    r = trace(client, "photo.heic", detail="detailed")
    assert r.status_code == 422
    assert r.json()["detail"] == "This picture has too much detail to trace. Tracing works best on logos, signatures and simple drawings."


@pytest.mark.parametrize("params", [{"colors": "grey"}, {"detail": "max"}, {"speckle": 3}])
def test_bad_settings(client, params):
    assert trace(client, "logo_padded.png", **params).status_code == 400


def test_a_plain_picture_has_nothing_to_trace_in_black_and_white(client, tmp_path):
    # In colour it's a valid one-shape SVG; in black and white there's nothing to separate.
    Image.new("RGB", (100, 100), (40, 120, 200)).save(tmp_path / "plain.png")
    with open(tmp_path / "plain.png", "rb") as fh:
        r = client.post("/api/tools/trace", files={"file": ("plain.png", fh)}, data={"params": json.dumps({"colors": "bw"})})
    assert r.status_code == 422
    assert r.json()["detail"] == "There's nothing to trace: the picture is one plain colour."


def test_pdf_is_refused(client):
    assert trace(client, "two_pages.pdf").status_code == 415
