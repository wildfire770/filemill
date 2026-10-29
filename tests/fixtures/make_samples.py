"""Rebuild the "Try a sample" files (mock "FileMill App Moments" §6): `uv run python tests/fixtures/make_samples.py`.

Made-up files, safe to play with: a garden photo from an iPhone (HEIC), a scanned letter (a PDF that is only a
picture) and a six-page tenancy agreement to sign. Names and addresses are invented."""
import random
from pathlib import Path

import pillow_heif
import pymupdf
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parents[2] / "web" / "samples"


def garden() -> None:
    """A soft sky, a lawn and a wooden fence, with a little grain so it compresses like a real photo."""
    w, h = 1600, 1200
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=(int(120 + 90 * t), int(170 + 50 * t), int(235 - 20 * t)) if t < .5
               else (int(70 + 40 * t), int(120 + 30 * t), int(50 + 10 * t)))
    for i, x in enumerate(range(-40, w + 80, 120)):
        top = 470 + (i % 3) * 8
        d.rectangle([x, top, x + 96, 900], fill=(150 + i % 4 * 6, 105, 62), outline=(110, 74, 40), width=4)
        d.polygon([(x, top), (x + 48, top - 40), (x + 96, top)], fill=(150 + i % 4 * 6, 105, 62))
    d.rectangle([0, 560, w, 590], fill=(120, 82, 46))
    d.rectangle([0, 790, w, 820], fill=(120, 82, 46))
    d.ellipse([1240, 120, 1400, 280], fill=(255, 236, 170))
    rnd = random.Random(3)
    noise = Image.effect_noise((w, h), 18).convert("RGB")
    img = Image.blend(img, noise, .06).filter(ImageFilter.GaussianBlur(.6))
    for _ in range(2500):
        x, y = rnd.randrange(w), rnd.randrange(920, h)
        d2 = ImageDraw.Draw(img)
        d2.line([(x, y), (x + rnd.randint(-3, 3), y - rnd.randint(6, 16))], fill=(60, 110 + rnd.randint(0, 40), 40), width=2)
    pillow_heif.register_heif_opener()
    img.save(HERE / "Garden fence.heic", quality=70)


def letter() -> None:
    """A one-page council letter, printed and scanned: the PDF holds only a slightly grey, slightly turned picture."""
    src = pymupdf.open()
    page = src.new_page(width=595, height=842)
    lines = [
        (60, 90, "Northfield Borough Council", 16), (60, 112, "Housing Services · 12 Market Street · Northfield NF1 2AB", 9),
        (380, 170, "14 October 2026", 10), (60, 210, "Ms A. Example", 11), (60, 226, "Flat 3, 8 Elm Road", 11), (60, 242, "Northfield NF4 7QT", 11),
        (60, 300, "Re: Annual gas safety check", 12),
        (60, 330, "Dear Ms Example,", 11),
        (60, 356, "Your annual gas safety check is due. An engineer will visit on", 11),
        (60, 372, "Tuesday 4 November 2026 between 8am and 1pm.", 11),
        (60, 398, "If this time does not suit you, please call 01632 960 123 to", 11),
        (60, 414, "rearrange. Your reference is GS-48213.", 11),
        (60, 450, "Yours sincerely,", 11), (60, 500, "Jordan Lee", 11), (60, 516, "Repairs Team", 11),
    ]
    for x, y, text, size in lines:
        page.insert_text((x, y), text, fontsize=size)
    pix = page.get_pixmap(dpi=150, colorspace=pymupdf.csGRAY)
    img = Image.frombytes("L", (pix.width, pix.height), pix.samples).rotate(-0.8, fillcolor=245, resample=Image.BICUBIC)
    img = Image.blend(img, Image.effect_noise(img.size, 12), .05)
    out = pymupdf.open()
    p = out.new_page(width=595, height=842)
    import io
    buf = io.BytesIO(); img.save(buf, "JPEG", quality=70)
    p.insert_image(p.rect, stream=buf.getvalue())
    out.save(HERE / "Letter from council.pdf", garbage=4, deflate=True)


def agreement() -> None:
    """A six-page tenancy agreement with a signature page at the end."""
    doc = pymupdf.open()
    body = ("This agreement is made between the landlord and the tenant named below. The tenant agrees to pay the rent on "
            "the first day of each month, to keep the property clean and in good repair, and to report any damage promptly. ") * 3
    for n in range(1, 7):
        page = doc.new_page(width=595, height=842)
        page.insert_text((60, 70), "Assured Shorthold Tenancy Agreement", fontsize=15)
        page.insert_text((60, 90), f"Flat 3, 8 Elm Road, Northfield · Page {n} of 6", fontsize=9)
        if n < 6:
            page.insert_textbox(pymupdf.Rect(60, 120, 535, 780), f"{n}. Terms\n\n" + body * 2, fontsize=10.5)
        else:
            page.insert_textbox(pymupdf.Rect(60, 120, 535, 300), "6. Signatures\n\nBy signing below, both parties agree to the terms of this agreement.", fontsize=10.5)
            for y, who in ((380, "Landlord: Northfield Housing"), (520, "Tenant: A. Example")):
                page.draw_line((60, y), (320, y), color=(.4, .4, .4), width=.8)
                page.insert_text((60, y + 16), who, fontsize=10)
                page.draw_line((380, y), (535, y), color=(.4, .4, .4), width=.8)
                page.insert_text((380, y + 16), "Date", fontsize=10)
    doc.set_metadata({"title": "Tenancy agreement (sample)", "author": "FileMill sample"})
    doc.save(HERE / "Tenancy agreement.pdf", garbage=4, deflate=True)


if __name__ == "__main__":
    garden(); letter(); agreement()
    for f in sorted(HERE.glob("*.*")):
        if f.suffix != ".py":
            print(f.name, f.stat().st_size // 1024, "KB")
