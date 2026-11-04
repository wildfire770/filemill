"""Receipt photos to an expense pack (IK-153, docs/plans/create-ideas.md batch 4).

Each photo is straightened (a small tilt, found by which angle lines the text up best: NumPy, no OpenCV, so a steep
perspective isn't corrected), read with Tesseract, and the shop, date and total are picked out with plain rules. What
the reader wasn't sure of is marked for the person to check. The pack is one PDF: a summary page, then a receipt a page.
Photos are deleted with the job; the browser keeps the person's corrections and makes the CSV."""
import datetime
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from . import errors, imaging
from .card_read import SURE, Line, tsv_lines
from .ocr import _run

MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
AMOUNT = re.compile(r"(?<![\d.,])-?(?:[$£€]\s?)?\d{1,3}(?:[,.]\d{3})*[.,]\d{2}(?![\d])")
TOTAL = re.compile(r"\b(grand\s*total|total\s*due|amount\s*due|balance\s*due|to\s*pay|total)\b", re.I)
NOT_TOTAL = re.compile(r"\b(sub\s*-?\s*total|tax|vat|gst|saving|savings|discount|change|cash|tendered|tip|items?|qty|points)\b", re.I)


# ---- Straightening ---------------------------------------------------------------------------------------------------
def straighten(im: Image.Image) -> tuple[Image.Image, float]:
    """Turn a slightly tilted photo level: the angle (within ±10°) where rows of text make the sharpest stripes."""
    g = ImageOps.autocontrast(im.convert("L"))
    small = g.copy()
    small.thumbnail((900, 900))
    ink = Image.eval(small, lambda v: 255 if v < 128 else 0)
    best, best_angle = -1.0, 0.0
    for angle in np.arange(-10, 10.01, 0.5):
        rows = np.asarray(ink.rotate(float(angle), resample=Image.NEAREST, expand=False), dtype=np.float32).sum(axis=1)
        score = float(np.var(np.diff(rows)))
        if score > best:
            best, best_angle = score, float(angle)
    if abs(best_angle) < 0.5:
        return g, 0.0
    return g.rotate(best_angle, resample=Image.BICUBIC, expand=True, fillcolor=255), best_angle


def prepare(src: Path, kind, settings) -> Image.Image:
    if kind.family != "image":
        raise errors.FileMillError(415, "Take a photo of the receipt (JPG, PNG or an iPhone photo).")
    imaging.check_engine(kind)
    im, _ = straighten(imaging.upright(imaging.open_image(src, kind, settings)))
    if max(im.size) < 1800:
        k = 1800 / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)))
    return im


# ---- Reading the fields ----------------------------------------------------------------------------------------------
def _money(s: str) -> float | None:
    s = re.sub(r"[$£€\s]", "", s)
    neg = s.startswith("-")
    s = s.lstrip("-")
    # 1,234.56 or 1.234,56: the last separator is the decimal one.
    whole, dec = s[:-3], s[-2:]
    try:
        v = float(re.sub(r"[.,]", "", whole) + "." + dec)
    except ValueError:
        return None
    return -v if neg else v


