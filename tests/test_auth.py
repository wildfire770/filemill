"""Sign-in (FM-073): trial mode, sessions, the guard, lockout and settings. LDAP is in test_ldap.py.
Job history and admin views (FM-099) are at the end."""
import json
import logging
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.config import ConfigError, Settings
from app.main import create_app
from conftest import upload
from test_audit import Lines

KEY = "k" * 40
TRIAL = dict(auth="trial", secret_key=KEY, trial_password="pilot-2026", trial_admin_password="admin-2026")


@pytest.fixture
def trial(tmp_path: Path):
    with TestClient(create_app(Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL))) as c:
        yield c


def sign_in(c, name="Jo Moreno", password="pilot-2026"):
    return c.post("/api/auth/login", json={"username": name, "password": password})


def test_off_by_default(client):
    assert client.get("/api/health").json()["auth"] == "off"
    assert client.get("/api/auth/me").json() == {"mode": "off", "user": None, "history": False}
    assert upload(client, "/api/preview", "photo_rotated.jpg").status_code == 200
    assert client.post("/api/auth/login", json={"username": "a", "password": "b"}).status_code == 404
    assert client.get("/api/me/jobs").status_code == 404


def test_trial_needs_sign_in_for_the_api_but_not_the_page(trial):
    assert trial.get("/").status_code == 200
    assert trial.get("/api/health").json()["auth"] == "trial"
    r = upload(trial, "/api/preview", "photo_rotated.jpg")
    assert r.status_code == 401
    assert r.json()["detail"] == "Sign in to use FileMill."
    assert trial.get("/api/auth/me").json()["user"] is None


def test_trial_sign_in_and_out(trial):
    r = sign_in(trial)
    assert r.status_code == 200
    assert r.json()["user"] == {"name": "Jo Moreno", "display": "Jo Moreno", "admin": False, "via": "trial"}
    cookie = r.headers["set-cookie"]
    assert "filemill_session=" in cookie and "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert upload(trial, "/api/preview", "photo_rotated.jpg").status_code == 200
    assert trial.get("/api/auth/me").json()["user"]["name"] == "Jo Moreno"
    trial.post("/api/auth/logout")
    assert upload(trial, "/api/preview", "photo_rotated.jpg").status_code == 401


def test_trial_admin_password(trial):
    assert sign_in(trial, "Sam Admin", "admin-2026").json()["user"]["admin"] is True


@pytest.mark.parametrize("name, password, status, detail", [
    ("Jo", "wrong-password", 401, "That trial password isn't right."),
    ("J", "pilot-2026", 400, "Type your name (2 to 60 characters)."),
    ("<script>", "pilot-2026", 400, "Type your name (2 to 60 characters)."),
    ("Jo", "", 401, "That trial password isn't right."),
])
def test_trial_refusals(trial, name, password, status, detail):
    r = sign_in(trial, name, password)
    assert (r.status_code, r.json()["detail"]) == (status, detail)


def test_lockout_after_five_failures(trial):
    for _ in range(5):
        assert sign_in(trial, "Jo", "nope-nope").status_code == 401
    r = sign_in(trial, "Jo", "pilot-2026")
    assert r.status_code == 429
    assert r.json()["detail"] == "Too many tries. Wait 15 minutes, then try again."
    assert sign_in(trial, "Someone Else").status_code == 200  # only that name is locked


@pytest.fixture
def lines(trial):
    h = Lines()
    logging.getLogger("filemill.audit").addHandler(h)
    yield h.records
    logging.getLogger("filemill.audit").removeHandler(h)


def test_sign_in_is_audited_without_the_password(trial, lines):
    sign_in(trial, "Jo Moreno", "wrong-password")
    assert lines[-1]["action"] == "sign-in" and lines[-1]["user"] == "Jo Moreno" and lines[-1]["status"] == 401
    assert "wrong-password" not in json.dumps(lines)


