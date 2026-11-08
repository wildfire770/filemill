"""Jobs in their own worker process (FM-092). These use real processes, so they're slower than the rest.
The memory cap is Linux-only; it's checked inside the container (see docs/operations.md)."""
import json
import sys
import time

import pytest
from fastapi.testclient import TestClient

from app import errors, pdftools, worker
from app.config import Settings
from app.main import create_app
from app.sniff import sniff
from conftest import fixture, upload


@pytest.fixture
def s(tmp_path):
    return Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", isolation="process")


def test_jobs_work_end_to_end_in_worker_processes(s):
    with TestClient(create_app(s)) as c:
        r = upload(c, "/api/convert", "photo_rotated.jpg", {"to": "png"})
        assert r.status_code == 200 and r.content[:4] == b"\x89PNG"
        r = upload(c, "/api/tools/resize", "photo_rotated.jpg", {"params": json.dumps({"max": 100})})
        assert r.status_code == 200
        # A job's own error comes back with its message.
        r = upload(c, "/api/tools/split", "photo_rotated.jpg", {"params": "{}"})
        assert (r.status_code, r.json()["detail"]) == (415, "This tool works on PDFs. Pictures have their own tools.")


def test_a_job_that_runs_too_long_is_killed(s):
    t0 = time.monotonic()
    with pytest.raises(errors.FileMillError) as e:
        worker.run(worker.hang, (60,), s, timeout_s=1.5, memory_mb=1024)
    assert e.value.status == 504
    assert time.monotonic() - t0 < 20  # killed at the limit, not left running for a minute


def test_workers_cant_open_network_connections(s):
    msg = worker.run(worker.try_network, (), s, timeout_s=30, memory_mb=1024)
    assert "blocked inside a FileMill worker" in msg


def test_errors_cross_the_process_boundary(s):
    src = fixture("photo_rotated.jpg")
    kind = sniff(src.read_bytes()[:64])
    with pytest.raises(errors.FileMillError) as e:
        worker.run(pdftools.thumbs, (src, kind), s, timeout_s=30, memory_mb=1024)
    assert (e.value.status, e.value.detail) == (415, "This tool works on PDFs. Pictures have their own tools.")


@pytest.mark.skipif(not sys.platform.startswith("linux"), reason="memory caps use Linux rlimits")
def test_memory_cap(s):
    with pytest.raises(errors.FileMillError) as e:
        worker.run(worker.grab_memory, (2048,), s, timeout_s=30, memory_mb=512)
    assert e.value.status == 413


def test_bad_isolation_setting_refuses_to_start(tmp_path):
    from app.config import ConfigError
    with pytest.raises(ConfigError, match="FILEMILL_ISOLATION must be process or thread"):
        Settings(tmp=tmp_path, isolation="vm").validate()


def test_a_jobs_error_headers_survive_the_worker():
    """A locked PDF's X-FileMill-Locked header must reach the page from a worker process too (FM-143 B)."""
    from pathlib import Path
    from app import errors, worker
    from app.config import Settings
    import pytest
    with pytest.raises(errors.FileMillError) as e:
        worker.run(_locked, (), Settings(), 30, 1024)
    assert e.value.headers == {"X-FileMill-Locked": "1"}


def _locked():
    from app import errors
    raise errors.pdf_locked()
