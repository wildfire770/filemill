import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from conftest import fixture, upload


class Lines(logging.Handler):
    def __init__(self):
        super().__init__()
        self.records: list[dict] = []

    def emit(self, record):
        self.records.append(json.loads(record.getMessage()))


@pytest.fixture
def audit_lines(client):
    # create_app() has configured the audit logger by now; listen alongside its stdout handler.
    h = Lines()
    logging.getLogger("filemill.audit").addHandler(h)
    yield h.records
    logging.getLogger("filemill.audit").removeHandler(h)


def test_one_line_per_job_without_file_names(client, audit_lines):
    r = upload(client, "/api/convert", "photo.heic", {"to": "png"}, as_name="Secret salary list.heic")
    assert r.status_code == 200
    [rec] = audit_lines
    assert rec["action"] == "convert" and rec["target"] == "png" and rec["kinds"] == ["heic"]
    assert rec["files"] == 1 and rec["status"] == 200 and rec["result"] == "ok"
    assert rec["bytes_in"] == fixture("photo.heic").stat().st_size and rec["bytes_out"] == len(r.content)
    assert rec["rid"] == r.headers["x-request-id"]
    assert rec["ts"].endswith("Z") and rec["ms"] >= 0
    assert "user" not in rec
    assert "Secret" not in json.dumps(rec)


def test_errors_are_logged_without_the_file_name(client, audit_lines):
    with fixture("photo.heic").open("rb") as a, fixture("fake.png").open("rb") as b:
        r = client.post("/api/combine", files=[("files", ("a.heic", a)), ("files", ("Board minutes.png", b))])
    assert r.status_code == 415 and r.json()["detail"].startswith("Board minutes: ")
    [rec] = audit_lines
    assert rec["action"] == "combine" and rec["result"] == "error" and rec["status"] == 415
    assert rec["error"] == "FileMill can't read this kind of file yet."
    assert "Board" not in json.dumps(rec)


def test_unvalidated_input_never_becomes_a_label(client, audit_lines):
    upload(client, "/api/convert", "photo.heic", {"to": "x" * 1000})
    upload(client, "/api/tools/nonsense", "photo.heic", {})
    convert, tool = audit_lines
    assert "target" not in convert and len(convert["error"]) == 200
    assert "target" not in tool and tool["status"] == 404


def test_user_comes_from_the_configured_header(tmp_path):
    settings = Settings(tmp=tmp_path / "work", user_header="X-Forwarded-User")
    with TestClient(create_app(settings)) as c:
        h = Lines()
        logging.getLogger("filemill.audit").addHandler(h)
        try:
            with fixture("icon.ico").open("rb") as fh:
                c.post("/api/convert", files={"file": ("i.ico", fh)}, data={"to": "png"}, headers={"X-Forwarded-User": "jdoe@example.com"})
        finally:
            logging.getLogger("filemill.audit").removeHandler(h)
    assert h.records[0]["user"] == "jdoe@example.com"


def test_health_and_page_are_not_audited(client, audit_lines):
    client.get("/api/health")
    client.get("/")
    assert audit_lines == []


def test_metrics_count_jobs(client):
    upload(client, "/api/convert", "photo.heic", {"to": "png"})
    upload(client, "/api/convert", "photo.heic", {"to": "png"})
    upload(client, "/api/tools/compress", "photo_rotated.jpg", {"params": '{"quality": 40}'})
    upload(client, "/api/convert", "fake.png", {"to": "png"})
    r = client.get("/api/metrics")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    body = r.text
    assert 'filemill_jobs_total{action="convert",target="png",result="ok"} 2' in body
    assert 'filemill_jobs_total{action="tool",target="compress",result="ok"} 1' in body
    assert 'filemill_errors_total{action="convert",status="415"} 1' in body
    assert 'filemill_input_files_total{kind="heic"} 2' in body
    assert "filemill_bytes_saved_total" in body


def test_metrics_and_audit_can_be_switched_off(tmp_path):
    with TestClient(create_app(Settings(tmp=tmp_path / "work", metrics=False, audit=False))) as c:
        assert c.get("/api/metrics").status_code == 404
        assert logging.getLogger("filemill.audit").level > logging.CRITICAL


def test_user_header_is_capped(tmp_path):
    settings = Settings(tmp=tmp_path / "work", user_header="X-Forwarded-User")
    with TestClient(create_app(settings)) as c:
        h = Lines()
        logging.getLogger("filemill.audit").addHandler(h)
        try:
            c.post("/api/convert", files={"file": ("i.ico", fixture("icon.ico").read_bytes())}, data={"to": "png"}, headers={"X-Forwarded-User": "u" * 500})
        finally:
            logging.getLogger("filemill.audit").removeHandler(h)
    assert len(h.records[0]["user"]) == 200
