"""Status codes and exact `detail` text from docs/api.md."""
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from conftest import upload


def test_unknown_type(client):
    r = upload(client, "/api/convert", "fake.png", {"to": "jpg"})
    assert r.status_code == 415
    assert r.json() == {"detail": "FileMill can't read this kind of file yet."}


def test_empty_file(client):
    assert upload(client, "/api/convert", "empty.txt", {"to": "jpg"}).status_code == 415


def test_unknown_format(client):
    r = upload(client, "/api/convert", "logo_padded.png", {"to": "svg"})
    assert r.status_code == 400
    assert r.json() == {"detail": 'Unknown format "svg".'}


def test_over_size_limit(tmp_path):
    with TestClient(create_app(Settings(tmp=tmp_path, max_mb=0))) as c:
        r = upload(c, "/api/convert", "logo_padded.png", {"to": "jpg"})
    assert r.status_code == 413
    assert r.json() == {"detail": "This file is over 0 MB. Try a smaller one."}


def test_over_pixel_limit(client):
    r = upload(client, "/api/convert", "huge_dims.png", {"to": "jpg"})
    assert r.status_code == 413
    assert r.json() == {"detail": "This picture is over 80 megapixels. Try a smaller one."}


def test_corrupt_file(client, tmp_path):
    bad = tmp_path / "broken.png"
    bad.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 200)
    with bad.open("rb") as fh:
        r = client.post("/api/convert", files={"file": ("broken.png", fh)}, data={"to": "jpg"})
    assert r.status_code == 422
    assert r.json() == {"detail": "This file looks damaged and couldn't be opened."}


@pytest.mark.parametrize("head, detail", [
    (b"PK\x03\x04" + b"\x00" * 60, "Office files need LibreOffice on the server. Not set up yet."),
    (b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 60, "Video files need FFmpeg on the server. Not set up yet."),
])
def test_engine_missing(client, tmp_path, head, detail):
    f = tmp_path / "x.bin"
    f.write_bytes(head)
    with f.open("rb") as fh:
        r = client.post("/api/convert", files={"file": ("x.docx", fh)}, data={"to": "pdf"})
    assert r.status_code == 501
    assert r.json() == {"detail": detail}


def test_unknown_tool(client):
    r = upload(client, "/api/tools/sharpen", "logo_padded.png")
    assert r.status_code == 404


@pytest.mark.parametrize("params", ['{"max": 5}', '{"max": 800, "extra": 1}', "not json"])
def test_bad_params_rejected(client, params):
    r = upload(client, "/api/tools/resize", "logo_padded.png", {"params": params})
    assert r.status_code == 400
    assert r.json() == {"detail": "The resize settings weren't valid. Reload the page and try again."}


def test_failed_job_deletes_its_files(client, settings):
    # The upload is accepted, then the tool refuses it: nothing should wait for the TTL sweep.
    r = upload(client, "/api/tools/crop", "two_pages.pdf", {"params": "{}"})
    assert r.status_code == 415
    assert not any(settings.tmp.iterdir())


def test_oversized_request_refused_before_reading(tmp_path):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    with TestClient(create_app(Settings(tmp=tmp_path / "work", max_mb=1))) as c:
        big = b"\x89PNG\r\n\x1a\n" + b"0" * (3 * 1024 * 1024)
        r = c.post("/api/convert", files={"file": ("big.png", big)}, data={"to": "jpg"})
        assert r.status_code == 413 and r.json()["detail"] == "This file is over 1 MB. Try a smaller one."
        assert not (tmp_path / "work").exists() or not any((tmp_path / "work").iterdir())
        # Combine allows 50 files' worth in one request, so 3 MB is fine there (each file still gets its own check).
        r = c.post("/api/combine", files=[("files", ("a.png", big)), ("files", ("b.png", big))])
        assert r.status_code == 413 and r.json()["detail"].startswith("a: This file is over 1 MB")
        r = c.post("/api/combine", files=[("files", (f"{i}.png", big)) for i in range(20)])
        assert r.status_code == 413 and r.json()["detail"] == "These files add up to over 50 MB. Combine fewer at a time."


def test_upload_without_declared_size_is_refused(client):
    # A chunked body has no Content-Length, so the early size check couldn't apply.
    def chunks():
        yield b"--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.png\"\r\n\r\n"
        yield b"\x89PNG\r\n\x1a\n" + b"0" * 100
        yield b"\r\n--x--\r\n"
    r = client.post("/api/convert?to=png", content=chunks(), headers={"Content-Type": "multipart/form-data; boundary=x"})
    assert r.status_code == 411
    assert r.json()["detail"] == "FileMill couldn't tell how big this upload is. Try again from the FileMill page."


def test_small_json_requests_need_no_declared_size(client):
    """Only uploads must declare their size; a body-less POST (like a reset) isn't refused with 411."""
    def nothing():
        yield b""
    r = client.post("/api/auth/logout", content=nothing())
    assert r.status_code == 200
