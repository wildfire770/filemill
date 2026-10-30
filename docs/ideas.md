# Idea kit

A parking place for ideas we may want later. **Nothing here is committed work.** When an idea is chosen, it moves to [backlog.md](backlog.md) with an `FM-` ID and its row here is marked `→ FM-xxx`.

The [backlog](backlog.md) is what we're building; this page is what we *might* build.

## How to add and evaluate an idea

- Give it the next free `IK-` ID (never reuse IDs) and put it in the section where it fits best. A short name and one line on why it helps is enough to start.
- **The 10% rule:** for any app or file type, look for the everyday 10% that non-technical staff actually use (and that companies buy licences for) and make that easy. The advanced 90% stays out on purpose. See the backlog's guiding principle.
- Before promoting an idea to the backlog, run the **fit test**, which comes from the guiding principle at the top of the backlog:
  1. **Common job?** Do ordinary, non-technical staff need this often, not just power users?
  2. **Simple?** Can it be done in FileMill's three steps without new jargon?
  3. **Replaces something worse?** A paid licence, an outside website, or a desktop install?
  4. **IT-safe?** Can it run self-hosted with no outbound calls and no stored files?
  5. **Cost?** Rough size: S ≤ ½ day, M ≈ 1 day, L ≈ 2+ days.

  Mostly "yes" means promote it. Mostly "no" means mark it `parked` with the reason, or point power users to a full editor (FM-082).
- **Status:** `new` (just captured), `evaluating`, `parked` (with reason), `→ FM-xxx` (promoted).
- **Picks** (★) are worth evaluating first.

---

## IT and admin

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-001 | ★ **Rollout kit** | Adoption is the hard part. A one-page user guide, an announcement email and intranet post, a browser favourites policy that adds FileMill, and a list of outside converter sites to block once it's live. Without the block, people keep using the old sites. | S | → FM-108 |
| IK-002 | ★ **"Licences saved" report** | Turns usage metrics (FM-072) into "412 PDF merges this month ≈ X Acrobat seats not needed", which is what gets management to approve it. | S | → FM-109 |
| IK-003 | ★ **No-retention mode** | Return the result directly and keep nothing on disk; also make the 1-hour storage window configurable. Healthcare, legal and finance compliance teams may require it. | M | → FM-113 |
| IK-004 | ★ **Windows Server install without Docker** | Many small and mid-size IT teams run only Windows: a Windows service plus IIS in front, with an installer script. | M | new |
| IK-005 | SBOM, signed images, security headers | Procurement and security reviews ask for an SBOM (a list of every component in the image) and signed images. A strict browser security policy so the page can't load outside resources. | S | → FM-114 |
| IK-006 | Accessibility statement (WCAG 2.2 AA) | Public sector and larger companies often require one before rollout. The page is already built to the rules; this is mostly documenting and checking. | S | → FM-110 |
| IK-007 | Admin settings | Turn tools on or off, set limits per group (e.g. a bigger upload limit for marketing) and set retention, without editing env vars. Needs sign-in (FM-073). | M | → FM-102 |
| IK-008 | Fair-use limits | Per-user limits on concurrent jobs and jobs per minute, so one person's 500-file batch doesn't slow everyone else. | S | → FM-115 |
| IK-009 | Offline / private-network install | Mirror ClamAV definitions internally and keep the image complete, so it runs with no internet at all. | S | new |
| IK-010 | Teams / SharePoint tab | Put FileMill where people already work: mostly a manifest and allowing the page to be embedded. | S | new |
| IK-011 | ~~"Stateless by design" note~~ | Superseded 2026-10-28: FileMill now keeps job history, branding and settings in `/data`, so the useful note is "what to back up", which [install.md](install.md) covers. | S | superseded |
| IK-012 | **Check and report a suspicious file or link** | Employees check a pasted link (against locally mirrored phishing and malware-URL lists) or, later, a file (ClamAV, optional hash lookup) and report it through Security's existing route. Results are only "known threat found", "no known threat found — this does not mean the item is safe", or "check incomplete"; never "safe". Security-owned and gated on discovery, Security approval and the pilot prerequisites. Full plan: [proposals/suspicious-check.md](proposals/suspicious-check.md). | L | done (Check area) |

