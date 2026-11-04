"""PDFs for the Create tools (docs/plans/create-ideas.md, batch 3): notices, sign-in and sign-up sheets, certificates,
name cards and badges, asset labels. The browser sends the words; this draws them with PyMuPDF in Sora and the
company's colours, in exact sizes so labels and badges line up on the sheets people already buy.

Runs in a job worker. Everything it draws comes from the request; nothing is fetched."""
import datetime
import io
import re
import zipfile
from pathlib import Path

import pymupdf as fitz

from . import errors

FONTS = Path(__file__).parent / "fonts"
MM = 72 / 25.4
PAPER = {"letter": (612, 792), "a4": (595.28, 841.89)}
INK, MUTED, LINE, ACCENT, DARK = (0.082, 0.075, 0.18), (0.341, 0.333, 0.451), (0.863, 0.859, 0.925), (0.776, 0.949, 0.306), (0.133, 0.118, 0.361)
WARN_BG = (1.0, 0.831, 0.231)
_fonts: dict[str, fitz.Font] = {}


def font(weight: int) -> fitz.Font:
    if weight not in _fonts:
        _fonts[weight] = fitz.Font(fontfile=str(FONTS / f"sora-{weight}.ttf"))
    return _fonts[weight]


def rgb(hex_: str | None, default=(0.294, 0.247, 0.839)):
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", hex_ or "")
    return tuple(int(m.group(1)[i:i + 2], 16) / 255 for i in (0, 2, 4)) if m else default


class Pen:
    """A page with Sora loaded, and a few drawing helpers that measure text with the same font."""

    def __init__(self, doc: fitz.Document, size: tuple[float, float]):
        self.page = doc.new_page(width=size[0], height=size[1])
        for w in (400, 600, 800):
            self.page.insert_font(fontname=f"sora{w}", fontfile=str(FONTS / f"sora-{w}.ttf"))

    def width(self, text: str, size: float, weight: int = 400) -> float:
        return font(weight).text_length(text, fontsize=size)

    def text(self, x: float, y: float, text: str, size: float, weight: int = 400, color=INK, align: str = "left", rotate: int = 0) -> None:
        w = self.width(text, size, weight)
        if align == "center":
            x -= w / 2
        elif align == "right":
            x -= w
        self.page.insert_text((x, y), text, fontname=f"sora{weight}", fontsize=size, color=color, rotate=rotate)

    def fit(self, text: str, max_w: float, start: float, least: float, weight: int = 800) -> float:
        """The biggest size from start down to least at which the text fits the width."""
        size = start
        while size > least and self.width(text, size, weight) > max_w:
            size -= 1
        return size

    def wrap(self, text: str, max_w: float, size: float, weight: int = 400, lines: int = 99) -> list[str]:
        out: list[str] = []
        for para in str(text).split("\n"):
            cur = ""
            for word in para.split():
                trial = f"{cur} {word}".strip()
                if cur and self.width(trial, size, weight) > max_w:
                    out.append(cur)
                    cur = word
                else:
                    cur = trial
            out.append(cur)
        return out[:lines]

    def rect(self, r, fill=None, color=None, width: float = 1, radius: float = 0) -> None:
        self.page.draw_rect(fitz.Rect(r), color=color, fill=fill, width=width if color else 0, radius=radius or None)

    def solid(self, rects, color=(0, 0, 0)) -> None:
        """Many filled rectangles as one drawing: barcode bars and QR squares stay fast and the file small."""
        if not rects:
            return
        sh = self.page.new_shape()
        for r in rects:
            sh.draw_rect(fitz.Rect(r))
        sh.finish(fill=color, color=None, width=0)
        sh.commit()

    def line(self, a, b, color=LINE, width: float = 1, dashes: str | None = None) -> None:
        self.page.draw_line(fitz.Point(a), fitz.Point(b), color=color, width=width, dashes=dashes)

    def logo(self, data: bytes | None, kind: str, r) -> bool:
        """The company logo fitted into r (keeping its shape). PNG, JPG and WEBP as pictures; SVG as vector."""
        if not data:
            return False
        r = fitz.Rect(r)
        try:
            if kind == ".svg":
                src = fitz.open(stream=data, filetype="svg")
                pdf = fitz.open("pdf", src.convert_to_pdf())
                self.page.show_pdf_page(r, pdf, 0, keep_proportion=True)
            else:
                from PIL import Image
                with Image.open(io.BytesIO(data)) as im:
                    buf = io.BytesIO()
                    im.convert("RGBA").save(buf, "PNG")
                self.page.insert_image(r, stream=buf.getvalue(), keep_proportion=True)
            return True
        except Exception:
            return False


