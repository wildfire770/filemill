import pytest

from app.errors import FileMillError
from app.sniff import sniff
from conftest import fixture


@pytest.mark.parametrize("name, kind", [
    ("photo.heic", "heic"), ("photo_rotated.jpg", "jpg"), ("logo_transparent.png", "png"), ("anim.gif", "gif"),
    ("scan.tiff", "tiff"), ("two_pages.pdf", "pdf"), ("icon.ico", "ico"),
])
def test_known_fixtures(name, kind):
    assert sniff(fixture(name).read_bytes()[:64]).id == kind


@pytest.mark.parametrize("head, kind", [
    (b"RIFF\x00\x00\x00\x00WEBPVP8 ", "webp"),
    (b"BM" + b"\x00" * 30, "bmp"),
    (b"PK\x03\x04" + b"\x00" * 30, "office"),
    (b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 20, "video"),
    (b"ID3\x04" + b"\x00" * 20, "audio"),
])
def test_signatures(head, kind):
    assert sniff(head).id == kind


@pytest.mark.parametrize("name", ["fake.png", "empty.txt"])
def test_rejects_unknown(name):
    with pytest.raises(FileMillError) as e:
        sniff(fixture(name).read_bytes()[:64])
    assert e.value.status == 415
