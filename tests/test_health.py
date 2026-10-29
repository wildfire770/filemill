def test_health_reports_engines(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    from app import ocr
    assert body["engines"] == {"heic": True, "pdf": True, "office": False, "ocr": ocr.available(), "media": False}
    assert body["ocr_langs"] == list(ocr.languages())
    assert body["deployed"] is False


def test_deployed_flag(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    monkeypatch.setenv("FILEMILL_DEPLOYED", "true")
    monkeypatch.setenv("FILEMILL_SCAN", "off")  # deployed normally requires clamd; covered in test_scan.py
    with TestClient(create_app(Settings(tmp=tmp_path))) as c:
        assert c.get("/api/health").json()["deployed"] is True


def test_static_page_served(client):
    r = client.get("/")
    assert r.status_code == 200
    assert "<title>FileMill</title>" in r.text
    assert client.get("/filemill-engine.js").status_code == 200


def test_request_id_header(client):
    assert len(client.get("/api/health").headers["X-Request-Id"]) == 12


def test_editor_link_off_by_default(client):
    assert client.get("/api/health").json()["editor"] is None


def test_editor_link(tmp_path):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    s = Settings(tmp=tmp_path, editor_url="https://pdf.corp.example.com/", editor_label="Stirling-PDF")
    with TestClient(create_app(s)) as c:
        assert c.get("/api/health").json()["editor"] == {"url": "https://pdf.corp.example.com/", "label": "Stirling-PDF"}


def test_editor_link_must_be_http(tmp_path):
    import pytest

    from app.config import ConfigError, Settings
    from app.main import create_app

    with pytest.raises(ConfigError, match="FILEMILL_EDITOR_URL"):
        create_app(Settings(tmp=tmp_path, editor_url="javascript:alert(1)"))


def test_security_headers_on_every_response(client):
    """FM-114: the page may load only FileMill's own files, and nothing else may frame it."""
    for path in ("/", "/api/health", "/about/", "/styles.css"):
        h = client.get(path).headers
        csp = h["content-security-policy"]
        assert "default-src 'self'" in csp and "script-src 'self';" in csp and "frame-ancestors 'self'" in csp
        assert "'unsafe-eval'" not in csp and "script-src 'self' 'unsafe-inline'" not in csp
        assert h["x-content-type-options"] == "nosniff" and h["referrer-policy"] == "no-referrer"
    # The logo keeps its own, stricter policy.
    assert client.get("/api/brand/logo").status_code == 404


def test_no_inline_scripts_in_the_pages():
    import re
    from pathlib import Path
    for page in ("web/index.html", "web/about/index.html"):
        html = Path(page).read_text(encoding="utf-8")
        assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html), page


def test_unknown_address_gets_the_not_found_page(client):
    r = client.get("/no/such/page")
    assert r.status_code == 404 and "There’s nothing at this address" in r.text


def test_admin_notice_in_health(tmp_path):
    from app import admin_settings
    v = admin_settings.check({"notice": "  Upgrade   tonight 18:00.  "})
    assert v.notice == "Upgrade tonight 18:00."
    import pytest
    with pytest.raises(admin_settings.SettingsError, match="200 characters"):
        admin_settings.check({"notice": "x" * 201})