def _brand(o: dict) -> dict:
    return {"main": rgb(o.get("color")), "name": (o.get("company") or "").strip()[:60], "logo": o.get("logo"), "logo_kind": o.get("logo_kind") or ".png"}


def _paper(o: dict, landscape: bool = False) -> tuple[float, float]:
    w, h = PAPER.get(o.get("paper"), PAPER["letter"])
    return (h, w) if landscape else (w, h)


def _s(v, limit: int = 200) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()[:limit]


def _whole(o: dict, key: str, default: int, lo: int, hi: int, what: str) -> int:
    """A whole number from the form, kept between lo and hi; a plain message when it isn't a number."""
    try:
        return max(lo, min(int(str(o.get(key) if o.get(key) not in (None, "") else default)), hi))
    except ValueError:
        raise errors.FileMillError(400, f"{what} must be a whole number.")


def _people(text: str, limit: int) -> list[tuple[str, str]]:
    rows = [ln.strip() for ln in str(text or "").splitlines() if ln.strip()]
    if len(rows) > limit:
        raise errors.FileMillError(400, f"That's more than {limit} names. Split the list and make two.")
    return [(_s(r.split(",")[0], 80), _s(",".join(r.split(",")[1:]), 80)) for r in rows]


def _date(v: str) -> str:
    """2026-11-12 as "November 12, 2026"."""
    try:
        d = datetime.date.fromisoformat(str(v))
        return f"{d.strftime('%B')} {d.day}, {d.year}"
    except ValueError:
        return _s(v, 40)


# ---- Make a notice (IK-157) -----------------------------------------------------------------------------------------
NOTICE = {"brand": {"bg": (1, 1, 1), "band": None, "rule": None}, "warn": {"bg": WARN_BG, "band": INK, "rule": INK}, "plain": {"bg": (1, 1, 1), "band": (1, 1, 1), "rule": LINE}}