## Everyday staff (non-technical)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-101 | ★ **Start from the task, not the format** | Big buttons: "Make it smaller for email", "Send as a PDF", "Open an iPhone photo", "Combine into one PDF". People think in tasks, not file formats. The biggest simplicity win. | M | new |
| IK-102 | ★ **Shrink to a target size** | "Make it under 2 MB" for job portals, government forms and email limits. Lower quality, then dimensions, until it fits. | M | → FM-116 |
| IK-103 | ★ **Sign a PDF** | Draw, type or upload a signature and place it on the page. One of the most common reasons people ask for Acrobat. | M | → FM-117 |
| IK-104 | ★ **Straighten a photo of a document into a clean PDF** | Reworded 2026-10-28 for desktop-only: someone photographs a page on their phone, adds the photo on their computer, and FileMill detects the page edges, straightens it, makes it black-and-white and saves a PDF. Replaces phone scanner apps for field staff, drivers and techs without a phone layout. | L | new |
| IK-105 | Annotate a screenshot | Arrows, boxes, text and highlights. Constant need for IT tickets, how-to guides and reporting problems. | M | new |
| IK-106 | Blur faces, plates or details | One-click blur or pixelate on a region, for insurance photos, social posts and incident reports. | S | → FM-106 |
| IK-107 | Copy result to clipboard | Paste straight into email, Teams or Word, with no saving or finding the file. | S | → FM-105 |
| IK-108 | Copy text from a picture or scan | Text recognition that just gives the text (lighter than FM-059's searchable PDF). | M | → FM-112 |
| IK-109 | Before/after preview for compress and resize | See quality and the new file size before downloading, instead of guessing at a slider. | M | → FM-111 |
| IK-110 | "What happened and what to do next" | Every error comes with a next step, e.g. password-protected PDF → "ask the sender for an unlocked copy". | S | new |
| IK-111 | Recent results in this browser | Re-download anything from the last hour after closing the tab by mistake. | S | → FM-107 |
| IK-112 | Fill in a simple PDF form | Type into form fields and save; another common Acrobat-only task. | M | new |
| IK-113 | Interface in several languages | Many workplaces have staff whose first language isn't English; all page text is already in one place. | M | new |
| IK-114 | **Make a process diagram or org chart** | Everyday job that companies buy Visio or Miro for. The small, useful version: choose a template (process flow, org chart), type the steps or names, and export a clean diagram (PNG, SVG or PDF). Note for the fit test: this *creates* a file rather than converting one, a stretch from FileMill's "everyday file jobs"; it could run entirely in the browser (e.g. text → diagram), so no server cost. | M–L | new |
| IK-115 | **Motion pass: one clean motion system** | Owner, 2026-10-28: the layout is right, the movement could be cleaner. Replace one-off transitions with motion tokens (durations and easings), make every animation explain a change (card → workspace, files arriving, pages reordering, results landing), and keep it quiet: transform and opacity only, no bounce, never blocking input, reduced motion respected. Claude Design reviews the repo and proposes it. | M | → FM-120 |
| IK-116 | **Compare two PDFs** | Drop the old and new version of a contract, policy or quote and see what changed: added, removed and changed wording highlighted side by side, with a list of changes to jump through, and a marked-up PDF to save. Acrobat Pro's "Compare files" is a common reason a few people per team keep a paid seat; the free alternative is uploading confidential contracts to an online diff site. Fits FileMill well: PyMuPDF already reads the text and positions (no new install), it runs on the company server, and it reuses the workspace (two pages side by side). Scans need OCR first (FM-059). Mainly for legal, procurement, HR and managers: roughly the 10% who review documents rather than make them. | M | idea |
| IK-117 | **PDF tables to Excel** | Finance and operations staff retype tables from supplier statements, price lists and reports, or pay for Acrobat Pro / Able2Extract to export them. PyMuPDF (already in FileMill) has a built-in table finder, so: pick the tables found on each page, check them in a preview grid, save as .xlsx or .csv. Typed PDFs first; scans after OCR (FM-059). | M | idea |
| IK-118 | **Bates numbering and office stamps** | Legal needs Bates numbers across a whole set of PDFs (ABC000001…, continuing from file to file); accounts payable stamps invoices "PAID 28 Oct 2026 · ref 4471" or "RECEIVED". Both are Acrobat Pro features people keep a seat for. Builds on Protect's page numbers and watermark (PyMuPDF), so small: prefix, start number, position, and a few stamp presets with the date filled in. | S | idea |
| IK-119 | **Archive-ready PDF (PDF/A) and scan clean-up** | Records, finance and legal must keep long-term copies as PDF/A, and scanned batches come out crooked with blank pages. OCRmyPDF (the same install as Searchable PDF, FM-059) already writes PDF/A and can straighten pages; add "remove blank pages". Rides on the OCR install, but PDF/A output needs Ghostscript (about 100 MB, AGPL), which the image left out to stay small. | S | idea |
| IK-120 | **Photo report sheets** | Facilities, site, insurance and inspection staff paste photos into Word one by one to make a report. Drop 4–60 photos, pick 2, 4 or 6 per page, add a caption under each (file name or typed) and a title, get a PDF. Uses the existing combine engine plus a layout; nothing new to install. Fits the 10% who work in the field. | S | idea |
| IK-121 | **Print as a booklet, or several pages per sheet** | Marketing, events and admin staff print A5 booklets and handouts and fight the printer dialog to get the page order right. Reorders and places pages 2-up or 4-up on A4/Letter (booklet order for saddle-stitching), as a new PDF to print normally. PyMuPDF can place pages onto new sheets; no install. | S | idea |
| IK-122 | **ID and badge photo** | HR and security make staff badge and visa/passport-style photos: crop a photo to an exact size (e.g. 35×45 mm, or the badge printer's size) with the face centred, plain background optional (with FM-052), and a print sheet of several. Browser-only, builds on Crop. | S | idea |
| IK-123 | **Meeting recording to text (on the server)** | The privacy-sensitive version of Otter-style transcription subscriptions: a recording goes in, text with timestamps comes out, on the company's own server. Needs a local speech model (e.g. whisper.cpp, CPU is slow but works) and FFmpeg (FM-060); the heaviest idea here, but strong for HR, legal and committees that can't send recordings to outside services. | L | idea |
| IK-124 | **"Is this email real?"** | Phishing training says "check the sender", but nobody can read email headers. Paste the headers (Outlook: File → Properties) or drop the .eml/.msg: FileMill reads what the mail servers already recorded (SPF, DKIM, DMARC results, the real sending domain, a Reply-To that differs, lookalike domains such as rn for m) and says it in one line: "Sent by paypa1-billing.com, not PayPal. Don't click anything." with a Report button. Pairs with IK-012; no outbound calls needed for the header checks. | M | done (Check area) |
| IK-125 | **Open that strange attachment** | winmail.dat from Outlook, .p7m signed emails, .msg/.eml files, .ics invites, .vcf contacts, .7z/.rar archives on locked-down PCs where 7-Zip can't be installed. FileMill says what it is in plain words, extracts what's inside (each file virus-scanned) and offers the usual conversions. A constant helpdesk ticket. Small Python libraries (TNEF, py7zr / libarchive). | M | idea |
| IK-126 | **Check a document before sending it outside** | Word, Excel and PowerPoint files leak tracked changes, comments, hidden sheets and rows, speaker notes, author names and old versions. Word's Document Inspector exists but nobody finds it. Drop the file: a plain list ("3 comments, 12 tracked changes, a hidden sheet called Salaries") and a clean copy. Reads the Office XML directly; no Office needed. | M | done (Check area) |
| IK-127 | **Send a file safely** | "Encrypt it and send the password separately" stumps most people (7-Zip AES settings, weak passwords). FileMill makes an encrypted ZIP (AES-256) or password-protected PDF, generates a readable passphrase (three words and a number), and shows how to send the passphrase by another route (text or phone). Builds on Protect PDF. | S | idea |
| IK-128 | **Spreadsheet fixer** | CSVs that open wrong in Excel (one column, broken accents, leading zeros gone from postcodes and phone numbers, US/UK dates swapped), lists too big for Excel, duplicates in a contact list, two lists to merge on email address. Drop the file, see the problem named, get a fixed .xlsx/.csv. Python standard library plus openpyxl. | M | idea |
| IK-129 | **Letters and labels from a list** | Mail merge in Word is famously confusing. Upload a spreadsheet and a Word/PDF letter (or pick an address-label sheet such as Avery L7160 or 5160), see the first three filled in, and get one PDF of letters or label sheets ready to print. | M | idea |
| IK-130 | **Company email signature** | Signatures end up inconsistent because pasting HTML into Outlook is fiddly. An admin sets the template once (FileMill's branding is already there: name, colour, logo); staff type their name, title and phone, see it, click Copy, and follow two pictured steps for Outlook. No server-side changes to mail. | S | idea |
| IK-131 | **QR codes, including guest Wi-Fi** | Posters, forms and guest Wi-Fi ("scan to join") need QR codes; free sites often make "dynamic" codes that later stop working or show ads. A plain, permanent QR code made in the browser (link, text, Wi-Fi name and password, contact card), saved as PNG/SVG/PDF. | S | → FM-126 |
| IK-132 | **"Is this message a scam?"** | Paste a suspicious email, Teams or text message. Plain checks for the patterns behind the costliest fraud: changed bank details on an invoice, urgency from "the CEO", gift cards, "send me the code you just got", a login page to "keep your mailbox". One line back ("This asks you to change where money is paid. Call the supplier on a number you already have.") and a Report button. Rules, not AI; nothing leaves the server. Complements IK-012 and IK-124. | M | done (Check area) |
| IK-133 | **Check a QR code before you scan it** | QR phishing ("quishing") on parking meters, posters and emailed PDFs sidesteps link scanners. Take a photo or screenshot, FileMill reads the code and shows where it really goes (and what it would do: open a site, join Wi-Fi, add a contact), then runs the IK-012 link check. QR decoding runs in the browser (vendored library). | S | → FM-127 |
| IK-134 | **Make a password I can remember** | Passwords are the most common helpdesk ticket. A passphrase maker that follows the company's own rules (an admin sets length and character rules on the Settings tab), shows why it's strong in plain words, and checks a typed password against a locally stored list of common and breached passwords, never sending it anywhere and never keeping it. 2026-10-28, owner: "Create a password", a generator with options. Two modes: **Passphrase** (number of words 3-8, separator, capitalise, add a number or symbol; words from a built-in list such as the EFF long list, CC BY 3.0) and **Password** (length 8-64, upper/lower/digits/symbols, leave out look-alikes such as 0/O and l/1, exclude given characters). Live strength meter in plain words ("would take centuries to guess"), Copy with Undo-style "Copied" note, Make another, make several at once for IT handing out new-starter passwords. Made entirely in the browser with crypto.getRandomValues; nothing is sent or logged. Lives in the Create area (IK-150), and the check-a-password part in Check. | S | → FM-121 |
| IK-135 | **"Why won't this file open?"** | Says what's really wrong: a renamed file (it's actually a ZIP), a download that stopped halfway, a password, a file from a newer Office, a damaged PDF. Then tries the fix FileMill can do: repair a damaged PDF (PyMuPDF), rescue the text and pictures from a broken Word or Excel file, or convert it to something that opens. Uses the type sniffer FileMill already has. | M | done (Check area) |
| IK-136 | **Make a data file safe to share** | Before sending a spreadsheet to a supplier, consultant or another team: pick the columns with personal data and FileMill swaps names, emails, phone numbers and IDs for consistent fake ones (the same person stays the same fake person), blanks or drops others, and reports what changed. GDPR-friendly and done on the company's own server. | M | idea |
| IK-137 | **Is this document accessible?** | Public-facing notices, policies and forms increasingly have to be accessible (EU Accessibility Act, ADA, public-sector rules), and the checks are confusing. Drop a Word file or PDF: plain findings such as "4 pictures have no description", "headings are just bold text", "this text is too light to read", "the PDF has no reading order", with what to do about each, plus a readability score for the wording. | M | idea |
| IK-138 | **"About my computer" for the helpdesk** | The helpdesk always asks "which browser, which version, what's your screen, what's your IP?" and people can't answer. A page that shows it all in plain words with a Copy button to paste into a ticket (browser, system, screen size, time zone, signed-in name, the address FileMill sees). Runs in the browser; nothing new on the server. | S | idea |
| IK-139 | **"Is it me, or is it down?"** | Before raising a ticket: an admin lists the company's important services (email, VPN, HR system, intranet) on the Settings tab, and staff see which ones this computer can reach right now, with a plain verdict ("Everything's up from here; try restarting your browser" or "The HR system isn't answering for anyone"). Checks run from the browser to each address. | M | dropped (owner, 2026-10-29: no outage feeds; Downdetector has no free API and status feeds would break the no-outbound promise) |
| IK-140 | **Explain a spreadsheet error or formula** | Paste =VLOOKUP(A2,Sheet2!A:D,4,FALSE) or a #N/A, #REF!, #VALUE! or #SPILL! and get it in plain words: what it does, why it's broken, and the usual fix ("the lookup value isn't in the first column of the table"). A formula parser and rules for the common functions and errors, not AI. | M | idea |
| IK-141 | **Translate a document privately** | Staff paste contracts, HR letters and customer emails into free online translators. A self-hosted translation engine (e.g. LibreTranslate / Argos Translate models, CPU only) translates Word, PDF and plain text on the company server, keeping the layout where it can. Heavy install (several hundred MB per language pair), so admins pick the languages. | L | idea |
| IK-142 | **A drop zone that reads the room** | While files are dragged over the page (before they're dropped), say what's coming and what usually happens next: "3 photos and a PDF: convert, make one PDF, or shrink for email". The browser shows file types during the drag, so the suggestion appears before the drop. Makes the first second feel smart. | S | idea |
| IK-143 | **Your file travels to its result** | Each file's thumbnail keeps a View Transition name from step 1 to step 3, so the photo you dropped visibly becomes its result row (and a PDF's pages fan into the combined PDF). Continuity people can see: the same thing, changed. Builds on the motion tokens (FM-120). | M | idea |
| IK-144 | **Try it with a sample** | First visit or the public demo: "No file handy? Try a sample" loads a real iPhone HEIC, a scanned letter and a contract PDF, so people see every tool work in one click. Pairs with FM-119 (public site). | S | done: built 2026-10-29 (App moments) |
| IK-145 | **Undo, right there** | After removing a file, deleting PDF pages, clearing a selection or a signature, a small "Removed 2 pages · Undo" note for a few seconds instead of a confirm dialog. Safer and faster, and the standard in modern apps. | S | done: built 2026-10-29 for removing files, AI keys and settings |
| IK-146 | **Say what you want (Ctrl+K)** | Ctrl+K understands plain requests: "under 2 MB", "black and white", "pages 3 to 5", "to PDF", "remove location", and opens the right tool with the setting filled in. Rules and keywords, not AI, so it's instant and works offline. | M | done: built 2026-10-29 (sizes and pages) |
| IK-147 | **A product page that tells the story as you scroll** | For the public site (FM-119): the hero demo plays as you scroll (HEIC → PNG, scan → searchable text, contract → signed), sections reveal with CSS scroll-driven animations, and everything is still readable without them. A progressive enhancement only on the marketing page; the app itself stays quiet. | M | idea |
| IK-148 | **Keyboard shortcuts you can see** | Press ? for an overlay of shortcuts, and show small key hints on buttons (as Linear and Raycast do): N new files, Enter run, 1–3 steps, E edit, C convert, Ctrl+K search. Fast for power users, invisible to everyone else. | S | done: built 2026-10-29 (`?` overlay) |
| IK-149 | **Plain verdict cards** | One designed pattern for every check in the Check area (IK-012, IK-124–141): Safe / Be careful / Don't, a one-line reason, the evidence folded away, and the one next step as a button. Consistent colour and icon so people learn it once. Worth a Claude Design mock before building the checks. | S | idea |
| IK-150 | **A "Create" area beside Convert and Edit** (built with FM-121, 2026-10-29) | Home for tools that make something new rather than change a file: the diagram / org chart maker (IK-114), and later things like a QR code, an email signature or an ID photo (IK-131, IK-130, IK-122). Only worth a tab once there are about three such tools; until then they sit in Edit. Tabs read as verbs: Convert, Edit, Create, and Check (the name chosen 2026-10-28 over "Check & fix": a verb like the others, with the tiles written as questions such as "Is this message a scam?"). | S | idea |
| IK-151 | **Themed passphrases: "make it about something I like"** | 2026-10-29, owner's idea, from how they teach passphrases in IT. People grasp passphrases better when the words belong to a world they love (e.g. Star Wars: `Jawa.hoth.speederbike`, `SABER-cruiser-STAR`). A **Theme** box in Create a password (FM-121): type a theme, get several passphrases built from that world, each with the same separator and capitals options as the plain passphrase, plus a one-line picture to remember it by ("a Jawa on Hoth riding a speeder bike"). **Where the words come from:** (1) *Built-in themes*, FileMill's own lists of everyday words around a topic (space, fantasy, football, cooking, music, the sea, gardens, film nights, 300+ words each), so nothing is copied from a franchise; (2) *Your own words*: type 8 to 30 words you associate with anything (a film, a band, a team) and FileMill mixes them; this is how a Star Wars fan gets Jawa and Hoth, because they typed them; (3) optional, later: if the admin has turned on AI assistants, "suggest words for…" could ask an assistant for a list, which the person checks first. **Keeping it strong:** a themed list is small and guessable if someone knows your theme, so every phrase mixes theme words with at least one word from the full 7,776-word list (or a number and symbol), and the strength meter counts only what's really random (words picked from N gives log2(N) bits each; the theme itself counts as known). If the result is below the company's minimum (FM-121 rules), FileMill adds a word rather than letting it through, and says why in plain words ("Your words are a small list, so we added one more"). **Privacy:** all in the browser with crypto.getRandomValues; the theme and your words are never sent, saved or logged, and the box clears when you leave. Advice line: don't use words from your public profile, pet's name or team you post about. **Size:** S on top of FM-121 (built-in theme lists are the main work). | S | done: 2026-10-29 from the owner's mock (Create, "Themed passphrase") |
| IK-152 | **Recipes: the same steps, every month, in one click** | Owner mock “FileMill New Ideas” (2026-10-30). On any result page, “Save these steps as a recipe”; next time it’s add files → Run. Your own recipes live in this browser; IT publishes team recipes (e.g. Finance “Monthly invoices”: combine, compress, stamp RECEIVED). Stores steps, never files; no watched folders or schedules (FileMill isn’t a file store). | M | idea (owner likes it) |
| IK-153 | **Receipt photos to an expense pack** | Owner mock “FileMill New Ideas”. Drop receipt photos: each is straightened, the shop, date and total are read (OCR, FM-112) and shown for checking, unsure ones marked; then one PDF (summary first, a receipt per page) and a CSV for the expenses system. Needs IK-104 straightening. | M | idea (owner likes it) |
| IK-154 | **Fix copied text** | Owner mock “FileMill New Ideas”. Paste text copied out of a PDF: join broken lines (keep paragraphs), remove extra spaces, straight quotes for web forms, change case; word and character counts with a limit for forms. Browser only. | S | idea (owner likes it) |
| IK-155 | **Business card to an Outlook contact** | Owner mock “FileMill New Ideas”. A photo of a card becomes a .vcf after you check the fields (unsure characters marked, e.g. a B read for an 8). Several cards make one .vcf or a spreadsheet. Card apps upload to someone else’s cloud; this stays on the company server. Builds on OCR (FM-112). | S | idea (owner likes it) |
| IK-156 | **Company meeting background and profile photo** | Owner mock “FileMill New Ideas”. Name and role on a Teams/Zoom background (1920×1080) in the company colours and logo (branding), name left or right (the preview shows what others see), plus a matching round profile picture. Browser only; sits beside the email signature (IK-130). | S | idea (owner likes it) |
| IK-157 | **Make a notice** | Owner mock “FileMill Create Ideas” (2026-10-30). Out of order, wet floor, meeting in progress: start from a template, big words that shrink to fit, a smaller line, who to contact, a style; Save PDF or Print, A4, company colours. | S | idea (owner likes it) |
| IK-158 | **Write an out-of-office** | Owner mock “FileMill Create Ideas”. Dates away, why (or “don’t say”), who covers and their email, “I won’t be reading email”; works out the return day (skipping weekends and the company’s holidays from Settings) and writes the inside and outside versions, with how to paste them into Outlook’s Automatic Replies. | S | idea (owner likes it) |
| IK-159 | **Make a chart** | Owner mock “FileMill Create Ideas”. Paste numbers from Excel (first row names, up to 4 number columns): kind of chart, title, subtitle, plain / percent / money, order, highlight, target line, show numbers, source line, size; Copy picture or Save PNG/SVG in company colours, a chart check, and a description for screen readers to paste as alt text. | S | idea (owner likes it) |
| IK-160 | **Asset and stock labels** | Owner mock “FileMill Create Ideas”. A prefix, a first number and how many, a line under the code, an Avery sheet (L7651, L7160, 5160) and an optional QR; numbered Code 128 barcodes any USB scanner reads; Save labels PDF. | S | idea (owner likes it) |
| IK-161 | **Make a calendar invite** | Owner mock “FileMill Create Ideas”. What, day, start, how long, the time zone and where; an .ics file that opens in Outlook, Google Calendar and phones, showing the same moment in each office; “Make a QR for a poster”. For all-staff events nobody wants 400 people on one meeting request. | S | idea (owner likes it) |
| IK-162 | **Name cards and badges** | Owner mock “FileMill Create Ideas”. Names, one per line (name, role), and the event: folded desk cards or lanyard badges in the company colours, as a PDF to print; checks how names fit. | S | idea (owner likes it) |
| IK-163 | **Certificates** | Owner mock “FileMill Create Ideas”. Names one per line, the course or award, date, length, who signs and their role, a style; one PDF or one file each, numbered. | S | idea (owner likes it) |
| IK-164 | **Sign-in and sign-up sheets** | Owner mock “FileMill Create Ideas”. A title, columns and rows for training or visitors, or booking slots (first slot, every 10–30 minutes, how many); optional privacy line; A4 rows tall enough to write in; Save PDF or Print. | S | idea (owner likes it) |
| IK-165 | **Make a timeline** | Owner mock “FileMill Create Ideas”. Milestones (date, milestone) or phases (phase, start, end), mark today and what’s done; Copy picture or Save PNG/SVG for a slide, in company colours. | S | idea (owner likes it) |

## By file type

Room for ideas about *what kinds of files* FileMill handles and *which simple edits* make sense for each. The [ArtCraft suite](research/artcraft.md) maps neatly onto these (PhotoCraft ≈ Photoshop, PdfCraft ≈ Acrobat, WordCraft ≈ Word and so on) and is a good source of inspiration. For each one, the question is: **what's the 10% of this app that ordinary staff use, and that a company pays a licence for?** Capture that, not the advanced features.

### Images (PhotoCraft, LightCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-201 | _(add ideas here)_ | | | |

### PDF (PdfCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-301 | _(add ideas here)_ | | | |

### Documents: Word, text (WordCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-401 | _(add ideas here)_ | | | |

### Spreadsheets (GridCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-501 | _(add ideas here)_ | | | |

### Presentations (DeckCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-601 | _(add ideas here)_ | | | |

### Vector and logos (VectorCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-701 | _(add ideas here)_ | | | |

### Video (FilmCraft) and audio (SoundCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-801 | _(add ideas here)_ | | | |

### Other (CAD, archives, fonts, …)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-901 | _(add ideas here)_ | | | |

---

## Where these ideas came from

- 2026-10-26: brainstorm after the honest assessment of FileMill's chances (IT and everyday-staff ideas, IK-001–113). Related committed work is in the backlog's v1.5 milestone.
- Research notes: [Filee](research/filee.md), [ArtCraft](research/artcraft.md).
