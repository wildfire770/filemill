# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow semver once v1 ships. Until then, unreleased work is grouped by date, newest first.

## [Unreleased]

### 2026-11-08 (v2 mocks, FM-143)

#### Added
- **Word, Excel and PowerPoint to PDF**, or to a picture per page, with LibreOffice in the image (fonts matching Calibri, Cambria, Arial and Times included; build with `OFFICE=false` to leave it out). Password-protected documents are refused with steps to remove the password.
- **Full-screen tools** (mock "FileMill Edit v2"): Redact suggests **names, postal addresses and dates** (to confirm one by one, or "Mark all of this kind"); Crop takes an **exact size** in pixels (with a ratio lock and presets: email signature, LinkedIn banner, slide, profile photo, Open Graph); a true **100% zoom** beside Fit, with + − 0 1 keys and the zoom shown as a share of the real size; finished files are ticked in the file list; Cut out can **remove a plain background** in one click (that colour everywhere, even inside letters).
- A locked PDF is accepted when it's added (tagged "Has a password") instead of being refused where the browser can't read it.
- **Copy text, in the page** (mock "FileMill Edit v2"): the words appear in a readable panel with **Copy all**, **Save as text file** and, for PDFs, a heading and **Copy page** for each page. Words the reader wasn't sure of (under 70% confidence) are marked with a dotted underline and "?", with one line saying why. "No words found" says what to try.
- **Compress PDF when it can't reach the size** (mock "FileMill Edit v2"): instead of an error, you get the smallest copy it could make, the honest reason, what it did ("18.4 MB → 6.1 MB, 67% smaller"), **Save the 6.1 MB copy**, and **Split it into N PDFs** with the estimated size of each; the split comes back as a zip with each part's pages and size. API: `pdfcompress` with `target_kb` now returns 200 with `X-FileMill-Meta: {"missed": …}`, and takes `split`.
- **A locked PDF asks for its password** (mock "FileMill App Moments v2"): instead of "remove the password and try again", the failed job's card has a password field (show/hide), Enter tries again, and a wrong password says so plainly. The password unlocks the PDF for that one job on the server and is never stored or logged; other files in the batch finish as usual. Error replies from worker processes now keep their headers.
- **During a planned update** (mock "FileMill App Moments v2"): admins can set the update's window beside the notice (People & limits). If FileMill can't be reached in that window, staff see a calm "FileMill is being updated, back by 18:30" card (from whom, when it started) instead of an error; browser tools carry on, server tools say "Back after the update", and "FileMill is back" when it returns.
- **Admin v2:** Ctrl+K finds any setting ("holidays", "logo", "size") and takes you to it, marked; the Overview shows the installed version and when this copy dates from, with release notes, and says plainly that FileMill can't check for newer versions; Branding's short line is now the **Welcome line** (up to 90 characters) with light and dark start-screen previews; the licence estimate shows a year as well as a month; Tools & formats now lists polls, secret links and the password check so they can be switched off.
- **Check: "Is this password safe to use?"** (mock "FileMill Check and Fix v2"). Type or paste a password and the answer appears as you type: Don't use it, Be careful, or Strong, with the reasons under Why? (length, common words and names, keyboard patterns, years, letters swapped for look-alikes). It's compared with the UK NCSC's list of the 100,000 most common passwords, shipped inside FileMill; nothing is sent, saved or logged, and it never claims a password "hasn't been leaked". Reached from Create a password ("Already have one? Check a password"); "Make a stronger one" goes back.
- **Convert: keep or remove photo details** (mock "FileMill Convert v2"). Photos that record where they were taken get a "Has location" tag, and a new switch, "Keep photo details (date, camera, place)", is off for that batch, with the reason. The finished card says "Location and camera details removed". The server's convert takes `strip=1`.

### 2026-11-08

