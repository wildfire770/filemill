"""Malware scanning with ClamAV (clamd) before an upload is read by anything else.

Speaks clamd's INSTREAM protocol directly over TCP or a Unix socket, so no extra dependency is needed.
Fails closed: if clamd can't give a clean verdict, the upload is refused.
"""
import asyncio
import logging
import struct
from dataclasses import dataclass
from pathlib import Path

from . import errors

log = logging.getLogger("filemill.scan")
CHUNK = 64 * 1024


class Infected(Exception):
    def __init__(self, signature: str):
        super().__init__(signature)
        self.signature = signature


class ScannerUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Address:
    host: str | None = None
    port: int | None = None
    path: str | None = None  # Unix socket

    @classmethod
    def parse(cls, value: str) -> "Address":
        v = value.strip()
        if v.startswith("unix://"):
            return cls(path=v[len("unix://"):])
        if v.startswith("tcp://"):
            v = v[len("tcp://"):]
        host, _, port = v.rpartition(":")
        if not host or not port.isdigit():
            raise ValueError(f"FILEMILL_CLAMD must look like tcp://host:3310 or unix:///path/clamd.sock, not {value!r}")
        return cls(host=host.strip("[]"), port=int(port))

    def __str__(self) -> str:
        return f"unix://{self.path}" if self.path else f"tcp://{self.host}:{self.port}"


class TooBig(Exception):
    """The upload is over clamd's StreamMaxLength, so it couldn't be scanned (and isn't accepted)."""


class HungUp(ScannerUnavailable):
    """clamd closed the connection while the upload was still being sent. Usually the size limit (its reply is
    often lost with the connection); check() tells that apart from a dead scanner by pinging it."""


class Scanner:
    def __init__(self, address: Address, timeout_s: float = 30.0):
        self.address = address
        self.timeout_s = timeout_s

    async def _connect(self):
        if self.address.path:
            return await asyncio.open_unix_connection(self.address.path)
        return await asyncio.open_connection(self.address.host, self.address.port)

    async def _command(self, payload_writer) -> str:
        try:
            async with asyncio.timeout(self.timeout_s):
                reader, writer = await self._connect()
                try:
                    try:
                        await payload_writer(writer)
                        reply = await reader.read(4096)
                    except ConnectionError:  # broken pipe, reset or aborted, depending on the platform
                        # clamd stops reading and hangs up when a stream passes its StreamMaxLength, after writing
                        # "INSTREAM size limit exceeded. ERROR". The reply may still be readable; often it's lost.
                        try:
                            reply = await reader.read(4096)
                        except OSError:
                            reply = b""
                        if b"size limit" in reply:
                            raise TooBig()
                        raise HungUp(f"clamd at {self.address} hung up")
                finally:
                    writer.close()
                    with _quiet():
                        await writer.wait_closed()
        except (OSError, TimeoutError, asyncio.IncompleteReadError) as e:
            raise ScannerUnavailable(f"clamd at {self.address}: {e.__class__.__name__}") from e
        return reply.rstrip(b"\0\n").decode("utf-8", "replace")

    async def ping(self) -> bool:
        async def send(w):
            w.write(b"zPING\0")
            await w.drain()

        try:
            return await self._command(send) == "PONG"
        except ScannerUnavailable:
            return False

    async def scan_file(self, path: Path) -> None:
        """Return if clean. Raise Infected, or ScannerUnavailable for anything that isn't a clear verdict."""
        async def send(w):
            w.write(b"zINSTREAM\0")
            with path.open("rb") as fh:
                while chunk := fh.read(CHUNK):
                    w.write(struct.pack(">I", len(chunk)) + chunk)
                    await w.drain()
            w.write(struct.pack(">I", 0))
            await w.drain()

        reply = await self._command(send)
        if not reply:
            # Hung up without a word. A small upload fits in the socket buffer, so on Linux the writes succeed and the
            # hang-up only shows as an empty reply (on Windows a write fails first). Same case as above: check() asks
            # whether clamd is alive, to tell "over its size limit" from "down".
            raise HungUp(f"clamd at {self.address} hung up without a reply")
        # Replies: "stream: OK", "stream: <Signature> FOUND", "<message> ERROR"
        if reply.endswith(" FOUND"):
            raise Infected(reply.removeprefix("stream: ").removesuffix(" FOUND").strip())
        if "size limit" in reply:
            raise TooBig()
        if reply != "stream: OK":
            raise ScannerUnavailable(f"clamd at {self.address} replied {reply!r}")


HUNG_UP_TOO_BIG = 1_000_000  # bytes: a hang-up on anything smaller can't be clamd's StreamMaxLength


class _quiet:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return exc[0] is not None and issubclass(exc[0], (OSError, ConnectionError))


async def check(scanner: Scanner | None, path: Path, request_id: str) -> None:
    """Scan an upload, turning the outcome into the user-facing errors. No-op when scanning is off."""
    if scanner is None:
        return
    try:
        await scanner.scan_file(path)
    except Infected as e:
        # Log the signature for the security team, never the file name or contents.
        log.warning("%s blocked upload: malware signature %s", request_id, e.signature)
        raise errors.malware()
    except HungUp:
        # Alive and answering, and the file is big enough to be over a size limit (clamd's is 100 MB by default and never
        # near 1 MB)? Then that's why it hung up. Otherwise treat it as down. Refused either way.
        if path.stat().st_size > HUNG_UP_TOO_BIG and await scanner.ping():
            log.warning("%s upload refused: clamd hung up mid-upload (over its StreamMaxLength)", request_id)
            raise errors.too_big_to_scan()
        log.error("%s scan failed, upload refused: clamd hung up and isn't answering", request_id)
        raise errors.scanner_down()
    except TooBig:
        # Still refused (fail closed), but say why: the scanner is fine, the file is over its limit.
        log.warning("%s upload refused: over clamd's StreamMaxLength", request_id)
        raise errors.too_big_to_scan()
    except ScannerUnavailable as e:
        log.error("%s scan failed, upload refused: %s", request_id, e)
        raise errors.scanner_down()
