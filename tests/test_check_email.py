"""Check area: "Is this email real?" (IK-124). Reads what the mail servers recorded; no outbound calls."""
from app.admin_settings import AdminSettings  # noqa: F401  (the store the endpoint reads company domains from)


def eml(frm: str, auth: str = "", reply: str = "", html: str = "") -> bytes:
    head = f"From: {frm}\r\nTo: you@northfield.co.uk\r\nSubject: Hello\r\n"
    if auth:  # added by our mail server on the way in, so a Received line names it
        head = f"Authentication-Results: mx.northfield.co.uk; {auth}\r\nReceived: from mail.sender.example by mx.northfield.co.uk\r\n" + head
    if reply:
        head += f"Reply-To: {reply}\r\n"
    body = html or "Hi"
    head += "MIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n" if html else ""
    return (head + "\r\n" + body).encode()


def post(client, data=None, headers=""):
    if data is not None:
        r = client.post("/api/check/email", files={"file": ("mail.eml", data)})
    else:
        r = client.post("/api/check/email", data={"headers": headers})
    assert r.status_code == 200, r.text
    return r.json()


def test_a_real_email_passes_the_sender_checks(client):
    v = post(client, eml("HMRC <noreply@tax.service.gov.uk>", "spf=pass smtp.mailfrom=tax.service.gov.uk; dkim=pass header.d=gov.uk; dmarc=pass header.from=tax.service.gov.uk"))
    assert (v["tone"], v["label"]) == ("safe", "Really from tax.service.gov.uk")
    assert "not that every link in it is harmless" in v["reason"]


def test_a_fake_microsoft_email(client):
    v = post(client, eml("Microsoft 365 <alert@secure-o365.net>", "spf=pass; dkim=none; dmarc=none",
                         html='<p>Your password expires.</p><a href="https://secure-o365.net/login">Sign in</a>'))
    assert (v["tone"], v["label"]) == ("dont", "Don’t trust it")
    assert "isn’t Microsoft" in v["reason"]


def test_failing_dmarc_and_a_reply_to_elsewhere(client):
    v = post(client, eml("Brightline Accounts <accounts@brightline.co.uk>", "spf=fail; dkim=fail; dmarc=fail header.from=brightline.co.uk"))
    assert v["tone"] == "dont" and "failed the sender check" in v["reason"]
    v = post(client, eml("Brightline Accounts <accounts@brightline.co.uk>", "spf=pass; dkim=pass; dmarc=pass", reply="pay@brightline-billing.com"))
    assert (v["tone"], v["reason"]) == ("careful", "Replies would go to brightline-billing.com, not brightline.co.uk.")


def test_a_link_that_says_one_place_and_goes_to_another(client):
    v = post(client, eml("Dropbox <no-reply@dropbox.com>", "dmarc=pass", html='<a href="https://dropbox-share.top/x">www.dropbox.com/s/site-plans.pdf</a>'))
    assert v["tone"] == "dont" and "shows www.dropbox.com but goes to dropbox-share.top" in v["reason"]


def test_pasted_headers_and_no_results(client):
    v = post(client, headers="From: Sam <sam@example.org>\nSubject: lunch\n")
    assert (v["tone"], v["label"]) == ("careful", "Can’t tell")
    r = client.post("/api/check/email", data={"headers": "hello there"})
    assert r.status_code == 400 and "doesn't look like email headers" in r.json()["detail"]


def test_a_colleague_on_gmail_when_the_company_domains_are_set(tmp_path):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
    s = Settings(tmp=tmp_path / "w", data_dir=tmp_path / "d", auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")
    with TestClient(create_app(s)) as c:
        assert c.post("/api/auth/login", json={"username": "Ada", "password": "admin-2026"}).status_code == 200
        assert c.post("/api/admin/settings", json={"company_domains": "northfield.co.uk, @nf-housing.org"}).status_code == 200
        assert c.get("/api/admin/settings").json()["values"]["company_domains"] == ["northfield.co.uk", "nf-housing.org"]
        v = c.post("/api/check/email", files={"file": ("m.eml", eml("Sarah Patel <sarah.patel.acc@gmail.com>", "spf=pass; dkim=pass; dmarc=pass"))}).json()
        assert v["tone"] == "careful" and "personal gmail.com account, not @northfield.co.uk" in v["reason"]
        v = c.post("/api/check/email", files={"file": ("m.eml", eml("IT <it@northfie1d.co.uk>", "dmarc=none"))}).json()
        assert v["tone"] == "dont" and "look-alike of northfield.co.uk" in v["reason"]


def test_a_pass_for_the_scammers_own_domain_does_not_count(client):
    # SPF and DKIM pass, but for evil.example; From shows brightline.co.uk, which has no DMARC.
    v = post(client, eml("CEO <ceo@brightline.co.uk>", "spf=pass smtp.mailfrom=evil.example; dkim=pass header.d=evil.example; dmarc=none"))
    assert v["label"] != "Really from brightline.co.uk" and v["tone"] != "safe"
    v = post(client, eml("CEO <ceo@brightline.co.uk>", "spf=pass smtp.mailfrom=bounce@brightline.co.uk; dkim=pass header.d=brightline.co.uk; dmarc=none"))
    assert v["label"] == "Really from brightline.co.uk"


def test_results_the_sender_wrote_themselves_are_ignored(client):
    forged = ("Received: by mx.northfield.co.uk\r\nReceived: from evil-host by relay.evil.example\r\n"
              "Authentication-Results: spf=pass; dkim=pass; dmarc=pass header.from=brightline.co.uk\r\n"
              "From: Accounts <accounts@brightline.co.uk>\r\nSubject: hi\r\n\r\nhi").encode()
    assert (post(client, forged)["tone"], post(client, forged)["label"]) == ("careful", "Can’t tell")
    named = forged.replace(b"Authentication-Results: spf", b"Authentication-Results: mx.made-up.example; spf")
    assert post(client, named)["label"] == "Can’t tell"
    # Microsoft 365 style (no server name), added in transit above the sender's Received line: trusted.
    m365 = ("Received: from x.outlook.com by y.outlook.com\r\nAuthentication-Results: spf=pass (sender IP is 1.2.3.4) smtp.mailfrom=brightline.co.uk; "
            "dkim=pass header.d=brightline.co.uk; dmarc=pass action=none header.from=brightline.co.uk;compauth=pass\r\n"
            "Received: from mail.brightline.co.uk by x.outlook.com\r\nFrom: Accounts <accounts@brightline.co.uk>\r\nSubject: hi\r\n\r\nhi").encode()
    assert post(client, m365)["label"] == "Really from brightline.co.uk"