def notice(o: dict) -> bytes:
    b, head, body, foot = _brand(o), _s(o.get("head"), 80), _s(o.get("body"), 400), _s(o.get("foot"), 120)
    if not head:
        raise errors.FileMillError(400, "Type the big words for the notice.")
    style = o.get("style") if o.get("style") in NOTICE else "brand"
    W, H = _paper(o)
    doc = fitz.open()
    p = Pen(doc, (W, H))
    st = NOTICE[style]
    band = st["band"] or DARK
    p.rect((0, 0, W, H), fill=st["bg"])
    m = 54
    # The band at the top: the company's logo or name. Plain keeps a thin rule instead.
    if style != "plain":
        p.rect((0, 0, W, 96), fill=band)
        if not p.logo(b["logo"], b["logo_kind"], (m, 24, m + 180, 72)):
            p.text(m, 60, b["name"] or "", 22, 800, (1, 1, 1))
        p.rect((0, 96, W, 104), fill=ACCENT if style == "brand" else WARN_BG)
    else:
        p.text(m, 66, b["name"] or "", 18, 800, INK)
        p.line((m, 86), (W - m, 86), LINE, 1.5)
    # A big round "!" so the notice reads from across a room.
    cx, cy, r = W / 2, 230, 58
    p.page.draw_circle(fitz.Point(cx, cy), r, color=None, fill=INK if style == "warn" else (b["main"] if style == "brand" else (0.925, 0.925, 0.965)))
    mark = WARN_BG if style == "warn" else ((1, 1, 1) if style == "brand" else INK)
    p.rect((cx - 7, cy - 34, cx + 7, cy + 12), fill=mark, radius=0.4)
    p.page.draw_circle(fitz.Point(cx, cy + 30), 8, color=None, fill=mark)
    # The big words shrink to fit on one line, or two.
    size = p.fit(head, W - 2 * m, 104, 40)
    lines = [head]
    if p.width(head, size, 800) > W - 2 * m:
        size = 64
        lines = p.wrap(head, W - 2 * m, size, 800, 2)
        while size > 34 and (len(p.wrap(head, W - 2 * m, size, 800)) > 2 or any(p.width(ln, size, 800) > W - 2 * m for ln in lines)):
            size -= 2
            lines = p.wrap(head, W - 2 * m, size, 800, 2)
    y = 360 + size * 0.8
    for ln in lines:
        p.text(W / 2, y, ln, size, 800, INK, "center")
        y += size * 1.12
    y += 18
    for ln in p.wrap(body, W - 2 * m - 40, 24, 400, 8):
        p.text(W / 2, y, ln, 24, 400, INK, "center")
        y += 34
    if foot:
        p.line((m, H - 110), (W - m, H - 110), st["rule"] or LINE, 1.5)
        p.text(W / 2, H - 72, foot, p.fit(foot, W - 2 * m, 22, 12, 600), 600, INK, "center")
    return doc.tobytes(garbage=3, deflate=True)


# ---- Sign-in and sign-up sheets (IK-164) ----------------------------------------------------------------------------
SHEET_COLS = {"Name": 2.0, "Team": 1.2, "Signature": 1.6, "Time in": 0.8, "Time out": 0.8, "Email": 2.0, "Dietary needs": 1.4, "Time": 1.2}


def sheet(o: dict) -> bytes:
    b, title, date, priv = _brand(o), _s(o.get("title"), 100), _s(o.get("date"), 20), _s(o.get("privacy"), 300) if o.get("privacy_on") else ""
    if o.get("type") == "signup":
        cols = ["Time", "Name", "Team"]
        try:
            h, mnt = (int(x) for x in str(o.get("start") or "09:00").split(":"))
        except ValueError:
            raise errors.FileMillError(400, "Write the first slot like 09:00.")
        step, count = _whole(o, "every", 15, 1, 60, "The slot length"), _whole(o, "slots", 16, 1, 60, "The number of slots")
        if step not in (10, 15, 20, 30):
            raise errors.FileMillError(400, "Slots can be 10, 15, 20 or 30 minutes long.")
        hm = lambda t: f"{t // 60 % 24:02d}:{t % 60:02d}"
        rows = [[f"{hm(h * 60 + mnt + i * step)}–{hm(h * 60 + mnt + (i + 1) * step)}", "", ""] for i in range(count)]
    else:
        cols = [c for c in (o.get("cols") or []) if c in SHEET_COLS and c != "Time"][:6] or ["Name", "Signature"]
        rows = [[""] * len(cols) for _ in range(_whole(o, "rows", 15, 1, 60, "The number of rows"))]
    W, H = _paper(o)
    m, row_h = 40, 30
    doc = fitz.open()
    total = sum(SHEET_COLS[c] for c in cols)
    widths = [(W - 2 * m) * SHEET_COLS[c] / total for c in cols]
    i = 0
    page_no = 0
    while i < len(rows) or page_no == 0:
        page_no += 1
        p = Pen(doc, (W, H))
        if not p.logo(b["logo"], b["logo_kind"], (W - m - 120, 30, W - m, 62)):
            p.text(W - m, 52, b["name"], 13, 800, INK, "right")
        p.text(m, 58, title or ("Sign up" if o.get("type") == "signup" else "Sign in"), p.fit(title or "Sign in", W - 2 * m - 140, 26, 14), 800)
        if date:
            p.text(m, 82, _date(date), 13, 400, MUTED)
        p.rect((m, 100, W - m, 103), fill=b["main"])
        y = 128
        x = m
        for c, w in zip(cols, widths):
            p.text(x + 6, y, c, 11, 600, MUTED)
            x += w
        y += 8
        bottom = H - (70 if priv else 40)
        while i < len(rows) and y + row_h <= bottom:
            p.line((m, y), (W - m, y), LINE, 0.8)
            x = m
            for cell, w in zip(rows[i], widths):
                if cell:
                    p.text(x + 6, y + 19, cell, 11, 600, INK)
                x += w
            y += row_h
            i += 1
        p.line((m, y), (W - m, y), LINE, 0.8)
        x = m
        for w in widths[:-1]:
            x += w
            p.line((x, 136), (x, y), LINE, 0.8)
        if priv:
            for k, ln in enumerate(p.wrap(priv, W - 2 * m, 9, 400, 3)):
                p.text(m, H - 54 + k * 12, ln, 9, 400, MUTED)
        if i >= len(rows):
            break
    return doc.tobytes(garbage=3, deflate=True)


