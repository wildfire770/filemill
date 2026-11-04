"""Business card to a contact (IK-155, docs/plans/create-ideas.md batch 4).

A photo of a card is read with Tesseract (word by word, with how sure it is and how big each word is), then sorted into
contact fields with plain rules: email, website and phone numbers by their shape, the company by its suffix or the email
domain, the role by job words, and the name as the biggest plain line. Anything the reader wasn't sure of is marked for
the person to check, as is a phone number with a letter among its digits (a B read for an 8). The photo is deleted with
the job; the fields go back to the browser, which makes the .vcf."""
import re
from dataclasses import dataclass
from pathlib import Path

from . import errors, imaging
from .ocr import _run

FIELDS = (("name", "Name"), ("role", "Role"), ("company", "Company"), ("email", "Email"), ("phone", "Phone"), ("mobile", "Mobile"),
          ("web", "Website"), ("address", "Address"))
SURE = 75  # Tesseract's confidence (0–100) under which a word is marked for checking
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", re.I)
WEB = re.compile(r"(?<![@\w.])(?:https?://)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|co|uk|us|io|biz|info|eu|de|fr|ie|ca|au|nz)(?:\.[a-z]{2})?(?:/\S*)?", re.I)
# Digits, plus the letters a reader confuses with them (O for 0, l and I for 1, B for 8, S for 5).
PHONE = re.compile(r"\+?\(?[\dOolIBS][\dOolIBS ()./-]{5,}[\dOolIBS]")
MOBILE_LABEL = re.compile(r"^\s*(m|mob|mobile|cell|c)\b\.?\s*[:.]?", re.I)
PHONE_LABEL = re.compile(r"^\s*(t|tel|telephone|phone|p|office|o|direct|d|dd|main|fax|f)\b\.?\s*[:.]?", re.I)
COMPANY = re.compile(r"\b(ltd|limited|llc|l\.l\.c|inc|incorporated|corp|corporation|group|gmbh|plc|llp|co\.|company|holdings|partners|associates|& sons|studio|agency|solutions|services)\b", re.I)
ROLE = re.compile(r"\b(manager|director|head|chief|officer|ceo|cfo|cto|coo|founder|owner|partner|president|vice|vp|lead|engineer|consultant|specialist|"
                  r"advisor|adviser|executive|assistant|coordinator|administrator|analyst|designer|developer|accountant|buyer|purchasing|sales|"
                  r"marketing|account|operations|procurement|representative|associate|architect|surveyor|nurse|doctor|solicitor|attorney|lawyer)\b", re.I)
ADDRESS = re.compile(r"\b(street|st\.?|road|rd\.?|avenue|ave\.?|lane|ln\.?|drive|dr\.?|way|court|ct\.?|place|pl\.?|suite|ste\.?|floor|unit|house|park|"
                     r"boulevard|blvd\.?|square|sq\.?)\b|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b|\b\d{5}(?:-\d{4})?\b", re.I)


@dataclass
class Line:
    text: str
    conf: float  # the least sure word in the line
    height: float  # how tall its words are, roughly the font size
    top: float


