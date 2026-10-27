"""Identify uploads by their bytes, never by their name."""
from dataclasses import dataclass

from . import errors

HEIF_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1", b"heif"}
VIDEO_BRANDS = {b"isom", b"iso2", b"mp41", b"mp42", b"avc1", b"qt  ", b"M4V ", b"dash", b"3gp4", b"3gp5"}
AUDIO_BRANDS = {b"M4A ", b"M4B "}


@dataclass(frozen=True)
class Kind:
    id: str          # png, jpg, gif, bmp, webp, tiff, ico, heic, pdf, office, video, audio
    label: str       # human name used in messages
    family: str      # image, pdf, office, video, audio


IMAGE = {
    "png": "PNG", "jpg": "JPG", "gif": "GIF", "bmp": "BMP", "webp": "WEBP",
    "tiff": "TIFF", "ico": "ICO", "heic": "HEIC",
}


def _image(id_: str) -> Kind:
    return Kind(id_, IMAGE[id_], "image")


def sniff(head: bytes) -> Kind:
    """Return the kind of file from its first bytes (at least 32 are best). Raises 415 if unknown."""
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return _image("png")
    if head.startswith(b"\xff\xd8\xff"):
        return _image("jpg")
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return _image("gif")
    if head.startswith(b"BM") and len(head) >= 26:
        return _image("bmp")
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return _image("webp")
    if head[:4] in (b"II*\x00", b"MM\x00*"):
        return _image("tiff")
    if head[:4] == b"\x00\x00\x01\x00":
        return _image("ico")
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in HEIF_BRANDS:
            return _image("heic")
        if brand in AUDIO_BRANDS:
            return Kind("audio", "Audio", "audio")
        if brand in VIDEO_BRANDS:
            return Kind("video", "Video", "video")
    if head.startswith(b"%PDF-"):
        return Kind("pdf", "PDF", "pdf")
    if head.startswith(b"PK\x03\x04") or head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        # Office Open XML (zip) or legacy OLE2 documents. Other zips are also caught here; they're
        # still unconvertible today, and the "needs LibreOffice" message is the honest one.
        return Kind("office", "Office", "office")
    if head[:4] == b"\x1aE\xdf\xa3" or (head[:4] == b"RIFF" and head[8:12] == b"AVI "):
        return Kind("video", "Video", "video")
    if head[:3] == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2") or (head[:4] == b"RIFF" and head[8:12] == b"WAVE") or head[:4] == b"fLaC":
        return Kind("audio", "Audio", "audio")
    raise errors.unknown_type()
