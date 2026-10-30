"""Check area: "Is this email real?" (IK-124; docs/plans/check-area.md).

Reads what the mail servers already recorded (the Authentication-Results header with SPF, DKIM and DMARC results),
the real sending domain, a Reply-To that goes elsewhere, look-alike domains, a colleague's name on an outside address
(when the admin has listed the company's domains), and links whose text says one place but go to another. No DNS
lookups or other outbound calls. Takes a .eml, an Outlook .msg (with the extract-msg package) or pasted headers."""
import email
import re
from email import policy
from email.utils import getaddresses, parseaddr
from pathlib import Path

from . import errors
from .checks import verdict

FREEMAIL = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "live.co.uk", "yahoo.com", "yahoo.co.uk",
            "icloud.com", "me.com", "aol.com", "gmx.com", "gmx.net", "proton.me", "protonmail.com", "mail.com", "zoho.com", "yandex.com"}
# Brands scammers copy in the display name, and the domains that really belong to them.
BRANDS = {"microsoft": ["microsoft.com", "office.com", "microsoftonline.com", "sharepoint.com", "outlook.com", "office365.com"], "office 365": ["microsoft.com", "office.com"],
          "microsoft 365": ["microsoft.com", "office.com"], "paypal": ["paypal.com", "paypal.co.uk"], "apple": ["apple.com", "icloud.com"], "amazon": ["amazon.com", "amazon.co.uk"],
          "docusign": ["docusign.com", "docusign.net"], "dropbox": ["dropbox.com", "dropboxmail.com"], "royal mail": ["royalmail.com"], "dhl": ["dhl.com", "dhl.co.uk"],
          "hmrc": ["gov.uk"], "netflix": ["netflix.com"], "google": ["google.com"], "linkedin": ["linkedin.com"], "adobe": ["adobe.com"], "wetransfer": ["wetransfer.com"]}
TWO_PART = ("co.uk", "org.uk", "gov.uk", "ac.uk", "com.au", "co.nz", "co.za")


def base_domain(host: str) -> str:
    parts = (host or "").lower().strip(".").split(".")
    return ".".join(parts[-3:]) if len(parts) > 2 and ".".join(parts[-2:]) in TWO_PART else ".".join(parts[-2:])


def _lookalike(a: str, b: str) -> bool:
    """Is domain a a close copy of b (rn for m, 0 for o, 1 for l, one letter different)?"""
    norm = lambda d: d.replace("rn", "m").replace("0", "o").replace("1", "l").replace("vv", "w")
    if a == b:
        return False
    if norm(a) == norm(b):
        return True
    x, y = a.split(".")[0], b.split(".")[0]
    if abs(len(x) - len(y)) > 1 or min(len(x), len(y)) < 5:
        return False
    # one edit apart
    i = 0
    while i < min(len(x), len(y)) and x[i] == y[i]:
        i += 1
    return x[i + 1:] == y[i + 1:] or x[i:] == y[i + 1:] or x[i + 1:] == y[i:]


def _trusted_results(msg) -> str | None:
    """The top Authentication-Results header, if the receiving mail server plausibly added it.

    A sender can write their own "dmarc=pass" into the email. Servers add theirs on the way in, so it must either
    name a server that also appears in a Received line (Google, Postfix and most others), or, with no server name
    (Microsoft 365's style), sit above at least one Received line. A forged one sits below every Received line."""
    order = [(k.lower(), str(v)) for k, v in msg.items()]
    tops = [i for i, (k, _) in enumerate(order) if k == "authentication-results"]
    if not tops:
        return None
    i = tops[0]
    text = order[i][1].strip()
    by = {base_domain(m) for k, v in order if k == "received" for m in re.findall(r"\bby\s+([\w.-]+\.[a-z]{2,})", v, re.I)}
    sid = re.match(r"([\w.-]+\.[a-z]{2,})\s*(?:\d+\s*)?;", text, re.I)
    if sid:
        return text if base_domain(sid.group(1)) in by else None
    return text if any(k == "received" for k, _ in order[i + 1:]) else None


def _domain(value: str) -> str:
    return base_domain(value.rsplit("@", 1)[-1]) if value else ""


def _auth(msg) -> dict:
    """The sender checks the receiving mail server recorded, with the domains each one was about."""
    out = {}
    text = _trusted_results(msg)
    if text:
        text = text.lower()
        for check in ("spf", "dkim", "dmarc"):
            m = re.search(rf"\b{check}=(\w+)", text)
            if m:
                out[check] = m.group(1)
        for key, field in (("header_from", r"header\.from"), ("mailfrom", r"smtp\.mailfrom"), ("dkim_d", r"header\.d")):
            m = re.search(rf"{field}=([\w.@+-]+)", text)
            if m:
                out[key] = m.group(1)
    elif msg.get("Received-SPF") and not msg.get_all("Authentication-Results"):
        m = re.match(r"\s*(\w+)", str(msg.get("Received-SPF")).lower())
        if m:
            out["spf"] = m.group(1)
    return out


def _links(msg) -> list[tuple[str, str]]:
    """(shown text, real host) for links whose text looks like an address."""
    html = ""
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_type() == "text/html":
            try:
                html += part.get_content()
            except Exception:
                continue
    out = []
    for href, text in re.findall(r'<a\b[^>]*href="(https?://[^"]+)"[^>]*>(.*?)</a>', html, re.I | re.S):
        host = re.sub(r"^https?://", "", href).split("/")[0].split(":")[0].lower()
        out.append((re.sub(r"<[^>]+>", "", text).strip()[:80], host))
    return out


