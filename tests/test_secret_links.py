"""Share a secret link (FM-142): views and days, passphrase checks, deleting, the sender's list, expiry."""
import base64
import hashlib
import os
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app import secret_links as S
from app.config import Settings
from app.main import create_app

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")
CT = base64.b64encode(os.urandom(48)).decode()  # stands in for what the browser encrypted
IV = base64.b64encode(os.urandom(12)).decode()


@pytest.fixture
def app(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        yield c


@pytest.fixture
def open_app(tmp_path):
    with TestClient(create_app(Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data"))) as c:
        yield c


def as_(c, name="Sam", password="pilot-2026"):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": name, "password": password}).status_code == 200


def make(c, **o):
    r = c.post("/api/secrets", json={"ct": CT, "iv": IV, **o})
    assert r.status_code == 200, r.text
    return r.json()


def test_make_and_open_until_the_views_run_out(app):
    as_(app, "Ada")
    s = make(app, views=2, days=3)
    assert s["views_left"] == 2 and s["step"] and s["reader_delete"] and not s["passphrase"] and s["from"] == "Ada" and s["key"]
    as_(app, "Sam")
    info = app.get(f"/api/secrets/{s['id']}").json()
    assert info["views_left"] == 2 and "ct" not in info  # looking doesn't use a view or give the secret away
    r = app.post(f"/api/secrets/{s['id']}/open", json={}).json()
    assert (r["ct"], r["iv"], r["views_left"]) == (CT, IV, 1)
    assert app.post(f"/api/secrets/{s['id']}/open", json={}).json()["views_left"] == 0
    r = app.post(f"/api/secrets/{s['id']}/open", json={})
    assert r.status_code == 410 and "opened as many times as allowed" in r.json()["detail"]
    info = app.get(f"/api/secrets/{s['id']}").json()
    assert info["gone_why"] == "views"


def test_the_ciphertext_is_deleted_when_it_goes(app, tmp_path):
    as_(app)
    s = make(app, views=1)
    app.post(f"/api/secrets/{s['id']}/open", json={})
    import sqlite3
    row = sqlite3.connect(tmp_path / "data" / "secrets.db").execute("SELECT ct, iv, verifier FROM secrets WHERE id = ?", (s["id"],)).fetchone()
    assert row == (None, None, None)


def test_passphrase_is_checked_before_a_view_is_used(app):
    as_(app, "Ada")
    good = hashlib.sha256(b"good").hexdigest()
    s = make(app, verifier=good, views=3)
    assert s["passphrase"]
    as_(app, "Sam")
    for left in (4, 3, 2, 1):
        r = app.post(f"/api/secrets/{s['id']}/open", json={"verifier": hashlib.sha256(b"bad").hexdigest()})
        assert r.status_code == 403 and f"{left} more" in r.json()["detail"]
    assert app.get(f"/api/secrets/{s['id']}").json()["views_left"] == 3  # wrong tries don't use views
    r = app.post(f"/api/secrets/{s['id']}/open", json={"verifier": good})
    assert r.status_code == 200 and r.json()["views_left"] == 2
    # A fifth wrong try deletes it.
    s2 = make(app, verifier=good)
    for _ in range(4):
        app.post(f"/api/secrets/{s2['id']}/open", json={})
    r = app.post(f"/api/secrets/{s2['id']}/open", json={})
    assert r.status_code == 410 and "last try" in r.json()["detail"]
    assert app.post(f"/api/secrets/{s2['id']}/open", json={"verifier": good}).status_code == 410


def test_reader_may_delete_only_when_allowed(app):
    as_(app, "Ada")
    yes, no = make(app), make(app, reader_delete=False)
    as_(app, "Sam")
    assert app.post(f"/api/secrets/{yes['id']}/delete").json() == {"ok": True}
    assert app.get(f"/api/secrets/{yes['id']}").json()["gone_why"] == "deleted"
    r = app.post(f"/api/secrets/{no['id']}/delete")
    assert r.status_code == 403 and "didn't allow" in r.json()["detail"]
    as_(app, "Ada")  # the sender always may
    assert app.post(f"/api/secrets/{no['id']}/delete").status_code == 200


def test_senders_list(app):
    as_(app, "Ada")
    a, b = make(app, views=3), make(app, views=1)
    as_(app, "Sam")
    app.post(f"/api/secrets/{b['id']}/open", json={})
    assert app.post("/api/secrets/mine", json={}).json()["secrets"] == []
    as_(app, "Ada")
    mine = {m["id"]: m for m in app.post("/api/secrets/mine", json={}).json()["secrets"]}
    assert set(mine) == {a["id"], b["id"]}
    assert (mine[b["id"]]["opened"], mine[b["id"]]["gone_why"]) == (1, "views") and mine[a["id"]]["gone"] is None


def test_sign_in_off_uses_the_manage_key(open_app):
    c = open_app
    s = make(c, reader_delete=False)
    assert c.post("/api/secrets/mine", json={"keys": {s["id"]: "wrong"}}).json()["secrets"] == []
    assert [m["id"] for m in c.post("/api/secrets/mine", json={"keys": {s["id"]: s["key"]}}).json()["secrets"]] == [s["id"]]
    assert c.post(f"/api/secrets/{s['id']}/delete").status_code == 403
    assert c.post(f"/api/secrets/{s['id']}/delete", headers={"x-secret-key": s["key"]}).status_code == 200


@pytest.mark.parametrize("body, msg", [
    ({"ct": "", "iv": IV}, "Type the secret first"),
    ({"ct": CT, "iv": IV, "days": 91}, "between 1 and 90"),
    ({"ct": CT, "iv": IV, "views": 0}, "between 1 and 100"),
    ({"ct": "not base64!", "iv": IV}, "one piece"),
    ({"ct": CT, "iv": IV, "verifier": "short"}, "passphrase check"),
    ({"ct": "A" * (S.MAX_CT + 1), "iv": IV}, "too long"),
])
def test_bad_requests_are_explained(app, body, msg):
    as_(app)
    r = app.post("/api/secrets", json=body)
    assert r.status_code in (400, 413) and msg in r.json()["detail"]


def test_unknown_link(app):
    as_(app)
    assert app.get("/api/secrets/nope").status_code == 404
    assert app.post("/api/secrets/" + "A" * 22 + "/open", json={}).status_code == 404


def test_turned_off(app):
    as_(app, "Ada Admin", "admin-2026")
    app.post("/api/admin/settings", json={"disabled_tools": ["secret"]})
    as_(app)
    r = app.post("/api/secrets", json={"ct": CT, "iv": IV})
    assert r.status_code == 403 and "Share a secret link" in r.json()["detail"]


def test_days_run_out_and_old_notes_are_forgotten(tmp_path):
    store = S.Secrets(tmp_path / "s.db")
    info, _ = store.create({"ct": CT, "iv": IV, "days": 1}, "Ada")
    later = S.now() + timedelta(days=2)
    store.prune(later)
    assert store.info(info["id"])["gone_why"] == "days"
    with pytest.raises(S.SecretError) as e:
        store.open(info["id"], None)
    assert e.value.status == 410
    assert store.prune(later + timedelta(days=S.KEEP_NOTES_DAYS + 1)) == 1
    assert store.info(info["id"]) is None


def test_admin_caps_the_days(app):
    as_(app, "Ada Admin", "admin-2026")
    app.post("/api/admin/settings", json={"secret_days_max": 3})
    as_(app)
    r = app.post("/api/secrets", json={"ct": CT, "iv": IV, "days": 7})
    assert r.status_code == 400 and "between 1 and 3" in r.json()["detail"]
    assert app.get("/api/health").json()["secret_days_max"] == 3
    assert make(app, days=3)["views_left"] == 5


def test_ceilings_on_unopened_links(app, monkeypatch):
    monkeypatch.setattr(S, "MAX_LIVE_EACH", 2)
    as_(app, "Ada")
    make(app), make(app)
    r = app.post("/api/secrets", json={"ct": CT, "iv": IV})
    assert r.status_code == 429 and "2 secret links nobody has opened" in r.json()["detail"]
    as_(app, "Sam")
    assert make(app)["views_left"] == 5  # someone else isn't affected
    monkeypatch.setattr(S, "MAX_LIVE", 3)
    r = app.post("/api/secrets", json={"ct": CT, "iv": IV})
    assert r.status_code == 429 and "too many unopened" in r.json()["detail"]
