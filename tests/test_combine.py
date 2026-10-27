import pymupdf
import pytest

from conftest import fixture


def post(client, *names, as_names=None):
    handles = [fixture(n).open("rb") for n in names]
    try:
        files = [("files", ((as_names or names)[i], h)) for i, h in enumerate(handles)]
        return client.post("/api/combine", files=files)
    finally:
        for h in handles:
            h.close()


def test_pictures_and_pdfs_in_order(client):
    r = post(client, "photo.heic", "two_pages.pdf", "logo_transparent.png", "scan.tiff")
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert 'filename="photo_combined.pdf"' in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    tiff_pages = 2  # make_fixtures writes a two-page TIFF
    assert doc.page_count == 1 + 2 + 1 + tiff_pages
    # One bookmark per file, pointing at its first page.
    assert [(lvl, title, page) for lvl, title, page in doc.get_toc() if lvl == 1] == [
        (1, "photo", 1), (1, "two_pages", 2), (1, "logo_transparent", 4), (1, "scan", 5)]
    assert "white" in r.headers["x-filemill-note"].lower()


def test_order_is_the_upload_order(client):
    r = post(client, "two_pages.pdf", "photo_rotated.jpg")
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc.page_count == 3
    # The upright photo (200x300 px at 150 DPI) is the last page.
    last = doc[-1].rect
    assert last.width < last.height
    assert 'filename="two_pages_combined.pdf"' in r.headers["content-disposition"]


def test_needs_two_files(client):
    r = post(client, "photo.heic")
    assert r.status_code == 400
    assert r.json()["detail"] == "Add at least two files to combine."


def test_too_many_files(client, monkeypatch):
    monkeypatch.setattr("app.combine.MAX_FILES", 2)
    r = post(client, "icon.ico", "icon.ico", "icon.ico")
    assert r.status_code == 413
    assert r.json()["detail"] == "Combine up to 2 files at a time."


@pytest.mark.parametrize("bad, detail", [
    ("fake.png", "fake: FileMill can't read this kind of file yet."),
    ("empty.txt", "empty: FileMill can't read this kind of file yet."),
])
def test_bad_file_is_named(client, settings, bad, detail):
    r = post(client, "photo.heic", bad)
    assert r.status_code == 415
    assert r.json()["detail"] == detail
    # Nothing from the refused job is left on disk.
    assert not any(settings.tmp.iterdir())


def test_locked_pdf_is_named(client, tmp_path):
    locked = tmp_path / "locked.pdf"
    doc = pymupdf.open(fixture("two_pages.pdf"))
    doc.save(locked, encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y")
    with fixture("photo.heic").open("rb") as a, locked.open("rb") as b:
        r = client.post("/api/combine", files=[("files", ("photo.heic", a)), ("files", ("Q3 report.pdf", b))])
    assert r.status_code == 422
    assert r.json()["detail"] == "Q3 report: This PDF is password-protected. Remove the password and try again."


def test_size_limit_names_the_file(client, settings, monkeypatch):
    monkeypatch.setattr(type(settings), "max_bytes", property(lambda self: 2000))
    r = post(client, "icon.ico", "photo.heic")
    assert r.status_code == 413
    assert r.json()["detail"].startswith("photo: This file is over")
