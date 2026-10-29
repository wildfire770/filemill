"""LDAP sign-in (FM-073) against ldap3's in-memory directory (MOCK_SYNC): no real server needed.
Covers direct bind, search-then-bind, groups, wrong passwords, empty passwords and an unreachable directory."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ldap3 = pytest.importorskip("ldap3")

from app import auth  # noqa: E402
from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

BASE = "dc=corp,dc=example"
PEOPLE = f"ou=people,{BASE}"
ADMINS = f"cn=FileMill Admins,ou=groups,{BASE}"
USERS = f"cn=FileMill Users,ou=groups,{BASE}"
SVC = f"cn=filemill-svc,ou=service,{BASE}"


@pytest.fixture
def directory(monkeypatch):
    server = ldap3.Server("fake-dc")
    seed = ldap3.Connection(server, client_strategy=ldap3.MOCK_SYNC)
    add = seed.strategy.add_entry
    add(SVC, {"objectClass": ["person"], "cn": "filemill-svc", "userPassword": "svc-secret"})
    add(f"uid=jmoreno,{PEOPLE}", {"objectClass": ["person"], "uid": "jmoreno", "sAMAccountName": "jmoreno", "displayName": "Jo Moreno",
                                   "userPassword": "Correct-Horse-1", "memberOf": [USERS]})
    add(f"uid=sadmin,{PEOPLE}", {"objectClass": ["person"], "uid": "sadmin", "sAMAccountName": "sadmin", "displayName": "Sam Admin",
                                  "userPassword": "Admin-Pass-1", "memberOf": [ADMINS]})
    add(f"uid=visitor,{PEOPLE}", {"objectClass": ["person"], "uid": "visitor", "sAMAccountName": "visitor", "cn": "Visitor",
                                   "userPassword": "Visitor-Pass-1"})

    def connect(srv, user, password, starttls):
        c = ldap3.Connection(srv, user=user, password=password, client_strategy=ldap3.MOCK_SYNC)
        return c if c.bind() else None

    monkeypatch.setattr(auth, "_server", lambda settings: server)
    monkeypatch.setattr(auth, "connect", connect)
    return server


def app_with(tmp_path: Path, **kw):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", auth="ldap", secret_key="k" * 40, ldap_url="ldaps://fake-dc", **kw)
    return TestClient(create_app(s))


SEARCH = dict(ldap_bind_dn=SVC, ldap_bind_password="svc-secret", ldap_base_dn=PEOPLE, ldap_admin_group=ADMINS)
DIRECT = dict(ldap_user_template=f"uid={{user}},{PEOPLE}", ldap_base_dn=PEOPLE, ldap_user_filter="(uid={user})", ldap_admin_group=ADMINS)


def login(c, u, p):
    return c.post("/api/auth/login", json={"username": u, "password": p})


@pytest.mark.parametrize("mode", [SEARCH, DIRECT], ids=["search-then-bind", "direct-bind"])
def test_sign_in_with_the_directory(directory, tmp_path, mode):
    with app_with(tmp_path, **mode) as c:
        r = login(c, "jmoreno", "Correct-Horse-1")
        assert r.status_code == 200, r.text
        assert r.json()["user"] == {"name": "jmoreno", "display": "Jo Moreno", "admin": False, "via": "ldap"}
        assert c.get("/api/me/jobs").status_code == 200
        assert c.get("/api/admin/usage").status_code == 403


@pytest.mark.parametrize("mode", [SEARCH, DIRECT], ids=["search-then-bind", "direct-bind"])
def test_admin_group(directory, tmp_path, mode):
    with app_with(tmp_path, **mode) as c:
        assert login(c, "sadmin", "Admin-Pass-1").json()["user"]["admin"] is True
        assert c.get("/api/admin/usage").status_code == 200


@pytest.mark.parametrize("user, password", [
    ("jmoreno", "wrong"), ("nobody", "Correct-Horse-1"),
    ("jmoreno", ""),  # an empty password would be an "unauthenticated bind", which many servers accept
    ("jm*", "Correct-Horse-1"), ("jmoreno)(uid=*", "x"),  # filter injection
])
def test_refusals_look_the_same(directory, tmp_path, user, password):
    with app_with(tmp_path, **SEARCH) as c:
        r = login(c, user, password)
        assert r.status_code == 401
        assert r.json()["detail"] == "That username or password didn't work. Use the same ones as for your computer."


def test_allowed_group(directory, tmp_path):
    with app_with(tmp_path, **SEARCH, ldap_allowed_group=USERS) as c:
        assert login(c, "jmoreno", "Correct-Horse-1").status_code == 200
        assert login(c, "sadmin", "Admin-Pass-1").status_code == 200  # admins are always allowed
        r = login(c, "visitor", "Visitor-Pass-1")
        assert r.status_code == 403
        assert r.json()["detail"] == "Your account isn't set up to use FileMill. Ask IT to add you to the FileMill group."


def test_wrong_service_account_or_unreachable_directory(directory, tmp_path, monkeypatch):
    with app_with(tmp_path, **{**SEARCH, "ldap_bind_password": "nope"}) as c:
        r = login(c, "jmoreno", "Correct-Horse-1")
        assert r.status_code == 503
        assert r.json()["detail"] == "FileMill can't reach the company directory right now. Try again in a few minutes."

    def down(*a, **kw):
        raise ldap3.core.exceptions.LDAPSocketOpenError("unreachable")

    monkeypatch.setattr(auth, "connect", down)
    with app_with(tmp_path, **SEARCH) as c:
        assert login(c, "jmoreno", "Correct-Horse-1").status_code == 503


def test_password_is_never_logged(directory, tmp_path, caplog):
    with app_with(tmp_path, **SEARCH) as c:
        login(c, "jmoreno", "Correct-Horse-1")
        login(c, "jmoreno", "Wrong-Guess-9")
    assert "Correct-Horse-1" not in caplog.text and "Wrong-Guess-9" not in caplog.text
