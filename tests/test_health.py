def test_health_reports_engines(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["engines"] == {"heic": True, "pdf": True, "office": False, "media": False}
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