def _date(text: str, month_first: bool) -> tuple[str, bool] | None:
    """(ISO date, unsure) from a receipt line. 03/04/2026 is ambiguous: read the way the company writes dates, marked."""
    t = text.lower()
    m = re.search(r"\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b", t)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return _iso(y, mo, d, False)
    m = re.search(r"\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{2,4})\b", t)
    if m:
        return _iso(_year(m.group(3)), MONTHS[m.group(2)], int(m.group(1)), False)
    m = re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b", t)
    if m:
        return _iso(_year(m.group(3)), MONTHS[m.group(1)], int(m.group(2)), False)
    m = re.search(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b", t)
    if m:
        a, b, y = int(m.group(1)), int(m.group(2)), _year(m.group(3))
        if a > 12:
            return _iso(y, b, a, False)
        if b > 12:
            return _iso(y, a, b, False)
        return _iso(y, a, b, a != b) if month_first else _iso(y, b, a, a != b)
    return None


def _year(s: str) -> int:
    y = int(s)
    return y + 2000 if y < 100 else y


def _iso(y: int, mo: int, d: int, unsure: bool) -> tuple[str, bool] | None:
    try:
        return datetime.date(y, mo, d).isoformat(), unsure
    except ValueError:
        return None


def fields(lines: list[Line], month_first: bool = True) -> dict:
    """{fields: {shop, date, total, currency}, unsure: [keys]} from the lines of one receipt, top to bottom."""
    out: dict[str, str] = {"shop": "", "date": "", "total": "", "currency": ""}
    unsure: set[str] = set()
    text = "\n".join(ln.text for ln in lines)
    cur = re.search(r"[$£€]", text)
    out["currency"] = cur.group(0) if cur else ""
    # The shop: the biggest of the first few lines that reads like a name, not a date, an address or "Receipt".
    skip = re.compile(r"receipt|invoice|welcome|thank|tel|phone|www\.|@|\d{3}|vat\s*(no|reg)", re.I)
    top = [ln for ln in lines[:6] if len(re.sub(r"[^A-Za-z]", "", ln.text)) >= 3 and not skip.search(ln.text)]
    if top:
        shop = max(top, key=lambda ln: ln.height)
        out["shop"] = re.sub(r"\s+", " ", shop.text).strip(" *-=")
        if out["shop"].isupper() and len(out["shop"]) > 3:
            out["shop"] = out["shop"].title()
        if shop.conf < SURE:
            unsure.add("shop")
    for ln in lines:
        d = _date(ln.text, month_first)
        if d:
            out["date"] = d[0]
            if d[1] or ln.conf < SURE:
                unsure.add("date")
            break
    # The total: the last line labelled as a total (not the subtotal, tax or change), its last amount.
    picked = None
    for ln in lines:
        if TOTAL.search(ln.text) and not NOT_TOTAL.search(ln.text):
            amounts = AMOUNT.findall(ln.text)
            if amounts:
                picked = (amounts[-1], ln)
    if picked:
        v = _money(picked[0])
        if v is not None:
            out["total"] = f"{v:.2f}"
            if picked[1].conf < SURE:
                unsure.add("total")
    else:
        found = [(_money(a), ln) for ln in lines for a in AMOUNT.findall(ln.text)]
        found = [(v, ln) for v, ln in found if v is not None and v > 0]
        if found:
            out["total"] = f"{max(found, key=lambda x: x[0])[0]:.2f}"
            unsure.add("total")  # no "Total" line, so the biggest amount is a guess
    for k in ("shop", "date", "total"):
        if not out[k]:
            unsure.add(k)
    return {"fields": out, "unsure": [k for k in ("shop", "date", "total") if k in unsure]}


def read(src: Path, kind, filename: str, lang: str, settings, job: Path, month_first: bool) -> dict:
    im = prepare(src, kind, settings)
    path = job / "receipt.png"
    im.save(path)
    r = _run(["tesseract", str(path), "stdout", "-l", lang, "--psm", "4", "tsv"], timeout=120)
    if r.returncode != 0:
        raise errors.FileMillError(422, "FileMill couldn't read this receipt. Try a sharper photo, flat and straight on.", "ocr_failed")
    lines = tsv_lines(r.stdout)
    if not lines:
        raise errors.FileMillError(422, "No words were found on the receipt. Try a sharper photo, flat and straight on.", "no_text")
    return fields(lines, month_first)


# ---- The expense pack -------------------------------------------------------------------------------------------------
def pack(photos: list[tuple[Path, object]], rows: list[dict], title: str, settings, currency: str) -> bytes:
    """One PDF: a summary of every receipt and the total, then each receipt (straightened) on its own page."""
    from .create_pdf import INK, LINE, MUTED, PAPER, Pen, fitz
    W, H = PAPER["letter"] if currency == "$" else PAPER["a4"]
    doc = fitz.open()
    m = 50
    def num(v) -> float:
        """A total as typed; anything that isn't a number counts as 0 rather than stopping the pack."""
        try:
            return float(str(v or 0).replace(",", ""))
        except ValueError:
            return 0.0

    fmt = lambda v: f"{currency}{num(v):,.2f}"
    p = Pen(doc, (W, H))
    p.text(m, 70, title or "Expense receipts", p.fit(title or "Expense receipts", W - 2 * m, 26, 14), 800)
    dates = sorted(r.get("date") for r in rows if r.get("date"))
    p.text(m, 94, f"{len(rows)} receipt{'s' if len(rows) != 1 else ''}" + (f" · {dates[0]} to {dates[-1]}" if len(dates) > 1 else f" · {dates[0]}" if dates else ""), 12, 400, MUTED)
    y = 130
    for label, x, align in (("Shop", m, "left"), ("Date", W - m - 200, "left"), ("Total", W - m, "right")):
        p.text(x, y, label, 11, 600, MUTED, align)
    y += 10
    total, mixed = 0.0, False
    for i, r in enumerate(rows):
        if y > H - 90:
            p = Pen(doc, (W, H))
            y = 70
        p.line((m, y), (W - m, y), LINE, 0.8)
        y += 22
        shop = str(r.get("shop") or f"Receipt {i + 1}")[:60]
        p.text(m, y, f"{i + 1}. {shop}", p.fit(f"{i + 1}. {shop}", W - 2 * m - 260, 12, 8, 400), 400, INK)
        p.text(W - m - 200, y, str(r.get("date") or "")[:20], 12, 400, INK)
        v = num(r.get("total"))
        total += v
        own = r.get("currency") or currency
        p.text(W - m, y, f"{own}{v:,.2f}", 12, 600, INK, "right")
        mixed = mixed or own != currency
        y += 10
    p.line((m, y), (W - m, y), INK, 1.2)
    p.text(W - m, y + 26, f"Total {fmt(total)}", 16, 800, INK, "right")
    if mixed:
        p.text(m, y + 50, "Some receipts are in another currency; the total adds the amounts as they are.", 10, 400, MUTED)
    for i, ((src, kind), r) in enumerate(zip(photos, rows)):
        im = prepare(src, kind, settings).convert("RGB")
        im.thumbnail((1600, 1600))
        import io
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=82)
        q = Pen(doc, (W, H))
        cap = f"{i + 1}. {str(r.get('shop') or 'Receipt')[:60]} · {r.get('date') or ''} · {r.get('currency') or currency}{num(r.get('total')):,.2f}"
        q.text(m, 50, cap, q.fit(cap, W - 2 * m, 13, 8, 600), 600, INK)
        q.page.insert_image(fitz.Rect(m, 70, W - m, H - m), stream=buf.getvalue(), keep_proportion=True)
    return doc.tobytes(garbage=3, deflate=True)
