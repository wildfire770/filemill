"""Fair use (FM-115): per-person jobs at once and jobs a minute; the page retries a 429 by itself."""
import pytest
from fastapi.testclient import TestClient

from app.config import ConfigError, Settings
from app.fairuse import FairUse
from app.main import create_app
from conftest import upload

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")


def test_jobs_at_once_and_per_minute():
    f = FairUse()
    assert f.enter("jo", 2, 100, now=0) is None
    assert f.enter("jo", 2, 100, now=0) is None
    busy = f.enter("jo", 2, 100, now=0)
    assert busy.status == 429 and busy.headers == {"Retry-After": "2"}
    assert f.enter("al", 2, 100, now=0) is None  # someone else isn't held up
    f.leave("jo")
    assert f.enter("jo", 2, 100, now=0) is None


def test_per_minute_window_and_retry_after():
    f = FairUse()
    for i in range(3):
        assert f.enter("jo", 10, 3, now=i) is None
        f.leave("jo")
    busy = f.enter("jo", 10, 3, now=10)
    assert busy.status == 429 and busy.headers["Retry-After"] == "51"  # the first job leaves the window at 60 s
    assert f.enter("jo", 10, 3, now=61) is None


def test_over_the_limit_is_refused_before_the_upload_is_read(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", user_jobs_per_min=10, **TRIAL)
    with TestClient(create_app(s)) as c:
        c.post("/api/auth/login", json={"username": "Jo", "password": "pilot-2026"})
        codes = [upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code for _ in range(11)]
        assert codes[:10] == [200] * 10
        r = upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"})
        assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
        assert r.json()["detail"] == "You're sending files faster than FileMill allows for one person. It will carry on in a moment."
        assert c.get("/api/health").status_code == 200  # only jobs count


def test_limits_are_per_person_and_editable_on_the_page(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        c.post("/api/auth/login", json={"username": "Sam", "password": "admin-2026"})
        r = c.post("/api/admin/settings", json={"user_jobs_per_min": 10, "user_jobs_at_once": 1})
        assert r.status_code == 200 and r.json()["effective"]["user_jobs_per_min"] == 10
        for _ in range(10):
            assert upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 200
        assert upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 429
        c.post("/api/auth/logout")
        c.post("/api/auth/login", json={"username": "Jo", "password": "pilot-2026"})
        assert upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 200  # Jo has their own allowance
        r = c.post("/api/admin/settings", json={"user_jobs_per_min": 5})
        assert r.status_code == 403


@pytest.mark.parametrize("kw", [dict(user_jobs_at_once=0), dict(user_jobs_per_min=5), dict(max_jobs=0)])
def test_bad_limits_refuse_to_start(tmp_path, kw):
    with pytest.raises(ConfigError, match="Fair-use limits"):
        Settings(tmp=tmp_path, **kw).validate()


def test_no_per_person_limit_without_a_person(tmp_path):
    """Sign-in off and no proxy header: everyone may come from the proxy's address, so only the server-wide cap applies."""
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", user_jobs_per_min=10)
    with TestClient(create_app(s)) as c:
        assert all(upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code == 200 for _ in range(12))


def test_a_sign_in_proxy_name_counts_as_a_person(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", user_jobs_per_min=10, user_header="X-Forwarded-User")
    with TestClient(create_app(s)) as c:
        c.headers["X-Forwarded-User"] = "jo@corp.example"
        codes = [upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"}).status_code for _ in range(11)]
        assert codes[-1] == 429


def test_checks_and_create_tools_count_too(tmp_path):
    """Check and Create run jobs too, so a person can't use them to get round the limit; Report to IT doesn't count."""
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", user_jobs_per_min=10, **TRIAL)
    with TestClient(create_app(s)) as c:
        c.post("/api/auth/login", json={"username": "Jo", "password": "pilot-2026"})
        codes = [c.post("/api/create/pdf", json={"kind": "notice", "head": "Wet floor"}).status_code for _ in range(10)]
        assert codes == [200] * 10
        assert c.post("/api/check/link", files={"file": ("a.txt", b"hello")}).status_code == 429
        assert c.post("/api/check/report", json={"check": "scam", "label": "x", "reason": "y"}).status_code == 200
