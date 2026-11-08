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
    for th in (light, dark):
        bg = [th["--color-base-100"], th["--color-base-200"]]
        surfaces = bg + [th["--color-base-300"]]
        assert contrast(th["--color-primary"], th["--color-primary-content"]) >= 4.5
        assert all(contrast(th["--brand"], b) >= 4.5 for b in bg)
        assert all(contrast(th["--color-base-content"], b) >= 7 for b in surfaces)
        assert all(contrast(th["--muted"], b) >= 4.5 for b in surfaces)
        assert contrast(th["--band"], th["--onBand"]) >= 7
        assert contrast(th["--band"], th["--onBandMuted"]) >= 4.5


def test_greys_take_on_the_brand_not_purple():
    """The neutral surfaces follow the brand colour: a green brand gets greenish greys, not FileMill's purple ones."""
    t, _ = palette("#2F6B47")
    for th in t.values():
        r, g, b = (int(th["--color-base-300"][i:i + 2], 16) for i in (1, 3, 5))
        assert g >= b  # Ink's purple greys have more blue than green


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
    s = Settings(tmp=tmp_path, data_dir=tmp_path / "data", brand_name="Acme Equipment", brand_color="#e8b931", brand_strip="Acme · file tools",
                 brand_logo=str(WEB / "favicon.svg"))
    s.validate()
    with TestClient(create_app(s)) as c:
        b = c.get("/api/health").json()["brand"]
        assert {k: b[k] for k in ("name", "strip", "color", "logo")} == {"name": "Acme Equipment", "strip": "Acme · file tools", "color": "#E8B931", "logo": True}
        css = c.get("/api/brand.css").text
        light = css.splitlines()[0]
        assert "--color-primary:#E8B931;" in light and "--color-primary-content:#" in light and "--color-base-300:" in light
        assert ':root[data-theme="dark"]{' in css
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
    (dict(brand_strip="x" * 91), "at most 90 characters"),
    (dict(brand_logo="logo.gif"), "must be an .svg, .png, .jpg or .webp"),
    (dict(brand_logo="missing.svg"), "isn't a file FileMill can read"),
])
def test_bad_branding_refuses_to_start(tmp_path, kw, message):
    with pytest.raises(ConfigError, match=message):
        Settings(tmp=tmp_path, **kw).validate()


# --- Branding set by an admin on the page ---------------------------------------------------------------------

import io  # noqa: E402

from PIL import Image  # noqa: E402

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")


@pytest.fixture
def admin(tmp_path):
    s = Settings(tmp=tmp_path / "w", data_dir=tmp_path / "data", brand_name="From IT", brand_color="#4B3FD6", **TRIAL)
    with TestClient(create_app(s)) as c:
        yield c


def as_(c, password):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": "Sam", "password": password}).status_code == 200


def png(size=(800, 200), fmt="PNG"):
    buf = io.BytesIO()
    Image.new("RGB", size, (14, 110, 107)).save(buf, fmt)
    return buf.getvalue()


def test_only_admins_can_change_branding(admin):
    as_(admin, "pilot-2026")
    for r in (admin.get("/api/admin/branding"), admin.post("/api/admin/branding", json={"name": "x"}),
              admin.post("/api/admin/branding/reset"), admin.get("/api/admin/branding/check?color=%23000000")):
        assert r.status_code == 403


def test_no_branding_screen_without_sign_in(client):
    assert client.get("/api/admin/branding").status_code == 404
    assert client.post("/api/admin/branding", json={"name": "x"}).status_code == 404


def test_save_applies_at_once_and_reset_goes_back(admin, tmp_path):
    as_(admin, "admin-2026")
    d = admin.get("/api/admin/branding").json()
    assert (d["name"], d["color"], d["customised"]) == ("From IT", "#4B3FD6", False)
    r = admin.post("/api/admin/branding", json={"name": "Acme Equipment", "color": "#e8b931", "strip": "Acme tools"})
    assert r.status_code == 200
    d = r.json()
    assert (d["name"], d["color"], d["strip"], d["customised"]) == ("Acme Equipment", "#E8B931", "Acme tools", True)
    assert any(c["verdict"] == "Dark text used" for c in d["checks"])
    assert "--color-primary:#E8B931" in admin.get("/api/brand.css").text
    assert admin.get("/api/health").json()["brand"]["name"] == "Acme Equipment"
    assert (tmp_path / "data" / "branding.json").is_file()
    d = admin.post("/api/admin/branding/reset").json()
    assert (d["name"], d["color"], d["customised"]) == ("From IT", "#4B3FD6", False)


@pytest.mark.parametrize("body, detail", [
    ({"name": "x" * 41}, "The company name can be at most 40 characters."),
    ({"color": "teal"}, "The main colour must look like #0E6E6B."),
    ({"strip": "x" * 91}, "The welcome line can be at most 90 characters."),
])
def test_bad_branding_is_refused(admin, body, detail):
    as_(admin, "admin-2026")
    r = admin.post("/api/admin/branding", json={"name": "", "color": "", "strip": "", **body})
    assert (r.status_code, r.json()["detail"]) == (400, detail)


def test_logo_upload_is_re_saved_as_a_small_png(admin):
    as_(admin, "admin-2026")
    r = admin.post("/api/admin/branding/logo", files={"file": ("logo.jpg", png(fmt="JPEG"))})
    assert r.status_code == 200 and r.json()["logo"] and r.json()["custom_logo"]
    logo = admin.get("/api/brand/logo")
    assert logo.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(logo.content)).size == (400, 100)
    d = admin.post("/api/admin/branding/logo/remove").json()
    assert d["logo"] is False and admin.get("/api/brand/logo").status_code == 404


@pytest.mark.parametrize("name, data", [
    ("logo.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    ("logo.gif", None),
    ("logo.png", b"not a picture"),
])
def test_logo_upload_refuses_anything_but_pictures(admin, name, data):
    as_(admin, "admin-2026")
    if data is None:
        buf = io.BytesIO(); Image.new("RGB", (10, 10)).save(buf, "GIF"); data = buf.getvalue()
    r = admin.post("/api/admin/branding/logo", files={"file": (name, data)})
    assert (r.status_code, r.json()["detail"]) == (400, "Upload the logo as a PNG, JPG or WEBP picture.")


def test_branding_changes_are_audited(admin):
    import logging
    from test_audit import Lines
    h = Lines(); logging.getLogger("filemill.audit").addHandler(h)
    try:
        as_(admin, "admin-2026")
        admin.post("/api/admin/branding", json={"name": "Acme", "color": "", "strip": ""})
    finally:
        logging.getLogger("filemill.audit").removeHandler(h)
    assert any(r.get("action") == "branding" and r.get("target") == "save" and r.get("user") == "Sam" for r in h.records)