#### Added
- **Share a secret link** (FM-142), in Create beside Create a password: paste a password or note and get a link that deletes itself after a number of views or days, whichever comes first. It's encrypted in your browser and the key is only in the link, so FileMill and IT can't read it. Optional passphrase (a wrong one doesn't use up a view; five wrong tries delete it), "Ask before showing it" so Teams and Outlook link previews don't use a view, "Delete it now" for the reader, the passphrase maker built in, and a list of the links you've made showing when they were opened. Studied from Password Pusher (Apache-2.0); no code taken from it.

- **Polls: present mode.** One button turns a poll into a full-screen display for a meeting: a question at a time, the QR code and short link always in view, and results that grow as people answer. Hide results while people vote (H), move with the arrow keys, Esc to close.
- **Polls: the best date becomes a calendar invite** (.ics) in one click, and **Print or save as PDF** prints the results with the title, answer count and privacy line.
- A calendar invite can now be a whole-day event.
- **Admin → Polls & secret links:** limits for open polls per person, how long polls are kept and how long secret links last; whether guests may answer polls without signing in; and a list of every poll (never its answers) with Delete.
- **Guests can answer polls** without signing in, for visitors in a meeting room, when both an admin and the poll's maker allow it.

#### Fixed
- Poll answers saved as CSV kept the order they came in even when several arrived in the same second.

### 2026-11-07

#### Added
- **Polls and forms** (FM-141), in Create: a straw poll for business with the answers kept on the company's FileMill. Start from ten starters (quick poll, find a date, lunch vote, slot sign-up, meeting feedback, team pulse, retro, training feedback, rank the ideas, icebreaker guess) or a blank poll; add questions to make it a form. Eleven kinds of question: one or several choices (with "Other", shuffling and a limit per choice), yes / no / maybe, date and time slots with "if need be", stars or 1–10 ratings, Net Promoter Score, ranking (with ranked-choice rounds), agree / disagree statements, numbers, word clouds and written answers. Choose who sees who answered what (everyone, only you, or anonymous with a minimum before any results show), who sees the results and when, whether answers can change, when it closes, and when it's deleted. Share a short link, a QR code or a ready message for Teams; results update live, with several views per question, each saved as PNG or SVG, and all answers as CSV. "Run it again" copies a poll for next week.

### 2026-11-05

#### Changed
- Tidied for a public launch: notes written for one person now say "the maintainer", the product page no longer says the repository is private, the project description matches the README, the Docker install script defaults to `D:\Docker`, and `design/` has a README saying its prototypes are reference only with made-up data.

### 2026-11-04

#### Added
- Ready for a public launch (the repository stays private for now): a launch README with an animated tour and a quick start, CONTRIBUTING, a security policy with private reporting, a code of conduct, issue forms and a pull request template, a Tests workflow for pull requests and `main`, a social preview card, and [docs/launch.md](docs/launch.md) with the checklist. Developer detail moved to [docs/development.md](docs/development.md).

#### Fixed
- **Fair use now covers the Check and Create tools.** Their server jobs (file, document and email checks; the Create PDFs, business cards and receipts) had no per-person limit; they now share Convert and Edit's jobs at once and jobs a minute.
- **Receipt packs of phone photos were refused as too big:** the whole pack was held to the single-file upload limit. The page now shrinks each photo to 2000 px first, and a pack may be up to 10 × the upload limit.
- **Virus scanner hang-ups on Linux:** when ClamAV hung up without a reply, a small upload could be reported as "scanner down" on Linux but "too big" on Windows. Now both platforms treat any hang-up alike: "too big for the virus scanner" for files over 1 MB when the scanner still answers, otherwise "scanner down" (refused either way). Found by the first CI run.
- Sign-in and sign-up sheets: a row, slot or slot length that isn't a whole number gets a plain message instead of a server error.

#### Changed
- Documentation brought up to date with the four areas: the README (with new screenshots), configuration (the Admin page's settings, including notices, password rules, email domains, offices and holidays), architecture, API (`/api/health` fields), testing (the new test files, and checking text recognition against the Docker image), accessibility, the comparison with similar tools, and the rollout pack's staff guide. The product page's last row is now **Create**, covering its 16 tools.

### 2026-10-30

#### Added
- **Three new Create tools** (from the maintainer's “Create Ideas” and “New Ideas” mocks; plan in docs/plans/create-ideas.md), all made in the browser with nothing sent: **Write an out-of-office** (FM-128) works out the day you're back and writes the inside and outside replies for Outlook; **Make a calendar invite** (FM-129) saves an .ics file and shows the time in each office; **Fix copied text** (FM-130) tidies text copied out of a PDF and counts it against a limit.
- **Three picture tools** in Create, made in the browser: **Make a chart** (FM-131) from numbers pasted from Excel, with a chart check and a description for screen readers; **Make a timeline** (FM-132) of milestones or phases; **Meeting background** (FM-133) with your name for Teams or Zoom, and a matching profile photo. Copy, PNG or SVG, in the company colours.
- **Five Create tools that make PDFs** on the FileMill server, in Sora and the company colours, with a live preview of page 1: **Make a notice** (FM-134), **Sign-in and sign-up sheets** (FM-135), **Certificates** (FM-136, one PDF or one file each), **Name cards and badges** (FM-137) and **Asset and stock labels** (FM-138, Code 128 barcodes and an optional QR on Avery sheets). Letter or A4. Nothing is kept: the PDF goes straight back.
- **Receipts to an expense pack** (FM-140): photos of receipts are straightened and read on the server (shop, date, total); check the marked ones, then save a CSV or a PDF pack with a summary page. Receipts in another currency are flagged, not added in silently.
- **Business card to a contact** (FM-139): photos of business cards become contacts for Outlook or a phone (.vcf), or a spreadsheet. Read on the FileMill server and deleted; anything the reader wasn't sure of is marked to check first.
- The Create page groups its tools: For people, For the office, For slides and documents, Accounts, and Coming later.
- Admin page (People & limits): **your offices** (City=Time zone, for calendar invites) and **company holidays** (for out-of-office replies).
- Fourteen new ideas from the maintainer's mocks (IK-152 to IK-165) in the idea kit.

### 2026-10-29

#### Fixed
- **Is this email real?** could be fooled into "Really from …": a pass for the scammer's own domain (SPF/DKIM not aligned with From) counted, and so did sender checks the sender wrote into the email themselves. Now a pass must be for the From domain, and results count only when the receiving mail server added them; otherwise "Can't tell".
- **Check a document before sending:** the clean copy revealed hidden Word text instead of deleting it; footnotes and endnotes weren't cleaned; a PDF sticky note counted twice; cleaned photos lost their colour profile.
- **Why won't this file open?** offered to rename OpenDocument and other package files (.odt, .epub) to .zip; a web page saved as a .pdf (a download that hit a sign-in page) was called plain text; the rename fix accepted any ending.
- Admin: retyping the same company email domains no longer leaves the save bar showing a change.
- Check: moving between checks by Back/Forward no longer carries the last check's text over; a malformed SMS QR code no longer shows the wrong error.
- Scrolling on the Create or Check page no longer jumps to Edit (a leftover scroll handler from the old single-page layout).
- Removed about 10 KB of styles left over from the old three-step layout.

#### Added (from the Check mock)
- Each typed check (scam, link, email headers) offers "Try a sample", labelled, so people can see what it does without real data. "Checking…" appears only when a check takes more than 400 ms.

#### Added
- **QR codes** (FM-126, FM-127): **Create a QR code** makes a plain, permanent code for a link, the guest Wi-Fi, a contact card or text, saved as PNG or SVG, and warns while you type if the link looks wrong. **Check a QR code** reads a photo or screenshot (drop it or paste it) and says what scanning it would do: open a site (then the link check), join Wi-Fi, add a contact, start a text or a payment. Both run in the browser; nothing is sent.
- **Public demo site, product page first** (FM-119): `scripts/build_demo_site.py` (run by the Pages workflow) puts the product page at the root and the browser-mode app at `/app/`. The product page now covers the four areas, the Check questions and Create a password, and "Check a link or file" works in the browser demo for links.
- **Check a link or file** (Check, IK-012), the last check from the mock: paste a link (checked in the browser and never opened) or drop a file (virus-scanned, then read on the server). Flags look-alike, punycode, bare-number, shortened and `@`-trick links, plain http, a brand on the wrong domain; programs pretending to be documents (`Statement.pdf.exe`), programs and scripts, web-page attachments with a sign-in form, Office macros, PDFs that run things, and archives with programs inside or a password. The best answer is a grey "No known problems found … This doesn't prove it's safe", never a green Safe.
- **Is this email real?** (Check, IK-124): drop an email saved from Outlook (.msg, or .eml) or paste its headers. FileMill reads the sender checks your mail server already did (SPF, DKIM, DMARC) and looks for a brand name on the wrong address, look-alike domains, replies that go somewhere else, links that say one place and go to another, and (when admins list the company's email domains on the Admin page) a colleague's name on a personal address. One verdict: Really from …, Be careful, Don't trust it, or Can't tell. No outbound calls.
- **Check a document before sending** (Check, IK-126): drop a Word, Excel, PowerPoint or PDF file, or a photo, and see what the reader would find: comments, tracked changes, hidden text, hidden sheets, rows and slides, speaker notes, names in the file details, embedded or attached files, PDF comments, photo location. Then a clean copy: Word comments out and tracked changes accepted, names cleared; PDF comments, attachments and details removed; photo location and camera details removed. Hidden Excel sheets are reported (delete them in Excel).
- **Why won't this file open?** (Check, IK-135): drop any file and FileMill says what's really wrong (empty, cut short, the wrong ending, a password, an Apple Pages/Numbers/Keynote file, an iPhone photo, a damaged PDF, a program pretending to be a document) and fixes what it can: a repaired PDF, a copy with the right ending, or a JPG. Virus-scanned first; malware gets a calm "Don't open it".
- **Check area and "Is this message a scam?"** (from the Claude Design mock): a fourth tab (Alt+3; Create moves to Alt+4) for the questions staff otherwise send to IT. Paste a text, WhatsApp, Teams or email message and get one verdict card: No warning signs found, Be careful or Don't, the reason in one line, the evidence under "Why?", and what to do. Checked in the browser with rules (changed bank details, gift cards, codes, fake fees, look-alike and shortened links); nothing is sent. **Report to IT** logs what the person saw (never the message) for admins, shown above the Audit log.
- **Themed passphrases** (IK-151, an idea from IT): a third choice in Create a password. Pick a theme (Space, Fantasy, Football, Cooking, Music, The sea, Gardens, Film night) or type your own words, and get three passphrases, each with a little picture to remember it by. Strength counts as if someone knows your theme; when the list is small, FileMill adds random words (underlined) and says why.
- **Create a password** (FM-121, from the Claude Design mock), the first tool in the new **Create** area: a strong passphrase or password made in your browser and never sent anywhere, with the strength in plain words, Make another (R), and Make several for new starters. Admins set the company's rules on the Admin page's new Passwords section, and staff see them as a note.
- **Admin page** (FM-125, from the Claude Design mock): one place for admins, with sections on the left. An overview of FileMill's health in plain words, every setting with what it does and its default, one save bar with Undo, usage charts (jobs a day, by tool, by person, busiest hours) and the savings estimate, and an audit log that reads as sentences with filters. Replaces the separate Settings, Branding, Usage and Audit log tabs.
- **Edit page** (FM-124, from the Claude Design mock): tools grouped by what you have, in plain words; add files to see only the tools that fit, best match first. Each tool has its own page with your files beside its options, and the hands-on tools open full screen straight away. Replaces the three-step card.
- **Convert page** (FM-123, from the Claude Design mock): drop files (it says what you're dragging in and what you can do), pick from common jobs, then see your files beside the formats they can become, with the best one marked and anything that can't convert greyed out with the reason. Results come back as cards, with "Do something else with these" to carry them into Edit. "What can I convert?" shows every from/to pair.
- **App moments** (FM-122, from the Claude Design mock): a new header with the company's mark, Convert and Edit, search and your account; a clearer sign-in; filters and "Do it again" on Your recent jobs; Ctrl+K that understands "under 2 MB" or "pages 3 to 5"; a card when the server can't be reached (it tries again by itself) or a job fails; a friendly page-not-found; a notice admins can show everyone; a first-visit welcome; `?` for keyboard shortcuts; Try a sample; and pop-up notes with Undo (Ctrl+Z) after removing a file, an AI key or saving settings.

### 2026-10-27

#### Added
- **Searchable PDF** (FM-059): scans and photos of documents get an invisible text layer, so you can search, select and copy the text; the pages look the same.
- **Copy text** (FM-112): the text of a picture or scan, right on the page to copy, or as a .txt. Pick the languages the server has.
- **Motion pass** (FM-120): quieter, clearer movement throughout. The card grows into the workspace, steps slide the way you went, files and PDF pages slide into place, found marks appear in reading order, and the theme cross-fades. Nothing bounces or delays a button, and reduced motion turns it all off.
- **Full-screen workspace** (FM-118) for the hands-on tools (Sign a PDF, Redact, PDF pages, Cut out, Crop & rotate, Blur or pixelate): files on the left, a big canvas with zoom in the middle, options and the main button on the right, and the results right there. Quick tools stay in the three-step card.
- **Combine selections in Cut out** (FM-084): add, subtract or intersect more outlines, with buttons or Shift / Alt like Photoshop.
- **Crop handles and a Free shape** (FM-074): drag the frame's corners to resize it, or pick Free and drag corners and edges to any shape. Alt and the arrow keys resize it too.
- **Before/after preview** (FM-111) for Compress and Resize: a full-size detail of the picture as it is and as it will be saved, with a divider, and both file sizes, before anything is saved.
- **Blur or pixelate** (FM-106): drag boxes over faces, number plates or details and blur, pixelate or black them out. The pixels change for good, and the photo's camera and location details are removed so its hidden preview can't give it away.
- **AI assistants** (FM-101): people can connect Claude, Copilot or another MCP assistant with a personal access key, so it converts and edits files on the company's own FileMill. Off until an admin turns it on; admins choose which tools assistants may use and can remove any key. Jobs show "via" the assistant in the audit log.
- **Sign a PDF** (FM-117): draw, type or upload a signature, then place it, with initials, a date or a note, anywhere on any page, and save a signed copy. A visible signature, not a certified digital one, and the page says so.
- **Shrink to a target size** (FM-116): Compress and Compress PDF can get files under a size, like 2 MB for a form or job site. FileMill keeps as much quality as it can, and says plainly when a size can't be reached.
- **Rollout kit** (FM-108) in `docs/rollout/`: a staff guide, an announcement email and intranet post, a browser favourites policy and a list of converter sites to block.
- **Licences saved** (FM-109): the Usage tab shows what FileMill replaces (PDF jobs, picture editing and conversions, with how many people did each), and an estimate in money once an admin enters seat prices in Settings.
- **Fair use** (FM-115): per-person limits on jobs at once and a minute (editable on the Settings tab), and at most one job per CPU at once server-wide. The page waits out a limit and carries on by itself, so a big batch slows down instead of failing.
- **Locked-down file reading** (FM-092): every job runs in its own worker process with memory and CPU caps and no network, and is killed at the time limit (it used to keep running in the background). The container runs read-only with no Linux capabilities. Dependabot and a `SECURITY.md`.
- **Security headers and supply chain** (FM-114): a strict Content-Security-Policy and related headers on every response; the image workflow now attaches an SBOM and provenance and signs the image (runs on the first version tag).
- **Admin Settings** (FM-102, FM-104, FM-113, FM-107): admins switch individual tools and output formats on or off (the server refuses switched-off ones too), set the upload limit, how long results and job history are kept, sign-in length and the advanced-editor link, all on the page and applied at once. A **no-retention mode** deletes each job the moment its result is sent back. **Recent results** stay in the person's browser for an hour so a closed tab isn't a lost result.
- **Accessibility statement** (FM-110, [docs/accessibility.md](docs/accessibility.md)) and automated WCAG checks on every main screen. Fixed what they found: low-contrast arrows in the formats catalog, a missing main heading on the activity views, and the Branding preview's link colour in dark mode.
- **Ctrl+K search** (FM-100): press Ctrl+K (⌘K on a Mac) or the Search button and type what you want, in everyday words ("shrink", "iPhone photo", "black out", "password"), to jump straight to the tool or format. Keyboard first; server-only tools are marked in browser mode.
- **Copy a picture result** to the clipboard (FM-105), to paste straight into email, Teams or Word.
- **Product page at `/about/`** (FM-103, mock D2): what FileMill is, for IT evaluators, with a live demo that converts a picture in the browser, "Where does the file go?", the tools, setup and an FAQ. Linked from the app's footer.
- **Company branding** (FM-094, mock 6b): admins set the company name, main colour, logo and strip text on the page (Branding, in the user menu), with a live preview; it applies to everyone at once. `FILEMILL_BRAND_*` settings are the defaults. Colours derived from the main colour always meet WCAG AA in both themes (dark button text on light colours, darker links, lighter colours in dark mode).
- **Sign-in** (FM-073, [ADR 0005](docs/decisions/0005-sign-in.md)): `FILEMILL_AUTH=ldap` checks work usernames and passwords with Active Directory or any LDAP server (admin group, optional allowed group); `FILEMILL_AUTH=trial` is for pilots (typed name and a shared password). Signed session cookies, a lockout after five wrong passwords, passwords never stored or logged. Off by default.
- **Your recent jobs, Usage and Audit log** (FM-099, mock 6a): everyone signed in can see their own last 20 jobs; admins get usage for 7 or 30 days, the audit log with a "Problems" filter and CSV export. Kept in a small SQLite job history (30 days by default), never file names.
- **Trace to SVG** (FM-067): turn a logo or signature into an SVG that stays sharp at any size, in full colour or black and white, with three detail levels. Server only (vtracer).
- **Magic wand** in Cut out (FM-080): click a plain area (a sky, a wall, a backdrop) to select it and everything connected of a similar colour, with a tolerance slider. Combine it with the lasso, and keep the inside or the outside.
- **Cut out** (FM-051, mock 5a): a lasso for pictures, freehand or point by point. Keep the inside or the outside, soften the edge, and save a see-through PNG or a JPG on white, at full resolution. Works with or without the server.
- **Redact PDF** (FM-056, mock 3d): find and mark phone numbers, email addresses, account numbers and typed names, skip any mark, or drag boxes over anything (including scanned pages). Redacting really deletes what's underneath, clears the document's details, comments and attachments, and refuses to hand out a file if any text is still under a mark. `POST /api/pdf/find` supplies the page pictures and suggested marks.
- **PDF tools** in Edit, shown when PDFs are added:
  - **Images → one PDF** (FM-053, and the combine half of FM-055): `POST /api/combine` puts pictures and PDFs, in the order you choose, into one PDF with a bookmark per file. Choosing PDF for two or more files offers "One PDF per file" or "All in one PDF", with a reorder list.
  - **PDF pages** (FM-054, mock 4b): page cards to select, drag to reorder, rotate, delete, move earlier or later, with undo. Saves a new PDF and keeps links and bookmarks. `POST /api/pdf/thumbs` supplies the page thumbnails.
  - **Split PDF** (FM-055): every page as its own PDF, pull out pages into one PDF, or split into parts. Pages typed like `1-3, 5, 8-`.
  - **Compress PDF** (FM-064): Smallest / Balanced / Best quality, shrinking the photos and scans inside while text stays sharp. Gives the original back if it isn't smaller.
  - **Protect PDF** (FM-057, mock 6c): watermark, page numbers and an AES-256 open password.
- **Picture tools:**
  - **Adjust photo** (FM-050, mock 4a): brightness, contrast, saturation and warmth, five presets, and a before/after divider; works with or without the server.
  - Crop & rotate: 3:2 shape, Flip ↔ / Flip ↕ / Grayscale, and "Frame each file separately" (FM-062, FM-063, mock 3c).
- **Rename files** (FM-061, mock 6d): bulk renaming with `{name}`, `{n}` and `{date}`, a live preview and clash checks; nothing is uploaded.
- Convert: "More options" for JPG/WEBP quality, PDF page resolution and icon sizes; ICO is now an output format (FM-065, mock 6e).
- Paste files or screenshots with Ctrl+V (FM-076).
- Drag a picture straight from another web page (FM-068). The browser copies it; FileMill's server still never fetches anything from the internet. Sites that don't allow copying get a clear "save it first" message.
- Edit shows only the tools that fit the added files, grouped under Pictures, PDF and Any file; each tool skips files it doesn't fit.
- **IT readiness** (v1.5 small items):
  - Audit log: one JSON line per job on stdout, never file names or contents; optional user from a sign-in proxy header (`FILEMILL_AUDIT`, `FILEMILL_USER_HEADER`).
  - `GET /api/metrics`: usage counters in Prometheus format (`FILEMILL_METRICS`).
  - Optional "Advanced editor" link card for power users via `FILEMILL_EDITOR_URL` (FM-082).
  - [Install guide](docs/install.md) with a production compose file (ClamAV + HTTPS), proxy settings, sizing and a go-live checklist; GitHub workflow to publish the image to GHCR on a version tag.
  - README: "What FileMill is not", screenshots, licence; [comparison](docs/comparison.md) with similar tools; GitHub Pages demo workflow (browser mode).
- Decisions: [ADR 0003](docs/decisions/0003-pdf-engine.md), the PDF tools are built on PyMuPDF rather than running Stirling-PDF behind FileMill (FM-091); [ADR 0004](docs/decisions/0004-licence.md), licensed under AGPL-3.0, with `THIRD_PARTY_NOTICES.md` (FM-095).

#### Changed
- **Smaller Docker image**: 1.53 GB down to 1.03 GB. OCRmyPDF now comes from the Python dependencies rather than Debian (no Ghostscript), and uv's download cache no longer stays in the image.
- PyMuPDF's optional page-layout component (`onnxruntime`, with bundled telemetry) is no longer installed: FileMill never used it, and workers start lighter without it.
- The formats catalog and tool cards say what works where: "Works here", "Needs the server", "Not set up on this server" or "Not yet". PDF no longer looks unbuilt in browser mode.
- Jobs no longer wait a minimum of 0.45 s each: results appear as soon as they're ready.
- Accessibility: a "Skip to the content" link; the user menu is a simple drop-down that closes with Escape (focus goes back to its button) or a click elsewhere; scrolling to the top respects the reduced-motion setting.
- The "Any file" tool group is now "File names".
- **Desktop browsers only** (maintainer's decision): the phone and tablet layouts, the mobile Playwright projects and the phone screenshot are gone. A new test checks common desktop sizes, a 1024×768 window and 200% zoom instead.
- Tests use `httpx2` instead of `httpx` (FM-048); the suite runs with no warnings.
- Uploads whose declared size is already over the limit are refused (413) before the body is read, so an oversized request can't fill the server's temp disk first. Uploads that don't declare a size at all are refused (411).
- Hero and page description now say "simple picture and PDF tools" instead of listing only the first picture tools.

#### Fixed
- An upload over the virus scanner's own size limit (possible once an admin raises the upload limit) said "FileMill can't check files for viruses right now". It's still refused, but now says the file is too big for the scanner (413). ClamAV switched on and checked end to end (FM-049b).
- Small requests without a body (such as resetting settings from a script) were refused with 411; only file uploads need to declare their size.
- Any answer from `/api/health` counted as "server mode", including a sign-in proxy's HTML page, and a server that never answered left the page waiting forever. Only a real FileMill answer counts now, within 5 seconds; the footer says why it fell back to the browser.
- A picture dragged in from another site that finished downloading after a batch had started wiped the batch. It's now left out, with a note to drop it again.
- "Deleted after 1 hour" was shown in browser mode and ignored `FILEMILL_TTL_MIN`. The page now uses the server's setting, and browser mode says nothing is uploaded.
- Signing out or starting over during a batch could let the batch keep running in the background; it now stops. Decoded pictures are released straight away, and fast clicks between audit-log filters can't show an older answer.
- `install.md` still said FileMill keeps nothing; it now explains `/data` (job history and saved branding), mounts it in the production example, and says the image isn't published yet. The README's "no outbound network calls" is reworded to what's true: files are never sent to an outside service.
- Branding only half applied: greys, dark-mode backgrounds, the light text on the header band and the cut-out outline kept FileMill's purple. They now follow the company colour too.
- Compress PDF skipped pictures stored losslessly (common in scans, and in FileMill's own picture → PDF output), so those PDFs came back unchanged. They're now shrunk too.
- A job that failed after its upload was accepted kept the upload on disk until the hourly sweep. It's now deleted at once.
- PDF → ICO made squashed, non-square icons; pages are now centred on a square canvas, as pictures are.
- In browser mode, JPG and WEBP were saved at quality 82 while "More options" showed 90 and 85. They now use the values shown.
- Files added while an earlier batch was still being read could land in the middle of that batch (and so in the wrong place in a combined PDF). Each batch is now listed in order straight away.

### 2026-10-26

#### Added
- `POST /api/preview`: HEIC, TIFF and PDF files now get a thumbnail, a crop preview and a suggested format in server mode. Disguised or unreadable files are turned away as soon as they're added, with the server's reason.
- ClamAV malware scanning of every upload before anything reads it (`FILEMILL_CLAMD`, `FILEMILL_SCAN`). Fails closed, and the app refuses to start when deployed without a scanner. Off by default; `docker-compose.clamav.yml` adds ClamAV (switching it on is backlog FM-049b).
- The page, ported from design B5 with the Ink brand and 2e wordmark: sticky header with scroll-spy nav and theme toggle, play-once HEIC → PNG demo, 3-step converter, trust strip, edit tools grid and formats catalog, full-page drop overlay. Sora is self-hosted.
- `GET /api/health` with an engines map, deployed flag and limits; the catalog's "Available / Not yet" and the "Runs on company servers" copy come from it.
- `POST /api/convert`: HEIC, PNG, JPG, WEBP, GIF, BMP, TIFF, ICO and PDF in; PNG, JPG, WEBP, PDF, TIFF, GIF and BMP out. Applies EXIF orientation, flattens transparency for JPG/BMP/PDF, keeps the first frame of animations (GIF ↔ WEBP stays animated), turns multi-page TIFFs into multi-page PDFs and returns a ZIP for multi-page PDF input.
- `POST /api/tools/{crop,resize,compress,clean,trim}`, with crop maths matching the browser's `cropRect()` exactly.
- Byte sniffing, size and pixel limits, per-request temp dirs, a 1-hour TTL sweep and a 60-second job timeout.
- Keyboard control of the crop frame (arrow keys 2%, Shift+arrow 10%).
- Dockerfile with a healthcheck.
- 111 pytest tests and 40 Playwright tests (4 viewport/theme combinations).
- Original hero illustration (`web/img/hero.svg`) in place of the watermarked stock image.

#### Changed
- `detectServer()` now uses `/api/health`; `convert()` sends `to` and returns `{ blob, name, note }`. Server error `detail` text is shown word for word.

#### Fixed
- "Download all" opened a save dialog for every file. It now asks once: in Chrome and Edge you pick one folder and every file is saved there (existing files are never overwritten; clashes become "name (2).ext"). Other browsers get one ZIP, `FileMill files.zip`. A note confirms where the files went.

### 2026-10-26: scaffold
- Repo scaffold, design handoff in `design/`, documentation in `docs/`.
