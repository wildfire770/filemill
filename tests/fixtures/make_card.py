"""Draw a sample business card photo for the card reader (IK-155): python tests/fixtures/make_card.py out.jpg.
Slightly turned and off-white, like a phone photo of a card on a desk."""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).resolve().parents[2] / "app" / "fonts"


def card(out: str) -> None:
    W, H = 1050, 600
    im = Image.new("RGB", (W, H), (251, 250, 246))
    d = ImageDraw.Draw(im)
    f = lambda w, s: ImageFont.truetype(str(FONTS / f"sora-{w}.ttf"), s)
    d.text((70, 60), "HARBOUR JOINERY LTD", font=f(600, 30), fill=(46, 43, 38))
    d.text((70, 210), "Dana Okafor", font=f(800, 64), fill=(46, 43, 38))
    d.text((70, 295), "Head of Purchasing", font=f(400, 34), fill=(70, 66, 60))
    d.text((70, 430), "dana.okafor@harbourjoinery.com", font=f(400, 30), fill=(46, 43, 38))
    d.text((70, 480), "T +44 117 496 0832", font=f(400, 30), fill=(46, 43, 38))
    d.text((70, 530), "www.harbourjoinery.com", font=f(400, 30), fill=(46, 43, 38))
    bg = Image.new("RGB", (W + 160, H + 160), (60, 60, 68))
    bg.paste(im.rotate(-1.5, expand=True, fillcolor=(60, 60, 68)), (60, 60))
    bg.save(out, quality=90)


if __name__ == "__main__":
    card(sys.argv[1] if len(sys.argv) > 1 else "card.jpg")
