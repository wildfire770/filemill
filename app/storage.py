"""Per-request working directories and the TTL sweep that keeps the "deleted after 1 hour" promise."""
import asyncio
import logging
import shutil
import time
import uuid
from pathlib import Path

from fastapi import UploadFile

from . import errors
from .config import Settings

log = logging.getLogger("filemill.storage")
CHUNK = 1024 * 1024


def new_job_dir(settings: Settings) -> Path:
    settings.tmp.mkdir(parents=True, exist_ok=True)
    d = settings.tmp / uuid.uuid4().hex
    d.mkdir()
    return d


async def save_upload(upload: UploadFile, job: Path, settings: Settings, name: str = "input") -> Path:
    """Copy the upload to `job/{name}`, enforcing the size limit while streaming."""
    dest = job / name
    size = 0
    with dest.open("wb") as out:
        while chunk := await upload.read(CHUNK):
            size += len(chunk)
            if size > settings.max_bytes:
                out.close()
                dest.unlink(missing_ok=True)
                raise errors.too_big(settings.max_mb)
            out.write(chunk)
    return dest


def sweep(root: Path, ttl_min: float, now: float | None = None) -> int:
    """Delete job directories (and stray files) older than the TTL. Returns how many were removed."""
    if not root.exists():
        return 0
    cutoff = (now if now is not None else time.time()) - ttl_min * 60
    removed = 0
    for p in root.iterdir():
        try:
            if p.stat().st_mtime >= cutoff:
                continue
            if p.is_dir():
                shutil.rmtree(p, ignore_errors=True)
            else:
                p.unlink(missing_ok=True)
            removed += 1
        except FileNotFoundError:
            continue
    return removed


async def sweep_forever(settings) -> None:
    """`settings` is a Settings, or a function returning the current ones (so an admin's new retention applies)."""
    current = settings if callable(settings) else (lambda: settings)
    while True:
        settings = current()
        try:
            n = await asyncio.to_thread(sweep, settings.tmp, settings.ttl_min)
            if n:
                log.info("sweep removed %d expired job(s)", n)
        except Exception:  # never let the sweeper die
            log.exception("sweep failed")
        await asyncio.sleep(settings.sweep_every_s)
