"""Company branding (FM-094, mock 6b)."""
import itertools

import pytest
from fastapi.testclient import TestClient

from app import branding
from app.branding import contrast, palette
from app.config import ConfigError, Settings
from app.main import create_app

WEB = branding.Path(__file__).resolve().parent.parent / "web"
SAMPLES = ["#" + "".join(p) for p in itertools.product(["00", "33", "66", "99", "CC", "FF"], repeat=3)] + ["#4B3FD6", "#E8B931", "#0E6E6B", "#C2410C"]


@pytest.mark.parametrize("color", SAMPLES)
def test_every_derived_colour_is_readable(color):
    t, _ = palette(color)
    light, dark = t["light"], t["dark"]
    assert light["--color-primary"] == color  # buttons keep the company's exact colour
    assert contrast(light["--color-primary"], light["--color-primary-content"]) >= 4.5
    assert contrast(light["--brand"], "#FFFFFF") >= 4.5 and contrast(light["--brand"], "#F6F6FB") >= 4.5
    assert contrast(light["--band"], "#FFFFFF") >= 7
    assert contrast(dark["--brand"], "#16142E") >= 4.5 and contrast(dark["--brand"], "#0D0C1F") >= 4.5
    assert contrast(dark["--color-primary"], dark["--color-primary-content"]) >= 4.5
    assert contrast(dark["--band"], "#ECEBFA") >= 7


def test_adjustments_are_explained():
    _, notes = palette("#E8B931")
    assert any("buttons use dark text" in n for n in notes) and any("links use" in n for n in notes)
    assert palette("#4B3FD6")[0]["light"]["--color-primary-content"] == "#FFFFFF"


def test_no_branding_by_default(client):
    assert client.get("/api/health").json()["brand"] is None
    r = client.get("/api/brand.css")
    assert r.status_code == 200 and r.text == "" and r.headers["content-type"].startswith("text/css")
    assert client.get("/api/brand/logo").status_code == 404


def test_branded(tmp_path):
    s = Settings(tmp=tmp_path, brand_name="Acme Equipment", brand_color="#e8b931", brand_strip="Acme · file tools", brand_logo=str(WEB / "favicon.svg"))
    s.validate()
    with TestClient(create_app(s)) as c:
        assert c.get("/api/health").json()["brand"] == {"name": "Acme Equipment", "strip": "Acme · file tools", "color": "#E8B931", "logo": True}
        css = c.get("/api/brand.css").text
        assert ":root{--color-primary:#E8B931;--color-primary-content:#15132E;" in css and ':root[data-theme="dark"]{' in css
        logo = c.get("/api/brand/logo")
        assert logo.status_code == 200 and logo.headers["content-type"].startswith("image/svg+xml")
        assert logo.headers["content-security-policy"].startswith("default-src 'none'") and logo.headers["x-content-type-options"] == "nosniff"


def test_brand_files_need_no_sign_in(tmp_path):
    s = Settings(tmp=tmp_path, data_dir=tmp_path / "d", auth="trial", trial_password="pilot-2026", secret_key="k" * 40, brand_color="#0E6E6B")
    with TestClient(create_app(s)) as c:
        assert c.get("/api/brand.css").status_code == 200


@pytest.mark.parametrize("kw, message", [
    (dict(brand_color="teal"), "must look like #4B3FD6"),
    (dict(brand_color="#12345"), "must look like #4B3FD6"),
    (dict(brand_name="x" * 41), "at most 40 characters"),
    (dict(brand_strip="x" * 61), "at most 60 characters"),
    (dict(brand_logo="logo.gif"), "must be an .svg, .png, .jpg or .webp"),
    (dict(brand_logo="missing.svg"), "isn't a file FileMill can read"),
])
def test_bad_branding_refuses_to_start(tmp_path, kw, message):
    with pytest.raises(ConfigError, match=message):
        Settings(tmp=tmp_path, **kw).validate()