def tsv_lines(tsv: str) -> list[Line]:
    """Tesseract's TSV output grouped into lines of words."""
    rows: dict[tuple, list] = {}
    for row in tsv.splitlines()[1:]:
        c = row.split("\t")
        if len(c) < 12 or c[0] != "5" or not c[11].strip():
            continue
        try:
            key, conf, top, h = (int(c[2]), int(c[3]), int(c[4])), float(c[10]), int(c[7]), int(c[9])
        except ValueError:
            continue
        rows.setdefault(key, []).append((int(c[6]), c[11].strip(), conf, top, h))
    out = []
    for words in rows.values():
        words.sort()
        confs = [w[2] for w in words if w[2] >= 0]
        out.append(Line(" ".join(w[1] for w in words), min(confs) if confs else 0, sorted(w[4] for w in words)[len(words) // 2], min(w[3] for w in words)))
    return sorted(out, key=lambda ln: ln.top)


def _join_email(t: str) -> tuple[str, bool]:
    """The reader often puts a space inside an email ("dana.okafor@ha rbourjoinery.com"). Join the pieces after the @
    until they make an address; (line, whether anything was joined)."""
    words = t.split(" ")
    for i, w in enumerate(words):
        if "@" not in w:
            continue
        start = i - 1 if i and re.search(r"[._-]$", words[i - 1]) else i
        j = i
        while not re.search(r"@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\.?$", "".join(words[start:j + 1]), re.I) and j + 1 < len(words) and j - i < 3:
            j += 1
        joined = "".join(words[start:j + 1])
        if (start, j) != (i, i) and EMAIL.fullmatch(joined.rstrip(".")):
            return " ".join(words[:start] + [joined] + words[j + 1:]), True
        break
    return t, False


def _digits(s: str) -> int:
    return len(re.findall(r"[\dOolIBS]", s))


def fields(lines: list[Line]) -> dict:
    """{fields: {key: value}, unsure: [keys], other: [lines that fit nowhere]}."""
    got: dict[str, str] = {}
    unsure: set[str] = set()
    rest: list[Line] = []

    def put(key: str, value: str, line: Line, extra_unsure: bool = False) -> None:
        if key in got or not value.strip():
            return
        got[key] = value.strip(" ,;|·")
        if line.conf < SURE or extra_unsure:
            unsure.add(key)

    for ln in lines:
        t, repaired = _join_email(ln.text)
        used = False
        for m in EMAIL.finditer(t):
            put("email", m.group(0).rstrip("."), ln, repaired)
            t = t.replace(m.group(0), " ")
            used = True
        for m in WEB.finditer(t):
            if "@" not in m.group(0):
                put("web", m.group(0).rstrip("."), ln)
                t = t.replace(m.group(0), " ")
                used = True
        # A line can hold "T 0117 496 0832  M 07700 900123": split on the labels.
        for part in re.split(r"(?=\b(?:t|tel|m|mob|mobile|cell|p|phone|d|direct)\b\.?\s*[:.]?\s*[+(\d])", t, flags=re.I):
            m = PHONE.search(part)
            if m and _digits(m.group(0)) >= 7:
                num = m.group(0).strip()
                odd = bool(re.search(r"[OolIBS]", num))  # a letter where a digit should be
                put("mobile" if MOBILE_LABEL.match(part) or ("phone" in got and "mobile" not in got and not PHONE_LABEL.match(part)) else "phone", num, ln, odd)
                t = t.replace(m.group(0), " ")
                used = True
        t = re.sub(r"\s+", " ", re.sub(r"^\s*(e|email|w|web|t|tel|m|mob|p)\b\.?\s*[:.]?", "", t, flags=re.I)).strip(" ,;|·")
        if len(re.sub(r"\W", "", t)) >= 2 and not (used and len(t) < 4):
            rest.append(Line(t, ln.conf, ln.height, ln.top))

    domain = re.sub(r"^.*@", "", got.get("email", "")).split(".")[0].lower()
    leftover = []
    for ln in rest:
        squashed = re.sub(r"[^a-z]", "", ln.text.lower())
        if "company" not in got and (COMPANY.search(ln.text) or (len(domain) >= 4 and domain in squashed)):
            put("company", ln.text, ln)
        elif ADDRESS.search(ln.text) and re.search(r"\d", ln.text):
            got["address"] = f"{got['address']}, {ln.text}" if "address" in got else ln.text
            if ln.conf < SURE:
                unsure.add("address")
        else:
            leftover.append(ln)
    # The name: the biggest line of two to four plain words (letters, hyphens, apostrophes, dots).
    plain = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’.-]*(?: [A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’.-]*){1,3}$")
    names = [ln for ln in leftover if plain.match(ln.text) and not ROLE.search(ln.text)]
    if names:
        best = max(names, key=lambda ln: ln.height)
        put("name", best.text, best)
        leftover.remove(best)
    for ln in list(leftover):
        if "role" not in got and ROLE.search(ln.text):
            put("role", ln.text, ln)
            leftover.remove(ln)
    if "company" not in got:
        caps = [ln for ln in leftover if ln.text.isupper() and len(ln.text) > 3]
        if caps:
            put("company", caps[0].text.title(), caps[0])
            leftover.remove(caps[0])
    for k in ("name", "company", "role"):  # printed in capitals on the card; a contact reads better in normal case
        if got.get(k, "").isupper() and len(got[k]) > 3:
            got[k] = re.sub(r"\b(Ltd|Llc|Inc|Plc|Llp|Gmbh)\b", lambda m: {"Llc": "LLC", "Plc": "PLC", "Llp": "LLP", "Gmbh": "GmbH"}.get(m.group(1), m.group(1)), got[k].title())
    return {"fields": {k: got.get(k, "") for k, _ in FIELDS}, "unsure": [k for k, _ in FIELDS if k in unsure], "other": [ln.text for ln in leftover][:6]}


def read(src: Path, kind, filename: str, lang: str, settings, job: Path) -> dict:
    """Read one card photo. Upright, grey and at least 2000 pixels across, which suits Tesseract."""
    if kind.family != "image":
        raise errors.FileMillError(415, "Take a photo of the card (JPG, PNG or an iPhone photo).")
    imaging.check_engine(kind)
    im = imaging.upright(imaging.open_image(src, kind, settings)).convert("L")
    if max(im.size) < 2000:
        k = 2000 / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)))
    path = job / "card.png"
    im.save(path)
    r = _run(["tesseract", str(path), "stdout", "-l", lang, "--psm", "11", "tsv"], timeout=120)
    if r.returncode != 0:
        raise errors.FileMillError(422, "FileMill couldn't read this card. Try a sharper photo, straight on, in good light.", "ocr_failed")
    out = fields(tsv_lines(r.stdout))
    if not any(out["fields"].values()):
        raise errors.FileMillError(422, "No words were found on the card. Try a sharper photo, straight on, in good light.", "no_text")
    return out