def test_jobs_are_audited_under_the_signed_in_user(trial, lines):
    sign_in(trial)
    upload(trial, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    assert (lines[-1]["action"], lines[-1]["user"]) == ("convert", "Jo Moreno")


def test_sessions_are_signed_and_expire():
    s = auth.Sessions(b"x" * 32, 1)
    user = auth.User("jo", "Jo", True, "ldap")
    token = s.issue(user, now=1000)
    assert s.read(token, now=1000 + 3599) == user
    assert s.read(token, now=1000 + 3601) is None
    body, sig = token.split(".")
    forged = auth.Sessions(b"y" * 32, 1).issue(auth.User("jo", "Jo", True, "ldap"), now=1000)
    assert s.read(forged, now=1000) is None
    assert s.read(body + "." + sig[:-2] + "AA", now=1000) is None
    assert s.read("nonsense", now=1000) is None and s.read(None) is None


def test_a_tampered_cookie_is_refused(trial):
    sign_in(trial)
    token = trial.cookies.get(auth.COOKIE)
    body, sig = token.split(".")
    trial.cookies.clear()
    trial.cookies.set(auth.COOKIE, body[:-1] + ("A" if body[-1] != "A" else "B") + "." + sig)
    assert trial.get("/api/auth/me").json()["user"] is None


@pytest.mark.parametrize("kw, message", [
    (dict(auth="sso"), "FILEMILL_AUTH must be off, trial or ldap"),
    (dict(auth="trial", trial_password="short"), "needs FILEMILL_TRIAL_PASSWORD"),
    (dict(auth="trial", trial_password="pilot-2026", trial_admin_password="pilot-2026"), "must be at least 8 characters and differ"),
    (dict(auth="trial", trial_password="pilot-2026", deployed=True, scan="off"), "needs FILEMILL_SECRET_KEY"),
    (dict(auth="trial", trial_password="pilot-2026", secret_key="short"), "at least 32 characters"),
    (dict(auth="ldap", secret_key=KEY), "needs FILEMILL_LDAP_URL"),
    (dict(auth="ldap", secret_key=KEY, ldap_url="ldaps://dc"), "Set FILEMILL_LDAP_USER_TEMPLATE"),
    (dict(auth="ldap", secret_key=KEY, ldap_url="ldaps://dc", ldap_user_template="corp\\\\x"), "must contain {user}"),
    (dict(auth="ldap", secret_key=KEY, ldap_url="ldaps://dc", ldap_user_template="{user}@corp", ldap_admin_group="cn=a"), "Group checks need"),
    (dict(auth="ldap", secret_key=KEY, ldap_url="ldap://dc", ldap_user_template="{user}@corp", deployed=True, scan="off"), "unencrypted"),
])
def test_bad_settings_refuse_to_start(tmp_path, kw, message):
    with pytest.raises(ConfigError, match=message.replace("{", r"\{").replace("}", r"\}")):
        Settings(tmp=tmp_path, **kw).validate()


# --- Job history and admin views (FM-099) ---------------------------------------------------------------------

def test_recent_jobs_are_only_your_own(trial):
    sign_in(trial, "Jo Moreno")
    upload(trial, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    upload(trial, "/api/preview", "photo_rotated.jpg")  # not a job: only in the audit log
    trial.post("/api/auth/logout")
    sign_in(trial, "Al Khan")
    upload(trial, "/api/tools/resize", "photo_rotated.jpg", {"params": '{"max": 100}'})
    jobs = trial.get("/api/me/jobs").json()["jobs"]
    assert [(j["user"], j["action"], j["target"]) for j in jobs] == [("Al Khan", "tool", "resize")]
    assert "photo_rotated" not in str(jobs)  # never file names


def test_admin_views_are_for_admins_only(trial):
    sign_in(trial, "Jo Moreno")
    upload(trial, "/api/convert", "photo_rotated.jpg", {"to": "png"})
    upload(trial, "/api/convert", "fake.png", {"to": "jpg"})
    for url in ("/api/admin/usage", "/api/admin/audit", "/api/admin/audit.csv"):
        r = trial.get(url)
        assert r.status_code == 403 and r.json()["detail"] == "Only FileMill admins can see this."
    trial.post("/api/auth/logout")
    sign_in(trial, "Sam Admin", "admin-2026")
    u = trial.get("/api/admin/usage?days=7").json()
    assert (u["jobs"], u["failed"], u["people"]) == (2, 1, 1)
    assert u["per_tool"] == [{"action": "convert", "target": "png", "n": 1}]
    rows = trial.get("/api/admin/audit").json()["rows"]
    assert {r["action"] for r in rows} >= {"convert", "sign-in"}
    problems = trial.get("/api/admin/audit?problems=true").json()["rows"]
    assert problems and all(r["result"] == "error" for r in problems)
    csv = trial.get("/api/admin/audit.csv")
    assert csv.headers["content-type"].startswith("text/csv") and csv.text.startswith("ts,user,action")
    assert trial.get("/api/admin/usage?days=9").status_code == 400


def test_history_is_pruned(tmp_path):
    from app.history import History
    h = History(tmp_path / "h.db", days=1)
    h.add({"ts": "2000-01-01T00:00:00.000Z", "user": "a", "action": "convert", "kinds": [], "result": "ok"})
    h.add({"ts": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()), "user": "a", "action": "convert", "kinds": [], "result": "ok"})
    assert h.prune() == 1
    assert len(h.mine("a")) == 1


def test_no_history_without_sign_in(client, tmp_path):
    assert client.get("/api/me/jobs").status_code == 404
