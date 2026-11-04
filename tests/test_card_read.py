"""Business card to a contact (IK-155): sorting what the reader found into contact fields."""
from app import card_read, ocr
from app.card_read import Line, fields, tsv_lines


def L(text, conf=95, h=30, top=0):
    return Line(text, conf, h, top)


def test_a_uk_card_with_a_letter_in_the_phone_number():
    out = fields([L("HARBOUR JOINERY LTD", h=22, top=10), L("Dana Okafor", h=48, top=60), L("Head of Purchasing", h=24, top=120),
                  L("dana.okafor@harbourjoinery.example", top=200), L("+44 117 496 0B32", conf=60, top=230), L("14 Mill Lane, Bristol BS1 4QT", top=260)])
    f = out["fields"]
    assert (f["name"], f["role"], f["company"]) == ("Dana Okafor", "Head of Purchasing", "Harbour Joinery Ltd")
    assert f["email"] == "dana.okafor@harbourjoinery.example" and f["address"] == "14 Mill Lane, Bristol BS1 4QT"
    assert f["phone"] == "+44 117 496 0B32" and out["unsure"] == ["phone"]


def test_a_us_card_with_office_and_mobile_on_one_line():
    f = fields([L("Sam Lee", h=50), L("Senior Account Manager", h=24, top=60), L("Brightline", h=30, top=5), L("sam@brightline.com", top=100),
                L("T (555) 201-4400   M 555.867.5309", top=130), L("www.brightline.com", top=160), L("200 Market Street, Suite 400, San Francisco, CA 94105", top=190)])["fields"]
    assert (f["phone"], f["mobile"], f["web"], f["company"]) == ("(555) 201-4400", "555.867.5309", "www.brightline.com", "Brightline")
    assert f["address"].startswith("200 Market Street")


def test_tesseract_tsv_is_grouped_into_lines_with_the_least_sure_word():
    head = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext"
    rows = ["5\t1\t1\t1\t1\t1\t10\t20\t50\t40\t96\tDana", "5\t1\t1\t1\t1\t2\t70\t20\t60\t40\t71\tOkafor", "5\t1\t2\t1\t1\t1\t10\t90\t90\t20\t93\tsales@x.com"]
    lines = tsv_lines("\n".join([head, *rows]))
    assert [(ln.text, ln.conf, ln.height) for ln in lines] == [("Dana Okafor", 71.0, 40), ("sales@x.com", 93.0, 20)]
    assert fields(lines)["unsure"] == ["name"]  # 71 is under the line for sure


def test_without_text_recognition_the_server_says_so(client, monkeypatch):
    monkeypatch.setattr(ocr, "available", lambda: False)
    r = client.post("/api/create/card", files={"file": ("card.jpg", b"\xff\xd8\xff\xe0" + b"0" * 100)})
    assert r.status_code == 503 and "isn't set up" in r.json()["detail"]
    assert card_read.FIELDS[0] == ("name", "Name")


def test_an_email_the_reader_split_with_a_space_is_joined_and_marked():
    out = fields([L("Dana Okafor", h=48), L("dana.okafor@ha rbourjoinery.com", top=40), L("www.harbourjoinery.com", top=80)])
    assert (out["fields"]["email"], out["fields"]["web"]) == ("dana.okafor@harbourjoinery.com", "www.harbourjoinery.com")
    assert out["unsure"] == ["email"]
