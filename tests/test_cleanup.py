import os
import time

from app.storage import sweep
from conftest import upload


def _age(path, minutes):
    t = time.time() - minutes * 60
    os.utime(path, (t, t))


def test_sweep_removes_only_expired(tmp_path):
    old, new = tmp_path / "old", tmp_path / "new"
    for d in (old, new):
        d.mkdir()
        (d / "output.png").write_bytes(b"x")
    _age(old, 61)
    _age(new, 59)
    assert sweep(tmp_path, ttl_min=60) == 1
    assert not old.exists() and new.exists()


def test_sweep_handles_missing_root(tmp_path):
    assert sweep(tmp_path / "nope", ttl_min=60) == 0


def test_results_are_swept_after_ttl(client, settings):
    upload(client, "/api/convert", "logo_padded.png", {"to": "jpg"})
    (job,) = list(settings.tmp.iterdir())
    assert sweep(settings.tmp, settings.ttl_min) == 0
    _age(job, settings.ttl_min + 1)
    assert sweep(settings.tmp, settings.ttl_min) == 1
    assert not job.exists()
