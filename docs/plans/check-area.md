# Plan: the Check area (mock "FileMill Check and Fix")

2026-10-29. The last of the redesign mocks. A fourth area, **Check**, for the questions staff otherwise send to IT.
Every check ends in the same **verdict card**: a colour + icon shape + words that agree (circle / triangle /
octagon), one line of reason, up to three reasons folded under "Why?", and one next-step button.

## What the mock asks for, and what's realistic

| Tile (mock) | Idea | Where it runs | What it can really check | Size |
| --- | --- | --- | --- | --- |
| Is this message a scam? | IK-132 | Browser (rules) | Paste a text, WhatsApp, Teams or email body. Rules for the costly patterns: change of bank details, urgency, gift cards, "send me the code", fake delivery fees, login-to-keep-your-mailbox, links whose text and address differ, look-alike domains. Rules, not AI; the text never leaves the browser. | M |
| Is this email real? | IK-124 | Server | Drop a .eml (or .msg, see decision 4) or paste the headers. Reads what the mail servers already recorded: SPF / DKIM / DMARC results in `Authentication-Results`, the real sending domain, a Reply-To that differs, look-alike domains, a colleague's name on an outside address (needs the company's own domains, an admin setting). No DNS or outbound calls. | M |
| Check a link or file | IK-012 | Server | **Link:** look-alike and punycode domains, raw IP addresses, shorteners, `http`, odd ports, a known brand on the wrong domain; optional locally mirrored phishing lists later. **File:** ClamAV (already running), a hidden real extension (`Statement.pdf.exe`), programs and scripts, Office files with macros, archives with programs inside, password-protected archives. Nothing is fetched from the internet. | M |
| Why won't this file open? | IK-135 | Server | Empty file, download cut short (ZIP/PDF/Office end missing), wrong extension (it's really a ZIP or a PDF), password-protected, Apple Pages/Numbers/Keynote, damaged PDF. Fixes FileMill can do: repair a damaged PDF, save the pages that can be read, rename to the right extension, hand off to Convert. | M |
| Check a document before sending | IK-126 | Server | Word / Excel / PowerPoint / PDF / photos: comments, tracked changes, hidden sheets, rows and columns, speaker notes, author and company in the file details, embedded files, PDF annotations and attachments, photo location. **Clean copy:** Word comments, tracked changes (accepted) and details; PDF details, annotations and attachments; photo location. Hidden Excel sheets: reported first, removed in a later step. | L |
| About my computer | IK-138 | Browser | Browser and version, system, screen, time zone, language, cookies, the address FileMill sees, signed-in name, with **Copy details for IT**. See conflict 2. | S |

Shared pieces: the Check page (tiles as questions, `#check`, Alt+3; Create moves to Alt+4), the verdict card, "Report to IT"
(decision 3), and an admin switch per check like every other tool.

## Conflicts with the mock

1. **"Safe" on links and files.** The Security proposal for checking links and files ([proposals/suspicious-check.md](../proposals/suspicious-check.md))
   says FileMill must never show "Safe", "Clean" or a green badge for a link or file, because no check proves that.
   The mock shows "Safe to open". Proposal: for **links and files** the green card says **"No known problems found"** and
   its reason ends "This doesn't prove it's safe". The other checks (a document before sending, why a file won't open,
   about my computer) can say "Safe to send" / "Fine", because there they describe facts, not threats.
2. **About my computer.** The mock shows Windows updates, free disk space and backups. A web page can't see those; it
   would need software installed on each PC. FileMill can show what the browser knows (IK-138). Updates, disk and
   backups would be a separate, much bigger project (an agent, or reading from the company's device management).

## Order (each step is a save point with tests)

1. **Check page + verdict card + Report to IT** (shell, tiles, admin switches). S
2. **Is this message a scam?** (browser only). M
3. **Why won't this file open?** (server diagnosis + PDF repair / page rescue / rename). M
4. **Check a document before sending** (inspect + clean copy). L
5. **Is this email real?** (.eml + pasted headers; .msg if decision 4 says yes; company domains setting). M
6. **Check a link or file** (heuristics + ClamAV; wording per conflict 1). M

The signature moments in the mock's section 3 (smart drop zone, Undo, Try a sample, shortcuts) are already built;
"your file travels to its result" (IK-143) can follow later.

## Decisions (maintainer, 2026-10-29)

1. Links and files: **"No known problems found"**, reason ending "This doesn't prove it's safe".
2. About my computer: **left out for now**, a Coming later tile.
3. Report to IT: **logged in FileMill** (Admin page), no email.
4. .msg: **yes**, the maintainer adds `extract-msg`.

## Questions asked

1. Wording for links and files: "No known problems found" (recommended, matches the Security proposal) or the mock's "Safe to open"?
2. About my computer: browser-only facts now (recommended), with updates / disk / backups left for later?
3. Report to IT: an email to an address the admin sets, with the evidence filled in (recommended, works everywhere), or something else (a ticket system's address works the same way)?
4. Outlook .msg files (what you get dragging an email out of Outlook) need one new package, `extract-msg`: add it (you run `uv add extract-msg`), or start with .eml and pasted headers only?

Note on 4: `extract-msg` is GPL-3.0, which is compatible with FileMill's AGPL-3.0, and it's only needed for .msg.