# ---- Certificates (IK-163) ------------------------------------------------------------------------------------------
def _initials(name: str) -> str:
    return "".join(w[0] for w in re.findall(r"[A-Za-z][A-Za-z0-9]*", name)[:3]).upper() or "FM"


def _cert_page(doc, o: dict, b: dict, name: str, number: str) -> None:
    W, H = _paper(o, landscape=True)
    p = Pen(doc, (W, H))
    course, by, role, length = _s(o.get("course"), 120), _s(o.get("by"), 80), _s(o.get("role"), 80), _s(o.get("length"), 40)
    when = _date(o.get("date") or datetime.date.today().isoformat())
    if o.get("style") == "modern":
        p.rect((0, 0, 150, H), fill=b["main"])
        p.rect((150, 0, 158, H), fill=ACCENT)
        if not p.logo(b["logo"], b["logo_kind"], (24, 34, 126, 90)):
            for k, ln in enumerate(p.wrap(b["name"], 110, 16, 800, 3)):
                p.text(24, 60 + k * 20, ln, 16, 800, (1, 1, 1))
        x = 206
        p.text(x, 120, "Certificate of completion", 16, 600, MUTED)
        p.text(x, 162, "Awarded to", 14, 400, MUTED)
        p.text(x, 162 + 64, name, p.fit(name, W - x - 50, 56, 22), 800, INK)
        p.text(x, 290, "for completing", 14, 400, MUTED)
        p.text(x, 326, course, p.fit(course, W - x - 50, 28, 12, 600), 600, INK)
        if length:
            p.text(x, 356, length, 14, 400, MUTED)
        y = H - 110
        p.text(x, y - 20, when, 14, 600, INK)
        p.text(x, y, "Date", 10, 400, MUTED)
        if by:
            p.line((x + 260, y - 16), (x + 470, y - 16), INK, 0.8)
            p.text(x + 260, y, by + (f", {role}" if role else ""), 10, 400, MUTED)
        p.text(W - 40, H - 30, f"Certificate no. {number}", 9, 400, MUTED, "right")
        return
    # Classic: a double frame and everything centred.
    p.rect((24, 24, W - 24, H - 24), color=b["main"], width=3)
    p.rect((34, 34, W - 34, H - 34), color=b["main"], width=0.8)
    if not p.logo(b["logo"], b["logo_kind"], (W / 2 - 60, 56, W / 2 + 60, 96)):
        p.text(W / 2, 86, b["name"], 18, 800, INK, "center")
    p.text(W / 2, 150, "Certificate of completion", 30, 800, INK, "center")
    p.text(W / 2, 196, "This is to certify that", 15, 400, MUTED, "center")
    p.text(W / 2, 262, name, p.fit(name, W - 160, 52, 22), 800, b["main"], "center")
    p.line((W / 2 - 220, 280), (W / 2 + 220, 280), LINE, 1)
    p.text(W / 2, 318, "has completed", 15, 400, MUTED, "center")
    p.text(W / 2, 356, course, p.fit(course, W - 160, 26, 12, 600), 600, INK, "center")
    p.text(W / 2, 386, f"{when}{f'  ({length})' if length else ''}", 14, 400, MUTED, "center")
    if by:
        p.line((W / 2 - 130, H - 112), (W / 2 + 130, H - 112), INK, 0.8)
        p.text(W / 2, H - 94, by, 12, 600, INK, "center")
        if role:
            p.text(W / 2, H - 78, role, 10, 400, MUTED, "center")
    p.text(W - 50, H - 46, f"Certificate no. {number}", 9, 400, MUTED, "right")


