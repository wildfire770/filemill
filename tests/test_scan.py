"""ClamAV gate. A fake clamd speaks the real INSTREAM protocol and flags a harmless marker string.

(The EICAR test string isn't used on purpose: Windows Defender quarantines it mid-test.)
"""
import socketserver
import struct
import threading

import pytest
from fastapi.testclient import TestClient

from app.config import ConfigError, Settings
from app.main import create_app
from app.scan import Address
from conftest import fixture, upload

MARKER = b"FILEMILL-TEST-MALWARE"


class FakeClamd(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, reply_override: bytes | None = None, limit: int | None = None, silent: bool = False):
        super().__init__(("127.0.0.1", 0), _Handler)
        self.reply_override = reply_override
        self.limit = limit  # like StreamMaxLength: over it, reply with the size error and hang up mid-stream
        self.silent = silent  # hang up without a reply, as real clamd often appears to (the reply is lost with the reset)
        self.scanned: list[int] = []

    @property
    def url(self) -> str:
        return f"tcp://127.0.0.1:{self.server_address[1]}"


class _Handler(socketserver.BaseRequestHandler):
    def _read(self, n: int) -> bytes:
        buf = b""
        while len(buf) < n:
            part = self.request.recv(n - len(buf))
            if not part:
                raise ConnectionError
            buf += part
        return buf

    def handle(self):
        cmd = b""
        while not cmd.endswith(b"\0"):
            cmd += self._read(1)
        if cmd == b"zPING\0":
            self.request.sendall(b"PONG\0")
            return
        assert cmd == b"zINSTREAM\0"
        data = b""
        while (size := struct.unpack(">I", self._read(4))[0]) != 0:
            data += self._read(size)
            if self.server.limit is not None and len(data) > self.server.limit:
                if not self.server.silent:
                    self.request.sendall(b"INSTREAM size limit exceeded. ERROR\0")
                self.request.shutdown(2)  # hang up hard, mid-stream
                return
        self.server.scanned.append(len(data))
        if self.server.reply_override is not None:
            self.request.sendall(self.server.reply_override)
        elif MARKER in data:
            self.request.sendall(b"stream: FileMill.Test.Marker FOUND\0")
        else:
            self.request.sendall(b"stream: OK\0")


@pytest.fixture
def clamd():
    srv = FakeClamd()
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield srv
    srv.shutdown()
    srv.server_close()


def _client(tmp_path, url):
    return TestClient(create_app(Settings(tmp=tmp_path / "work", clamd=url)))


def test_clean_file_is_scanned_then_converted(tmp_path, clamd):
    with _client(tmp_path, clamd.url) as c:
        r = upload(c, "/api/convert", "logo_padded.png", {"to": "jpg"})
    assert r.status_code == 200
    assert clamd.scanned == [fixture("logo_padded.png").stat().st_size]


def test_whole_file_is_streamed_in_chunks(tmp_path, clamd):
    big = tmp_path / "big.jpg"
    big.write_bytes(b"\xff\xd8\xff" + b"\x00" * 200_000)  # > 3 chunks of 64 KiB
    with _client(tmp_path, clamd.url) as c, big.open("rb") as fh:
        c.post("/api/convert", files={"file": ("big.jpg", fh)}, data={"to": "png"})
    assert clamd.scanned == [200_003]


@pytest.mark.parametrize("url", ["/api/convert", "/api/tools/resize"])
def test_infected_upload_is_blocked_and_deleted(tmp_path, clamd, url):
    bad = tmp_path / "invoice.png"
    bad.write_bytes(b"\x89PNG\r\n\x1a\n" + MARKER)
    with _client(tmp_path, clamd.url) as c, bad.open("rb") as fh:
        r = c.post(url, files={"file": ("invoice.png", fh)}, data={"to": "jpg", "params": "{}"})
    assert r.status_code == 422
    assert r.json() == {"detail": "This file was blocked because it contains malware. It has been deleted."}
    assert list((tmp_path / "work").iterdir()) == []


def test_scanner_down_refuses_uploads(tmp_path):
    with _client(tmp_path, "tcp://127.0.0.1:9") as c:  # nothing listens on the discard port
        r = upload(c, "/api/convert", "logo_padded.png", {"to": "jpg"})
        health = c.get("/api/health").json()
    assert r.status_code == 503
    assert r.json()["detail"].startswith("FileMill can't check files for viruses right now")
    assert list((tmp_path / "work").iterdir()) == []
    assert health["scan"] == {"enabled": True, "ok": False}


@pytest.mark.parametrize("reply", [b"", b"stream: garbage\0"])
def test_anything_but_a_clean_verdict_fails_closed(tmp_path, reply):
    srv = FakeClamd(reply_override=reply)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with _client(tmp_path, srv.url) as c:
            r = upload(c, "/api/convert", "logo_padded.png", {"to": "jpg"})
        assert r.status_code == 503
    finally:
        srv.shutdown()
        srv.server_close()


def test_health_reports_scanner(tmp_path, clamd):
    with _client(tmp_path, clamd.url) as c:
        assert c.get("/api/health").json()["scan"] == {"enabled": True, "ok": True}


def test_scanning_off_by_default_in_development(client):
    assert client.get("/api/health").json()["scan"] == {"enabled": False, "ok": None}


def test_deployed_without_clamd_refuses_to_start(tmp_path):
    with pytest.raises(ConfigError, match="FILEMILL_CLAMD"):
        create_app(Settings(tmp=tmp_path, deployed=True, clamd=""))


def test_required_without_clamd_refuses_to_start(tmp_path):
    with pytest.raises(ConfigError):
        create_app(Settings(tmp=tmp_path, scan="required", clamd=""))


def test_explicit_off_allows_deployed_start(tmp_path):
    create_app(Settings(tmp=tmp_path, deployed=True, scan="off"))


@pytest.mark.parametrize("value, expected", [
    ("tcp://clamav:3310", Address(host="clamav", port=3310)),
    ("localhost:3310", Address(host="localhost", port=3310)),
    ("unix:///run/clamav/clamd.sock", Address(path="/run/clamav/clamd.sock")),
])
def test_address_parsing(value, expected):
    assert Address.parse(value) == expected


def test_bad_address_is_a_clear_error():
    with pytest.raises(ValueError, match="FILEMILL_CLAMD"):
        Address.parse("clamav")


@pytest.mark.parametrize("srv_kw", [dict(reply_override=b"INSTREAM size limit exceeded. ERROR\0"), dict(limit=1000), dict(limit=1000, silent=True)],
                         ids=["reply", "reply-then-hang-up", "silent-hang-up"])
def test_over_the_scanners_size_limit_is_refused_with_its_own_message(tmp_path, srv_kw):
    """clamd refuses streams over StreamMaxLength (and may hang up mid-upload). Still refused, but not "scanner down"."""
    srv = FakeClamd(**srv_kw)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with _client(tmp_path, srv.url) as c:
            # Over 1 MB: a hang-up on a smaller file is treated as "scanner down" (clamd's limit is never that low).
            big = fixture("photo_rotated.jpg").read_bytes() + bytes(1_100_000)
            r = c.post("/api/convert", files={"file": ("photo_rotated.jpg", big)}, data={"to": "png"})
        assert r.status_code == 413
        assert r.json()["detail"] == ("This file is too big for the virus scanner, so it wasn't accepted. "
                                      "Try a smaller file, or ask IT to raise the scanner's limit.")
        assert list((tmp_path / "work").iterdir()) == []
    finally:
        srv.shutdown()
        srv.server_close()
