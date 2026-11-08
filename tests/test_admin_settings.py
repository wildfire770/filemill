"""Settings admins change on the page (FM-102 settings, FM-104 tools on/off, FM-113 no-retention, FM-107 recent results)."""
import json
import logging
import time

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from conftest import fixture, upload
from test_audit import Lines

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")


@pytest.fixture
def app(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        c.work = tmp_path / "work"
        yield c


def as_(c, password, name="Sam"):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": name, "password": password}).status_code == 200


def save(c, **values):
    return c.post("/api/admin/settings", json=values)


def test_only_admins(app, client):
    as_(app, "pilot-2026")
    assert app.get("/api/admin/settings").status_code == 403
    assert save(app, max_mb=10).status_code == 403
    assert app.post("/api/admin/settings/reset").status_code == 403
    assert client.get("/api/admin/settings").status_code == 404  # sign-in off: no admins


def test_defaults_come_from_the_environment(app):
    as_(app, "admin-2026")
    d = app.get("/api/admin/settings").json()
    assert d["effective"]["max_mb"] == 50 and d["effective"]["ttl_min"] == 60 and d["customised"] is False
    assert {t["id"] for t in d["tools"]} >= {"crop", "redact", "combine", "rename"} and "png" in d["formats"]


def test_turned_off_tools_and_formats_are_refused_by_the_server(app):
    as_(app, "admin-2026")
    assert save(app, disabled_tools=["redact", "combine", "crop"], disabled_formats=["webp"]).status_code == 200
    h = app.get("/api/health").json()
    assert h["disabled"] == {"tools": ["combine", "crop", "redact"], "formats": ["webp"]}
    as_(app, "pilot-2026", "Jo")
    r = upload(app, "/api/tools/crop", "photo_rotated.jpg", {"params": "{}"})
    assert (r.status_code, r.json()["detail"]) == (403, "Your IT team has turned off Crop & rotate.")
    r = upload(app, "/api/convert", "photo_rotated.jpg", {"to": "webp"})
    assert (r.status_code, r.json()["detail"]) == (403, "Your IT team has turned off converting to WEBP.")
    assert upload(app, "/api/pdf/find", "agreement.pdf").status_code == 403
    with fixture("photo_rotated.jpg").open("rb") as a, fixture("photo_rotated.jpg").open("rb") as b:
        r = app.post("/api/combine", files=[("files", ("a.jpg", a)), ("files", ("b.jpg", b))])
    assert r.json()["detail"] == "Your IT team has turned off Images → one PDF."
    assert upload(app, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 200  # the rest still works
    assert upload(app, "/api/tools/resize", "photo_rotated.jpg", {"params": '{"max": 100}'}).status_code == 200


def test_upload_limit_and_retention_apply_at_once(app, tmp_path):
    as_(app, "admin-2026")
    assert save(app, max_mb=1, ttl_min=30).status_code == 200
    h = app.get("/api/health").json()["limits"]
    assert (h["max_mb"], h["ttl_min"]) == (1, 30)
    big = tmp_path / "big.bin"
    big.write_bytes(b"\0" * (2 * 1024 * 1024 + 10))
    with big.open("rb") as fh:
        r = app.post("/api/convert", files={"file": ("big.png", fh)}, data={"to": "png"})
    assert (r.status_code, r.json()["detail"]) == (413, "This file is over 1 MB. Try a smaller one.")


def test_no_retention_leaves_nothing_on_disk(app):
    as_(app, "admin-2026")
    assert save(app, no_retention=True, recent_in_browser=False).status_code == 200
    assert app.get("/api/health").json()["retention"] == {"none": True, "recent_in_browser": False}
    r = upload(app, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    assert r.status_code == 200 and r.content[:4] == b"\x89PNG"
    deadline = time.time() + 2
    while any(app.work.iterdir()) and time.time() < deadline:
        time.sleep(0.05)
    assert not any(app.work.iterdir())


def test_results_are_kept_without_no_retention(app):
    as_(app, "admin-2026")
    assert upload(app, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 200
    assert any(app.work.iterdir())  # kept until the retention sweep


def test_session_length_and_history_days_apply(app):
    as_(app, "admin-2026")
    assert save(app, session_hours=2, history_days=7).status_code == 200
    r = app.post("/api/auth/login", json={"username": "Sam", "password": "admin-2026"})
    assert "Max-Age=7200" in r.headers["set-cookie"]


def test_editor_link_from_the_page(app):
    as_(app, "admin-2026")
    assert save(app, editor_url="https://pdf.corp.example.com/", editor_label="Stirling-PDF").status_code == 200
    assert app.get("/api/health").json()["editor"] == {"url": "https://pdf.corp.example.com/", "label": "Stirling-PDF"}


@pytest.mark.parametrize("values, detail", [
    ({"max_mb": 0}, "The upload limit must be between 1 and 500."),
    ({"max_mb": "lots"}, "The upload limit must be a whole number."),
    ({"ttl_min": 2}, "How long results are kept must be between 5 and 1440."),
    ({"session_hours": 1000}, "How long a sign-in lasts must be between 1 and 720."),
    ({"editor_url": "javascript:alert(1)"}, "The editor link must start with https:// or http://."),
    ({"disabled_tools": ["nope"]}, "That list of tools or formats wasn't valid. Reload the page and try again."),
])
def test_bad_values_are_refused(app, values, detail):
    as_(app, "admin-2026")
    r = save(app, **values)
    assert (r.status_code, r.json()["detail"]) == (400, detail)


def test_everything_off_is_refused(app):
    from app.admin_settings import FORMATS, TOOLS
    as_(app, "admin-2026")
    r = save(app, disabled_tools=list(TOOLS), disabled_formats=FORMATS)
    assert r.status_code == 400 and "at least one" in r.json()["detail"]


def test_reset_and_persistence(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        as_(c, "admin-2026")
        save(c, max_mb=5, disabled_tools=["trace"])
    with TestClient(create_app(s)) as c:  # a restart keeps them
        h = c.get("/api/health").json()
        assert h["limits"]["max_mb"] == 5 and h["disabled"]["tools"] == ["trace"]
        as_(c, "admin-2026")
        d = c.post("/api/admin/settings/reset").json()
        assert d["customised"] is False and d["effective"]["max_mb"] == 50
        assert c.get("/api/health").json()["disabled"] == {"tools": [], "formats": []}


def test_changes_are_audited(app):
    h = Lines(); logging.getLogger("filemill.audit").addHandler(h)
    try:
        as_(app, "admin-2026")
        save(app, max_mb=20)
    finally:
        logging.getLogger("filemill.audit").removeHandler(h)
    assert any(r.get("action") == "settings" and r.get("target") == "save" and r.get("user") == "Sam" for r in h.records)


def test_what_filemill_replaces_counts_and_estimate(app):
    """FM-109: real counts from the job history; money only from seat prices an admin entered."""
    as_(app, "pilot-2026", "Jo")
    upload(app, "/api/tools/split", "two_pages.pdf", {"params": "{}"})
    upload(app, "/api/tools/resize", "photo_rotated.jpg", {"params": '{"max": 100}'})
    upload(app, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    as_(app, "pilot-2026", "Al")
    upload(app, "/api/tools/pdfcompress", "two_pages.pdf", {"params": "{}"})
    as_(app, "admin-2026")
    u = app.get("/api/admin/usage?days=7").json()
    assert u["replaces"] == {"pdf": {"jobs": 2, "people": 2}, "picture": {"jobs": 1, "people": 1}, "convert": {"jobs": 1, "people": 1}}
    assert u["prices"] == {"pdf": None, "picture": None, "currency": "$"}  # no invented prices; dollars by default
    assert save(app, seat_pdf="19.99", seat_picture=23, currency="$").status_code == 200
    assert app.get("/api/admin/usage?days=7").json()["prices"] == {"pdf": 19.99, "picture": 23.0, "currency": "$"}
    r = save(app, seat_pdf="lots")
    assert (r.status_code, r.json()["detail"]) == (400, "The PDF editor seat price must be a number, like 20 or 12.50.")


def test_admin_page_extras_usage_charts_and_who_changed_settings(app):
    """FM-125: the Admin page shows jobs a day, the busiest people and hours, and who last saved the settings."""
    as_(app, "admin-2026", name="Alex")
    assert app.get("/api/admin/settings").json()["changed"] is None
    assert save(app, max_mb=10).status_code == 200
    changed = app.get("/api/admin/settings").json()["changed"]
    assert changed["user"] == "Alex" and changed["ts"]
    upload(app, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    u = app.get("/api/admin/usage?days=7").json()
    assert sum(d["n"] for d in u["per_day"]) == 1 and u["people_top"] == [{"user": "Alex", "n": 1}]
    assert len(u["hours_utc"]) == 24 and sum(u["hours_utc"]) == 1


def test_password_rules_reach_every_page(app):
    """FM-121: admins set rules for Create a password; every page gets them in /api/health. No rules by default."""
    as_(app, "admin-2026")
    assert app.get("/api/health").json()["password_rules"] is None
    assert save(app, pw_min=14, pw_number=True, pw_phrase=False).status_code == 200
    assert app.get("/api/health").json()["password_rules"] == {"min": 14, "upper": False, "lower": False, "number": True, "symbol": False, "phrase": False}
    r = save(app, pw_min=4)
    assert (r.status_code, r.json()["detail"]) == (400, "The shortest password allowed must be between 8 and 64.")
    assert save(app, disabled_tools=["password"]).status_code == 200
    assert "password" in app.get("/api/health").json()["disabled"]["tools"]


def test_report_to_it_is_logged_for_admins(app):
    """Check area: "Report to IT" keeps the verdict and reasons (never the message) for admins to read."""
    as_(app, "pilot-2026", name="Jo")
    r = app.post("/api/check/report", json={"check": "scam", "label": "Don’t click the link", "reason": "It’s a parcel scam.", "evidence": ["Asks for a fee"]})
    assert r.status_code == 200
    assert app.post("/api/check/report", json={"check": "nope", "label": "x", "reason": ""}).status_code == 400
    assert app.get("/api/admin/reports").status_code == 403
    as_(app, "admin-2026")
    rows = app.get("/api/admin/reports").json()["reports"]
    assert rows[0]["user"] == "Jo" and rows[0]["check_id"] == "scam" and rows[0]["evidence"] == ["Asks for a fee"]


def test_offices_and_holidays_for_the_create_tools(app):
    """Offices (for a calendar invite's times) and company holidays (for an out-of-office's return day)."""
    as_(app, "admin-2026")
    r = save(app, offices="London = Europe/London\nNew York=America/New_York", holidays="2026-12-25, 2026-12-26 2027-01-01")
    assert r.status_code == 200, r.text
    h = app.get("/api/health").json()
    assert h["offices"] == [{"city": "London", "tz": "Europe/London"}, {"city": "New York", "tz": "America/New_York"}]
    assert h["holidays"] == ["2026-12-25", "2026-12-26", "2027-01-01"]
    bad = save(app, offices="Mars=Olympus/Mons")
    assert bad.status_code == 400 and "City=Time zone" in bad.json()["detail"]
    bad = save(app, holidays="Christmas")
    assert bad.status_code == 400 and "2026-12-25" in bad.json()["detail"]


def test_admins_see_the_installed_version(tmp_path):
    from fastapi.testclient import TestClient
    from app.config import Settings
    from app.main import create_app
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")
    with TestClient(create_app(s)) as c:
        assert c.post("/api/auth/login", json={"username": "Ada", "password": "admin-2026"}).status_code == 200
        v = c.get("/api/admin/settings").json()["version"]
        assert v["number"] == "0.1.0" and len(v["since"]) == 10


def test_a_planned_update_window(tmp_path):
    from fastapi.testclient import TestClient
    from app.config import Settings
    from app.main import create_app
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")
    with TestClient(create_app(s)) as c:
        c.post("/api/auth/login", json={"username": "Alex Morgan", "password": "admin-2026"})
        assert c.get("/api/health").json()["update"] is None
        r = c.post("/api/admin/settings", json={"update_from": "2026-11-20T18:00:00.000Z", "update_until": "2026-11-20T17:00:00.000Z"})
        assert r.status_code == 400 and "ends before it starts" in r.json()["detail"]
        assert "both a start and an end" in c.post("/api/admin/settings", json={"update_from": "2026-11-20T18:00:00Z"}).json()["detail"]
        assert c.post("/api/admin/settings", json={"update_from": "2026-11-20T18:00:00.000Z", "update_until": "2026-11-20T18:30:00.000Z"}).status_code == 200
        assert c.get("/api/health").json()["update"] == {"from": "2026-11-20T18:00Z", "until": "2026-11-20T18:30Z", "by": "Alex Morgan"}