def parse(src: Path | None, headers: str, filename: str):
    if src is None:
        text = (headers or "").replace("\r\n", "\n").strip()
        if not re.search(r"^(from|received|authentication-results):", text, re.I | re.M):
            raise errors.FileMillError(400, "That doesn't look like email headers. In Outlook: open the email, File → Properties, and copy “Internet headers”.")
        return email.message_from_string(text + "\n\n", policy=policy.default)
    data = src.read_bytes()
    if data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" or filename.lower().endswith(".msg"):
        try:
            import extract_msg
        except ImportError:
            raise errors.FileMillError(415, "Outlook .msg files need one more part that IT hasn't added yet. In Outlook, use File → Save As → .eml, or paste the headers instead.")
        m = extract_msg.openMsg(str(src))
        try:
            raw = (m.header.as_string() if m.header is not None else "") + "\n\n"
            msg = email.message_from_string(raw, policy=policy.default)
            if m.htmlBody:
                body = m.htmlBody.decode("utf-8", "replace") if isinstance(m.htmlBody, bytes) else m.htmlBody
                msg.set_content(body, subtype="html") if not msg.is_multipart() else None
            return msg
        finally:
            m.close()
    return email.message_from_bytes(data, policy=policy.default)


def check_email(src: Path | None, headers: str, filename: str, company: list[str]) -> dict:
    msg = parse(src, headers, filename)
    name, addr = parseaddr(str(msg.get("From") or ""))
    if not addr or "@" not in addr:
        raise errors.FileMillError(422, "FileMill couldn't find who sent this email. Try the .eml file, or all of the headers.")
    dom = addr.split("@")[1].lower()
    base = base_domain(dom)
    subject = f"From: {name} <{addr}>" if name else f"From: {addr}"
    auth = _auth(msg)
    company = [c.lower() for c in company]
    reply = [a for _, a in getaddresses([str(x) for x in (msg.get_all("Reply-To") or [])]) if "@" in a]
    reply_base = base_domain(reply[0].split("@")[1]) if reply else ""
    bad, warn = [], []
    # Sender checks recorded by the mail servers.
    if auth.get("dmarc") == "fail" or (auth.get("spf") in ("fail", "softfail") and auth.get("dkim") in (None, "fail", "none")):
        bad.append(f"It failed the sender check: {dom} didn’t really send it")
    # A brand in the name, sent from somewhere else.
    for brand, real in BRANDS.items():
        if re.search(rf"\b{re.escape(brand)}\b", name, re.I) and not any(dom == r or dom.endswith("." + r) for r in real):
            bad.append(f"It says “{name}” but came from {base}, which isn’t {brand.title()}")
            break
    # Look-alike of the company or a brand.
    for real in company + [d for ds in BRANDS.values() for d in ds]:
        if _lookalike(base, real):
            bad.append(f"{base} is a look-alike of {real}")
            break
    # A colleague's name on a personal address.
    if company and base in FREEMAIL and name and len(name.split()) >= 2:
        warn.append(f"The name is a person’s, but the address is a personal {base} account, not @{company[0]}")
    if reply_base and reply_base != base:
        warn.append(f"Replies would go to {reply_base}, not {base}")
    for shown, host in _links(msg):
        m = re.search(r"([a-z0-9-]+\.)+[a-z]{2,}", shown.lower())
        if m and base_domain(m.group(0)) != base_domain(host):
            bad.append(f"A link shows {m.group(0)} but goes to {base_domain(host)}")
            break
        if re.search(r"\b(sign ?in|log ?in|verify|review document|view document|open)\b", shown, re.I) and base_domain(host) not in (base, *company) and any(base_domain(host) != r and _lookalike(base_domain(host), r) for r in [d for ds in BRANDS.values() for d in ds]):
            bad.append(f"The “{shown}” button goes to a look-alike page ({base_domain(host)})")
            break
    # A pass only counts for the domain in From: DMARC checks that itself; SPF and DKIM pass for whichever domain they
    # name, which a scammer can make their own.
    aligned = lambda key: not auth.get(key) or _domain(auth[key]) == base
    passed = (auth.get("dmarc") == "pass" and aligned("header_from")) or (
        auth.get("spf") == "pass" and auth.get("dkim") == "pass" and auth.get("mailfrom") and auth.get("dkim_d") and aligned("mailfrom") and aligned("dkim_d"))
    if bad:
        return verdict("dont", "Don’t trust it", f"{bad[0]}.", bad + warn, "Report to IT") | {"subject": subject}
    if warn:
        return verdict("careful", "Be careful", f"{warn[0]}.", warn + ([f"It passed the sender checks for {dom}"] if passed else []),
                       "Check with them another way, not by replying") | {"subject": subject}
    if passed:
        inside = base in company
        return verdict("safe", "Really from " + dom, f"It passed the sender checks for {dom}{', your own company' if inside else ''}. That proves who sent it, not that every link in it is harmless.",
                       [f"The sending server is allowed to send for {base}" if auth.get("spf") == "pass" else "The sender check (DMARC) passed",
                        "Nothing in it was changed on the way" if auth.get("dkim") == "pass" else "It matches the sender’s published rules", "Replies go back to the same sender"], "Check another email") | {"subject": subject}
    return verdict("careful", "Can’t tell", "The mail servers didn’t record their sender checks, so FileMill can’t confirm who sent it.",
                   ["No sender check results in the headers", f"It says it’s from {dom}", "Forward it to IT if it asks you to do anything"], "Report to IT") | {"subject": subject}
