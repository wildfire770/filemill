"""Receipt photos to an expense pack (IK-153): reading the shop, date and total, straightening, and the PDF pack."""
import json

import pymupdf
from PIL import Image, ImageDraw, ImageFont

from app import ocr
from app.card_read import Line
from app.receipt_read import _date, fields, straighten
from conftest import fixture


def L(text, conf=95, h=30):
    return Line(text, conf, h, 0)


def test_the_total_is_the_total_line_not_the_subtotal_tax_or_change():
    f = fields([L("GREAT WESTERN RAILWAY", h=40), L("14/10/2026 08:12"), L("SUBTOTAL 72.00"), L("VAT 14.40"), L("TOTAL £86.40"), L("CARD 86.40")], month_first=False)
    assert f == {"fields": {"shop": "Great Western Railway", "date": "2026-10-14", "total": "86.40", "currency": "£"}, "unsure": []}
    f = fields([L("Pret A Manger", h=36), L("Oct 14, 2026"), L("Total 7.85"), L("Change 2.15")])
    assert (f["fields"]["total"], f["fields"]["date"], f["unsure"]) == ("7.85", "2026-10-14", [])


def test_guesses_are_marked():
    f = fields([L("UBER", h=40), L("03/04/2026"), L("Trip 15.20"), L("Fee 3.00")])
    assert f["fields"]["date"] == "2026-03-04" and f["fields"]["total"] == "15.20"  # month first when the company uses dollars
    assert f["unsure"] == ["date", "total"]  # 03/04 could be either; no Total line, so the biggest amount is a guess
    assert fields([L("Bistro", h=40, conf=50), L("Total 12.00")])["unsure"] == ["shop", "date"]


def test_dates_in_the_usual_shapes():
    assert _date("Date: 2026-10-15", True) == ("2026-10-15", False)
    assert _date("15 Oct 2026", True) == ("2026-10-15", False)
    assert _date("10/15/26", True) == ("2026-10-15", False)
    assert _date("15/10/2026", True) == ("2026-10-15", False)  # 15 can only be the day
    assert _date("no date here", True) is None


def test_a_tilted_receipt_is_straightened():
    im = Image.new("L", (800, 1000), 255)
    d = ImageDraw.Draw(im)
    font = ImageFont.truetype("app/fonts/sora-400.ttf", 34)
    for i in range(12):
        d.text((60, 60 + i * 70), f"Item {i} line of text 12.50", font=font, fill=0)
    assert straighten(im.rotate(4, expand=True, fillcolor=255))[1] == -4.0
    assert straighten(im)[1] == 0.0


def test_without_text_recognition_the_server_says_so(client, monkeypatch):
    monkeypatch.setattr(ocr, "available", lambda: False)
    r = client.post("/api/create/receipt", files={"file": ("r.jpg", fixture("photo_rotated.jpg").read_bytes())})
    assert r.status_code == 503 and "isn't set up" in r.json()["detail"]


def test_the_pack_is_a_summary_then_a_receipt_a_page(client):
    photo = fixture("photo_rotated.jpg").read_bytes()
    rows = [{"shop": "Great Western Railway", "date": "2026-10-14", "total": "86.40"}, {"shop": "Pret A Manger", "date": "2026-10-14", "total": "7.85"}]
    r = client.post("/api/create/receipts", files=[("files", ("a.jpg", photo)), ("files", ("b.jpg", photo))], data={"rows": json.dumps(rows), "title": "Bristol trip"})
    assert r.status_code == 200, r.text
    assert "Bristol%20trip.pdf" in r.headers["content-disposition"]
    doc = pymupdf.open(stream=r.content, filetype="pdf")
    assert doc.page_count == 3
    first = doc[0].get_text()
    assert "Bristol trip" in first and "Great Western Railway" in first and "$94.25" in first  # 86.40 + 7.85
    assert len(doc[1].get_images()) == 1
    rows = [{"shop": "Café", "total": "12.5O", "currency": "£"}]  # a mistyped total doesn't stop the pack
    r = client.post("/api/create/receipts", files=[("files", ("a.jpg", photo))], data={"rows": json.dumps(rows)})
    first = pymupdf.open(stream=r.content, filetype="pdf")[0].get_text()
    assert r.status_code == 200 and "£0.00" in first and "another currency" in first
    bad = client.post("/api/create/receipts", files=[("files", ("a.jpg", photo))], data={"rows": "[]"})
    assert bad.status_code == 400