def certificates(o: dict) -> tuple[bytes, str]:
    b, people = _brand(o), _people(o.get("names"), 300)
    if not people:
        raise errors.FileMillError(400, "Type at least one name, one per line.")
    if not _s(o.get("course")):
        raise errors.FileMillError(400, "Type the course or award.")
    stamp = re.sub(r"\D", "", str(o.get("date") or ""))[2:8] or datetime.date.today().strftime("%y%m%d")
    number = lambda i: f"{_initials(b['name'] or 'FileMill')}-{stamp}-{i + 1:03d}"
    if o.get("each"):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for i, (name, _) in enumerate(people):
                doc = fitz.open()
                _cert_page(doc, o, b, name, number(i))
                safe = re.sub(r'[\\/:*?"<>|]+', "", name)[:60] or f"Certificate {i + 1}"
                z.writestr(f"{i + 1:03d} {safe}.pdf", doc.tobytes(garbage=3, deflate=True))
        return buf.getvalue(), "zip"
    doc = fitz.open()
    for i, (name, _) in enumerate(people):
        _cert_page(doc, o, b, name, number(i))
    return doc.tobytes(garbage=3, deflate=True), "pdf"


# ---- Name cards and badges (IK-162) ---------------------------------------------------------------------------------
def cards(o: dict) -> bytes:
    b, people, event = _brand(o), _people(o.get("people"), 300), _s(o.get("event"), 80)
    if not people:
        raise errors.FileMillError(400, "Type at least one name, one per line (name, role).")
    W, H = _paper(o)
    doc = fitz.open()
    if o.get("type") == "badge":
        # 2 across, 4 down: 3.5 × 2.25 in, the common lanyard insert, with cutting lines.
        cw, ch = 3.5 * 72, 2.25 * 72
        mx, my = (W - 2 * cw) / 2, (H - 4 * ch) / 2
        for start in range(0, len(people), 8):
            p = Pen(doc, (W, H))
            for k, (name, role) in enumerate(people[start:start + 8]):
                x, y = mx + (k % 2) * cw, my + (k // 2) * ch
                p.rect((x, y, x + cw, y + ch), color=LINE, width=0.5)
                p.rect((x, y, x + cw, y + 30), fill=b["main"])
                if not p.logo(b["logo"], b["logo_kind"], (x + 10, y + 6, x + 90, y + 24)):
                    p.text(x + 12, y + 20, b["name"], 11, 800, (1, 1, 1))
                if event:
                    p.text(x + cw - 12, y + 20, event, p.fit(event, cw - 120, 10, 7, 600), 600, (1, 1, 1), "right")
                first = name.split()[0] if name else ""
                p.text(x + cw / 2, y + 82, first, p.fit(first, cw - 30, 40, 16), 800, INK, "center")
                p.text(x + cw / 2, y + 108, name, p.fit(name, cw - 30, 14, 8, 600), 600, INK, "center")
                if role:
                    p.text(x + cw / 2, y + 128, role, p.fit(role, cw - 30, 12, 7), 400, MUTED, "center")
                p.rect((x, y + ch - 6, x + cw, y + ch), fill=ACCENT)
        return doc.tobytes(garbage=3, deflate=True)
    # Folded desk cards: two per page. Each card's top half is upside down, so the name reads from both sides.
    half = H / 2
    for start in range(0, len(people), 2):
        p = Pen(doc, (W, H))
        for k, (name, role) in enumerate(people[start:start + 2]):
            y0 = k * half
            q = half / 2
            p.line((30, y0 + q), (W - 30, y0 + q), LINE, 0.6, "[3 3] 0")
            if k == 0:
                p.line((0, half), (W, half), LINE, 0.6, "[6 4] 0")
            for side, rot in ((0, 180), (1, 0)):
                top = y0 + side * q
                size = p.fit(name, W - 100, 46, 18)
                if rot == 180:
                    p.text(W / 2 + p.width(name, size, 800) / 2, top + q * 0.42, name, size, 800, INK, rotate=180)
                    if role:
                        rs = p.fit(role, W - 100, 18, 9)
                        p.text(W / 2 + p.width(role, rs) / 2, top + q * 0.42 - 34, role, rs, 400, MUTED, rotate=180)
                else:
                    p.text(W / 2, top + q * 0.55, name, size, 800, INK, "center")
                    if role:
                        p.text(W / 2, top + q * 0.55 + 30, role, p.fit(role, W - 100, 18, 9), 400, MUTED, "center")
                    p.rect((40, top + q - 22, W - 40, top + q - 18), fill=b["main"])
                    tag = " · ".join(t for t in (b["name"], event) if t)
                    if tag:
                        p.text(W / 2, top + q - 30, tag, 10, 600, MUTED, "center")
    return doc.tobytes(garbage=3, deflate=True)


# ---- Asset and stock labels (IK-160) --------------------------------------------------------------------------------
# Code 128 bar and space widths for values 0–106 (106 is Stop). Every symbol is 11 modules (Stop 13).
CODE128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 "
           "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 "
           "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 "
           "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 "
           "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 "
           "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 "
           "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split()


def code128(text: str) -> list[int]:
    """Bar and space widths (in modules) for text in Code 128 set B: printable ASCII, which any USB scanner reads."""
    if not text or any(not 32 <= ord(c) <= 126 for c in text):
        raise errors.FileMillError(400, "Label codes can use letters, numbers and common symbols only.")
    vals = [ord(c) - 32 for c in text]
    check = (104 + sum((i + 1) * v for i, v in enumerate(vals))) % 103
    return [int(w) for v in [104, *vals, check, 106] for w in CODE128[v]]


SHEETS = {  # Avery: paper, label size, columns × rows, page margins and gaps (mm)
    "L7651": {"paper": "a4", "w": 38.1, "h": 21.2, "cols": 5, "rows": 13, "left": 4.7, "top": 10.7, "gx": 2.5, "gy": 0},
    "L7160": {"paper": "a4", "w": 63.5, "h": 38.1, "cols": 3, "rows": 7, "left": 7.2, "top": 15.1, "gx": 2.5, "gy": 0},
    "5160": {"paper": "letter", "w": 66.7, "h": 25.4, "cols": 3, "rows": 10, "left": 4.8, "top": 12.7, "gx": 3.2, "gy": 0},
}


def labels(o: dict) -> bytes:
    sheet_ = SHEETS.get(o.get("sheet")) or SHEETS["5160"]
    prefix, line = _s(o.get("prefix"), 12), _s(o.get("line"), 60)
    try:
        start, count = int(o.get("start") or 1), int(o.get("count") or 1)
    except ValueError:
        raise errors.FileMillError(400, "The first number and how many must be whole numbers.")
    if not 1 <= count <= 1000 or start < 0 or start + count > 10 ** 8:
        raise errors.FileMillError(400, "Make between 1 and 1,000 labels at a time.")
    qrs = o.get("qr") if isinstance(o.get("qr"), list) else []
    W, H = PAPER[sheet_["paper"]]
    lw, lh = sheet_["w"] * MM, sheet_["h"] * MM
    per = sheet_["cols"] * sheet_["rows"]
    doc = fitz.open()
    p, ink = None, []
    for i in range(count):
        if i % per == 0:
            if p:
                p.solid(ink)
            p, ink = Pen(doc, (W, H)), []
        k = i % per
        x = sheet_["left"] * MM + (k % sheet_["cols"]) * (lw + sheet_["gx"] * MM)
        y = sheet_["top"] * MM + (k // sheet_["cols"]) * (lh + sheet_["gy"] * MM)
        code = f"{prefix}{start + i:05d}"
        pad = 2.2 * MM
        qr = qrs[i] if i < len(qrs) and isinstance(qrs[i], str) and re.fullmatch(r"[01|]{20,4000}", qrs[i]) else None
        qsize = (lh - 2 * pad) if qr else 0
        # The QR (from the browser, as rows of 0s and 1s) sits on the right; the barcode fills the rest.
        if qr:
            grid = qr.split("|")
            mod = qsize / len(grid)
            qx = x + lw - pad - qsize
            for r_, row in enumerate(grid):
                for c_, bit in enumerate(row):
                    if bit == "1":
                        ink.append((qx + c_ * mod, y + pad + r_ * mod, qx + (c_ + 1) * mod + 0.05, y + pad + (r_ + 1) * mod + 0.05))
        bars = code128(code)
        area_w = lw - 2 * pad - (qsize + pad if qr else 0)
        mod = area_w / (sum(bars) + 20)
        text_h = 7 if line else 0
        bar_top, bar_bot = y + pad, y + lh - pad - 7.5 - text_h
        bx = x + pad + 10 * mod
        for j, w in enumerate(bars):
            if j % 2 == 0:
                ink.append((bx, bar_top, bx + w * mod, bar_bot))
            bx += w * mod
        cx = x + pad + area_w / 2
        p.text(cx, bar_bot + 7.2, code, min(7.5, p.fit(code, area_w, 7.5, 4, 600)), 600, INK, "center")
        if line:
            p.text(cx, bar_bot + 7.2 + text_h, line, p.fit(line, area_w, 5.5, 3.5), 400, MUTED, "center")
    p.solid(ink)
    return doc.tobytes(garbage=3, deflate=True)


# ---- The job ----------------------------------------------------------------------------------------------------------
KINDS = {"notice": "Notice", "sheet": "Sheet", "cert": "Certificates", "cards": "Name cards", "labels": "Labels"}


def make(o: dict) -> tuple[bytes, str, str]:
    """(file bytes, extension, file name) for one Create PDF."""
    kind = o.get("kind")
    if kind == "notice":
        data, ext = notice(o), "pdf"
    elif kind == "sheet":
        data, ext = sheet(o), "pdf"
    elif kind == "cert":
        data, ext = certificates(o)
    elif kind == "cards":
        data, ext = cards(o), "pdf"
    elif kind == "labels":
        data, ext = labels(o), "pdf"
    else:
        raise errors.FileMillError(400, "That isn't something FileMill can make.")
    base = _s(o.get("title") or o.get("head") or o.get("course") or o.get("event") or KINDS[kind], 60)
    base = re.sub(r'[\\/:*?"<>|]+', "", base) or KINDS[kind]
    return data, ext, f"{base}.{ext}"


def preview(o: dict) -> tuple[bytes, int]:
    """A small picture of the first page, and how many pages (or files) there are, for the live preview."""
    data, ext, _ = make({**o, "each": False})
    doc = pymupdf_open(data)
    count = len([ln for ln in str(o.get("names") or "").splitlines() if ln.strip()]) if ext == "zip" or o.get("each") else doc.page_count
    return doc[0].get_pixmap(dpi=60).tobytes("png"), count


def pymupdf_open(data: bytes) -> fitz.Document:
    return fitz.open(stream=data, filetype="pdf")
