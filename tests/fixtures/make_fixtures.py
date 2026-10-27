"""Rebuild the committed test fixtures: `uv run python tests/fixtures/make_fixtures.py`."""
import random
from pathlib import Path

import pillow_heif
import pymupdf
from PIL import Image, ImageDraw

HERE = Path(__file__).parent


def photo(w: int, h: int, seed: int = 7) -> Image.Image:
    """A noisy gradient landscape, so it reads as a photo rather than a flat graphic."""
    rnd = random.Random(seed)
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            r, g, b = (rnd.randint(-60, 60) for _ in range(3))  # per-channel sensor grain
            if y < h * 0.55:
                px[x, y] = (110 + r + y // 4, 150 + g + y // 6, 210 + b - y // 8)
            else:
                px[x, y] = (90 + r + x // 20, 130 + g, 50 + b)
    return img


def agreement() -> None:
    """Mock 3d's agreement for the redaction browser tests: a name, a phone number, an email and an account number,
    plus a second page that is only a picture (a "scan")."""
    doc = pymupdf.open()
    page = doc.new_page(width=420, height=595)  # A5 in points
    lines = ["Equipment purchase agreement", "Buyer: Jordan Mitchell", "Phone: (402) 555-0148", "Email: jordan.m@example.com",
             "Account no. 4417 2290 8813", "Delivery to the north yard."]
    for i, line in enumerate(lines):
        page.insert_text((40, 60 + 22 * i), line, fontsize=13 if i else 15)
    scan = doc.new_page(width=420, height=595)
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 340, 100), 0)
    pix.clear_with(230)
    scan.insert_image(pymupdf.Rect(40, 40, 380, 140), pixmap=pix)
    doc.save(HERE / "agreement.pdf", garbage=3, deflate=True)
    doc.close()


def main() -> None:
    pillow_heif.register_heif_opener()

    photo(400, 300).save(HERE / "photo.heic", quality=80)

    # Stored as 300x200 landscape with EXIF orientation 6 (rotate 90 CW to view): upright it is 200x300.
    rot = Image.new("RGB", (300, 200), (200, 30, 30))
    ImageDraw.Draw(rot).rectangle([150, 0, 299, 199], fill=(30, 30, 200))
    exif = Image.Exif()
    exif[0x0112] = 6
    rot.save(HERE / "photo_rotated.jpg", quality=90, exif=exif)

    # Opaque circle touching all four edges: has alpha but nothing to trim.
    logo = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
    ImageDraw.Draw(logo).ellipse([0, 0, 199, 199], fill=(75, 63, 214, 255))
    logo.save(HERE / "logo_transparent.png")

    padded = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
    ImageDraw.Draw(padded).rectangle([50, 70, 149, 129], fill=(198, 242, 78, 255))
    padded.save(HERE / "logo_padded.png")

    frames = [Image.new("RGB", (64, 64), c) for c in [(220, 40, 40), (40, 160, 60), (50, 70, 210)]]
    for i, f in enumerate(frames):
        ImageDraw.Draw(f).rectangle([i * 16, i * 16, i * 16 + 20, i * 16 + 20], fill=(255, 255, 255))
    frames[0].save(HERE / "anim.gif", save_all=True, append_images=frames[1:], duration=200, loop=0)

    pages = [Image.new("L", (300, 400), 240), Image.new("L", (300, 400), 200)]
    for i, p in enumerate(pages):
        ImageDraw.Draw(p).text((40, 40), f"Scanned page {i + 1}", fill=20)
    pages[0].save(HERE / "scan.tiff", save_all=True, append_images=pages[1:], compression="tiff_lzw")

    doc = pymupdf.open()
    for i in range(2):
        page = doc.new_page(width=298, height=420)  # A6 in points
        page.insert_text((40, 60), f"FileMill test page {i + 1}", fontsize=14)
    doc.save(HERE / "two_pages.pdf")
    doc.close()
    agreement()

    ico = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    ImageDraw.Draw(ico).rounded_rectangle([0, 0, 63, 63], radius=18, fill=(75, 63, 214, 255))
    ico.save(HERE / "icon.ico", sizes=[(16, 16), (32, 32), (64, 64)])

    (HERE / "fake.png").write_text("This is a text file wearing a .png name.\n")

    # 9000 x 9000 = 81 MP, just over the 80 MP default. 1-bit keeps the file tiny.
    Image.new("1", (9000, 9000), 0).save(HERE / "huge_dims.png", optimize=True)

    (HERE / "empty.txt").write_bytes(b"")
    print("fixtures written to", HERE)


if __name__ == "__main__":
    main()
