"""Create tools that make PDFs on the server (docs/plans/create-ideas.md, batch 3)."""
import io
import zipfile

import pymupdf
import pytest

from app import create_pdf


def make(client, **o):
    r = client.post("/api/create/pdf", json=o)
    assert r.status_code == 200, r.text
    return r


def pages(r) -> list[str]:
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    return [p.get_text() for p in doc]


def test_code_128_table_follows_the_format_rules():
    """107 different symbols; 11 modules each (Stop 13); the bars of every symbol add up to an even number."""
    t = create_pdf.CODE128
    assert len(t) == 107 and len(set(t)) == 107
    for i, s in enumerate(t):
        w = [int(c) for c in s]
        assert sum(w) == (13 if i == 106 else 11) and sum(w[0::2]) % 2 == 0, (i, s)
    bars = create_pdf.code128("IT-00412")
    assert sum(bars) == 11 * (1 + 8 + 1) + 13  # start, 8 characters, check, stop


def test_a_notice_in_sora_with_the_words_on_it(client):
    r = make(client, kind="notice", head="Out of order", body="An engineer is booked for Thursday.", foot="Facilities · ext 4400", style="warn", paper="a4")
    assert r.headers["content-type"] == "application/pdf" and "Out%20of%20order.pdf" in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert round(doc[0].rect.width) == 595 and "Out of order" in doc[0].get_text()
    assert any("Sora" in f[3] for f in doc[0].get_fonts())
    assert client.post("/api/create/pdf", json={"kind": "notice", "head": ""}).status_code == 400


def test_sheets_sign_in_and_book_a_slot(client):
    text = pages(make(client, kind="sheet", title="Fire warden training", date="2026-11-12", cols=["Name", "Team", "Signature"], rows=15, privacy_on=True, privacy="We keep this sheet for 30 days."))
    assert "November 12, 2026" in text[0] and "Signature" in text[0] and "30 days" in text[0]
    text = pages(make(client, kind="sheet", type="signup", title="Flu jabs", start="09:00", every=15, slots=4))
    assert "09:00–09:15" in text[0] and "09:45–10:00" in text[0]
    assert client.post("/api/create/pdf", json={"kind": "sheet", "type": "signup", "every": 7}).status_code == 400
    for bad in ({"rows": "lots"}, {"type": "signup", "slots": "x"}, {"type": "signup", "every": "abc"}):
        r = client.post("/api/create/pdf", json={"kind": "sheet", **bad})
        assert r.status_code == 400 and "whole number" in r.json()["detail"]


def test_certificates_one_pdf_or_one_file_each(client):
    text = pages(make(client, kind="cert", names="Priya Raman\nTom Haddad", course="First aid at work", date="2026-10-22", by="Helen Marsh"))
    assert len(text) == 2 and "Priya Raman" in text[0] and "Tom Haddad" in text[1] and "-261022-002" in text[1]
    r = make(client, kind="cert", names="Priya Raman\nTom Haddad", course="First aid", each=True)
    assert r.headers["content-type"] == "application/zip"
    assert zipfile.ZipFile(io.BytesIO(r.content)).namelist() == ["001 Priya Raman.pdf", "002 Tom Haddad.pdf"]
    assert client.post("/api/create/pdf", json={"kind": "cert", "names": "", "course": "x"}).status_code == 400


def test_name_cards_and_badges(client):
    text = pages(make(client, kind="cards", people="Priya Raman, Customer Success\nTom Haddad, Finance\nAiko Sato, Operations", event="Supplier day"))
    assert len(text) == 2 and "Customer Success" in text[0]
    text = pages(make(client, kind="cards", type="badge", people="\n".join(f"Person {i}, Team" for i in range(9))))
    assert len(text) == 2  # 8 badges a page


def test_labels_on_avery_sheets(client):
    r = make(client, kind="labels", prefix="IT-", start=412, count=70, line="Property of IT", sheet="L7651")
    text = pages(r)
    assert len(text) == 2 and "IT-00412" in text[0] and "IT-00481" in text[1]  # 65 on the first sheet
    qr = "|".join(["1" * 21] * 21)
    make(client, kind="labels", prefix="A", start=1, count=2, sheet="5160", qr=[qr, qr])
    assert client.post("/api/create/pdf", json={"kind": "labels", "count": 5000}).status_code == 400
    assert client.post("/api/create/pdf", json={"kind": "labels", "prefix": "é", "count": 1}).status_code == 400


@pytest.mark.parametrize("body", [b"not json", b"[1]", b'{"kind": "poster"}'])
def test_bad_requests(client, body):
    assert client.post("/api/create/pdf", content=body, headers={"content-type": "application/json"}).status_code == 400
