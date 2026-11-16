# Testing

## Commands

```
uv run python -m pytest -q     # unit + API

cd e2e && npm install && npx playwright install chromium   # once
npx playwright test            # end-to-end; starts its own server on :8766
```

The suite should run with no warnings; treat a new one as a bug.

| File | Covers |
| --- | --- |
| `tests/test_health.py` | Security headers on every response and no inline scripts in the pages; health shape, deployed flag, editor link, static page, request id |
| `tests/test_sniff.py` | Magic bytes for every fixture and family; rejects `fake.png` and `empty.txt` |
| `tests/test_convert.py` | Every input × every output (including ICO), orientation, alpha, animation, PDF in/out, "More options" (quality, PDF resolution, icon sizes), filenames, original untouched |
| `tests/test_combine.py` | Pictures and PDFs into one PDF: order, bookmarks, limits, errors naming the file |
| `tests/test_errors.py` | Every row of the error table with its exact text; failed jobs cleaned up at once; oversized and size-less requests refused before reading |
| `e2e/a11y.spec.ts` (motion) | With reduced motion on, nothing is still running after adding and removing files, opening the workspace and finishing a job; with it off, a leaving file and moving PDF pages animate |
| `tests/test_ocr.py` | Text recognition: "not set up" without the engine, bad settings; with Tesseract/OCRmyPDF (in the Docker image: `docker run --rm --user root -v ./tests:/app/tests <image> sh -c "uv pip install --python /app/.venv/bin/python pytest httpx && python -m pytest tests/test_ocr.py"`): scans become searchable, only scanned pages are read, photos become PDFs, text from pictures and PDFs, blank pictures |
| `tests/test_office.py` | Office documents (FM-058): the kind read from inside the file (docx/xlsx/pptx/odt/ods, old formats by name, rtf), plain zips and password-protected documents refused, LibreOffice's command (own profile per job), failures and time-outs explained, convert to PDF and to a picture per page, health. A stand-in plays LibreOffice; check real files in the Docker image: `curl -F file=@Minutes.docx -F to=pdf localhost:8000/api/convert -o out.pdf` (Word, Excel and PowerPoint) |
| `tests/test_blur.py` | Blur or pixelate: only the boxes change (blur, pixelate, black box), EXIF dropped, turned photos marked as shown, bad settings |
| `tests/test_mcp.py` | AI assistants: off by default and without sign-in, keys shown once and only to their owner, key needed, initialize/list/call with the page's checks, results as images or resources, tool errors, admin's tool choice, switching off keeps keys, removing keys, key limit, big files |
| `tests/test_sign.py` | Sign a PDF: pictures and text where they were placed (shape kept, against the left edge), right way up on pages turned 90/180/270, page pictures, bad settings and non-PNG pictures refused |
| `tests/test_shrink.py` | Shrink to a target size: photos by quality, then dimensions; PNG by dimensions; already under; can't get there; bad targets; PDFs at the lightest level that fits |
| `tests/test_tools.py` | Crop parity with JS (7 cases), flips and grayscale, adjust-matrix parity with JS (4 cases), each picture tool's normal and "returns original" paths |
| `tests/test_pdftools.py` | Page ranges, split, compress (JPEG and lossless pictures), page organizer (order, rotation, links, bookmarks), protect (watermark, numbers on rotated pages, password), page thumbnails |
| `tests/test_audit.py` | One audit line per job, never file names, user header, metrics counters, switching both off |
| `tests/test_cutout.py` | Lasso cut-out: keep inside (trimmed PNG, upright dimensions) or outside, white JPG, soft edge, existing transparency, HEIC, empty outlines, bad settings, box parity with JS (4 cases); magic wand (backdrop removed but enclosed areas kept, sharp edges after the 1000 px pass, tolerance, trimming, with an outline) and wand parity with JS (3 cases); combined selections (add, subtract, intersect, in order, bad outlines) |
| `tests/test_trace.py` | Trace to SVG: logo → SVG at the picture's size, upright, black and white, big pictures traced at 1200 px with a note, too much detail, nothing to trace, bad settings, PDFs refused |
| `tests/test_redact.py` | Finding patterns (and ordinary text they must ignore), marks and page pictures, scanned pages, redaction on pages rotated 0/90/270 (text gone, area black, comment and author gone, the rest kept), drawn boxes over pictures, nothing marked, failing closed |
| `tests/test_auth.py` | Sign-in off by default; trial mode (guard, sign in/out, admin password, refusals, lockout, audited without the password); signed and expiring sessions, tampered cookies; settings that refuse to start; job history (only your own jobs, admin-only views with 403, pruning) |
| `tests/test_ldap.py` | LDAP against ldap3's in-memory directory: direct bind and search-then-bind, admin and allowed groups, wrong and empty passwords, filter injection, wrong service account, unreachable directory, passwords never logged. Skipped if `ldap3` isn't installed |
| `tests/test_branding.py` | Every derived colour readable for 220 sample colours in both themes; adjustments explained; brand.css, logo (with CSP) and health; branding files open without sign-in; bad settings refuse to start; admin branding: admins only (403), save applies at once, reset, bad values, logo re-saved as PNG, SVG and other files refused, audited |
| `e2e/branding.spec.ts` | On its own server (port 8769), desktop only because saving changes shared state: an admin changes name, colour and logo on the page; a fresh visitor sees it at once; reset |
| `tests/test_admin_settings.py` | Admin settings: admins only, environment defaults, switched-off tools and formats refused by the server, upload limit and retention applied at once, no-retention leaves nothing on disk, session length, editor link, bad values, persistence across restarts, reset, audit, "What FileMill replaces" counts and seat prices |
| `tests/test_fairuse.py` | Fair use: jobs at once and a minute, Retry-After, per person (signed in or proxy-named), none by address alone, editable on the Settings tab, bad limits refuse to start |
| `tests/test_worker.py` | Worker processes: jobs end to end in process mode, a hanging job killed at the limit, no network from a worker, errors crossing the process boundary, the memory cap (Linux only; also checked in the container) |
| `tests/test_cleanup.py` | TTL sweep |
| `tests/test_preview.py` | Preview for HEIC, rotated JPG, transparent PNG, TIFF, large images and PDF; errors; nothing left on disk |
| `tests/test_scan.py` | ClamAV gate against a fake clamd: clean, infected, scanner down, bad replies, startup rules, uploads over clamd's size limit (reply, reply then hang-up, silent hang-up) refused with 413 not 503 |
| `e2e/a11y.spec.ts` | Accessibility (FM-110) on every main screen in both themes: accessible names, alt text, headings, ids, tabindex, language, text contrast on solid backgrounds (transitions off), focus rings by tabbing; see [accessibility.md](accessibility.md) |
| `e2e/landing.spec.ts` | The product page: `/about` redirect, desktop sizes and 200% zoom, the live demo (converts a sample, uploads nothing), the two trips (wait, then travel once in view; in full with reduced motion), the tool rows and examples, FAQ by keyboard, links into the app, no JavaScript, a GitHub Pages-style subfolder |
| `e2e/settings.spec.ts` | On its own server (port 8770), desktop only: switching off Redact and WEBP hides them from staff and the server refuses them; no-retention mode copy and recent results switching off; recent results saved again after a reload and cleared on sign-out; bad values; AI assistants (admin switch and tools, making a key, setup steps, an MCP call with it, removing it); licences saved (counts, then money once a seat price is set) |
| `e2e/desktop-sizes.spec.ts` | Desktop window sizes and 200% zoom (see Layers) |
| `e2e/signin.spec.ts` | Against a second server in trial mode with "Acme Equipment" branding in yellow (port 8767): branding (title, strip, logo, dark button text on yellow), the sign-in card, a wrong password, your recent jobs (no file names), admin Usage and Audit log with CSV, sign out, and an ended session going back to sign-in |
| `e2e/admin.spec.ts` | The Admin page on the trial sign-in server, nothing saved: Overview cards, every section from the list, the save bar (effect sentence, inline check, Undo), the audit log's sentences and filters. Saving is in `settings.spec.ts` |
| `e2e/check.spec.ts` | Check: the area (tiles, Coming soon, Alt+3 / Alt+4); a scam message gets Don't with three reasons, an ordinary one No warning signs, a bank-details change Be careful (Ctrl+Enter); Report to IT appears for admins on the Audit log; why won't this file open (a PDF named .docx fixed with one click, an empty file). check a document before sending. Server: `tests/test_check_inspect.py` (Word comments and tracked changes cleaned and accepted, a clean file, a hidden Excel sheet, a PDF comment and attachment, photo GPS), `tests/test_check_open.py` (empty, cut-short PDF and ZIP, wrong endings, locked PDF, a program, HEIC, unknown files) |
| `e2e/create.spec.ts` | Create: the area with its tools in groups (For people, For the office, For slides and documents, Accounts, Coming later); scrolling stays on the page; a passphrase (5 words, capitals, a number), strength in words, Copy, R for another, fewer words, a dot, Why?; a password (length, kinds, look-alikes) and Make several with Copy all; themed passphrases (three with pictures, the added-word note, Copy) and your own words (chips, the count, eight to start, Remove). Company rules for staff are in `settings.spec.ts` |
| `e2e/create-tools.spec.ts` | The Create tools beyond the password: out-of-office (day back skips the weekend, inside and outside replies, Copy), calendar invite (.ics with the right UTC time), fix copied text (joined lines, counts, limit); chart (sample, chart check, description, SVG with Sora inside, PNG), timeline (milestones and phases), meeting background (1920×1080 PNG, profile photo); the five server PDFs (preview picture of page 1, then a real PDF; certificates as a ZIP); business card and receipts (text recognition answered by the test, since the test server has no Tesseract: marked fields block saving until checked; .vcf, .csv, a real PDF pack; mixed-currency warning) |
| `tests/test_secret_links.py`, `e2e/secret.spec.ts` | Share a secret link (FM-142): views and days run out and the ciphertext is deleted, a passphrase is checked before a view is used and five wrong tries delete it, reader and sender deleting, the sender's list, the manage key with sign-in off, bad requests, the switch; in the browser, making a link, opening it in another browser until it's gone (the server never sees the text, the key leaves the address bar), a passphrase, opening straight away without the ask-first step, and a cut-off link. |
| `tests/test_polls.py`, `e2e/polls.spec.ts` | Polls and forms (FM-141): making and checking polls, one answer per person (or browser), changing and taking back answers, public / private / anonymous (no names or times stored, the minimum before results, nothing in the audit log), results visibility, limits per choice and per day, closing by hand, time or count, editing after answers, run it again, expiry, CSV (and formula guarding), results for every type including ranked-choice rounds; in the browser, a starter to a published poll, sharing, answering, the views, a form with every type, live updates and the CSV. |
| `e2e/qr.spec.ts` | QR codes: make a link and Wi-Fi code (PNG and SVG), a wrong-looking link warned about while typing; the saved code read back by Check a QR code (a look-alike link is a Don't); a picture with no code says so. Uses the vendored libraries, so after changing them run it yourself |
| `tests/test_check_open.py`, `test_check_inspect.py`, `test_check_email.py`, `test_check_link.py` | The Check area's server checks: why a file won't open (and the fixes, incl. OpenDocument, web pages saved as PDF, only known endings for the rename); a document before sending (comments, tracked changes, hidden text deleted not revealed, footnotes, hidden sheets, PDF attachments, photo GPS; the clean copy); is this email real (aligned SPF/DKIM, results the sender wrote ignored, brand look-alikes, Reply-To, links, company domains); a link or file (never "safe", disguised programs, macros, sign-in pages, locked archives) |
| `tests/test_create_pdf.py` | The Create PDFs: Code 128 table checked against the format's rules; notice in Sora; sheets (sign in and slots, bad numbers refused); certificates (one PDF or a ZIP); cards and badges; labels on Avery sheets with QR; bad requests |
| `tests/test_card_read.py`, `tests/test_receipt_read.py` | Business cards and receipts without Tesseract: sorting lines into fields, marking what the reader wasn't sure of (a B in a phone number, a split email, an ambiguous date, no Total line), Tesseract TSV grouping, straightening a 4° tilt, the PDF pack. The real reads are checked against the Docker image (see below) |
| `tests/test_demo_site.py` | The public demo site build (FM-119): the product page at the root, every link, font and script found, the app's About links pointing back |
| `e2e/edit.spec.ts` | The Edit page: tools grouped by what you have; added photos filter the grid with a best match, a quick tool runs from its page and goes back to All Edit tools; a tool picked first asks for the right file; a hands-on tool opens full screen and Back shows its page. The older specs open Edit at `/#edit` and wait on `main[data-files]` for files added there |
| `e2e/convert.spec.ts` | The Convert page: drop zone, common jobs and the from/to table; what dragging in says; a mixed batch (which files each format applies to, the left-out file, convert, results, Save all, start again); a common job into one PDF handed off to Edit; a logo traced to SVG with Undo after removing a file; browser mode leaves out formats that need the server. |
| `e2e/filemill.spec.ts` | Layout (no horizontal scroll or clipped buttons), theme, convert and More options, every tool panel (crop, cut out, trace, adjust, rename, PDF pages, split, compress, protect, redact), shrink to a target size (server and browser), sign a PDF (drawn signature placed with the keyboard, date, text, typed signature and initials), blur or pixelate (server and browser), before/after preview for Compress and Resize (sizes change with quality, divider, no preview for HEIC), crop handles and Free shape (corner, edge, Alt+arrows), combined Cut out selections (Shift to add, Subtract button; server and browser), the workspace (hand-off, zoom, switching files, Back keeps the work, results inside), Images → one PDF, tools shown per file type, server errors, rejection, HEIC and PDF previews, paste, drag from another web page (copied, blocked, own page ignored), editor link, Download all (one ZIP / one folder, no overwrites), drop overlay, reduced motion, browser mode; app moments (welcome card, `?` shortcuts and Alt+2, Undo after removing a file, the header at 640 px, Ctrl+K plain words such as "under 2 MB", a failed-job card, the admin's notice, losing and regaining the server with a fake clock, the 404 page, Try a sample) |

## Text recognition in the Docker image

Tesseract isn't installed on a development PC, so the business card and receipt readers are tested in two halves: the rules
on lines of words (`tests/test_card_read.py`, `tests/test_receipt_read.py`), and a real read against the running image. The
image's file system is read-only, so send a generated photo over HTTP instead of copying it in: `uv run python
tests/fixtures/make_card.py card.jpg`, sign in (the dev override uses trial sign-in), then `curl -b cookies -F file=@card.jpg
http://localhost:8000/api/create/card`. A receipt is checked the same way at `/api/create/receipt`.

## Fixtures (`tests/fixtures/`, small and committed)

| File | Exercises |
| --- | --- |
| `photo.heic` | HEIC decoding; grainy enough that both Chromium and the server class it as a photo (~1200 colours vs the 700 cutoff) |
| `photo_rotated.jpg` | EXIF orientation 6 is applied (300×200 stored, 200×300 upright; red half on top) |
| `logo_transparent.png` | Alpha flattening; transparency kept by grayscale and adjust; trim with nothing to trim |
| `logo_padded.png` | Trim removes the transparent border |
| `anim.gif` | First-frame rule and note |
| `scan.tiff` | Two-page TIFF: TIFF input, several pages in one PDF |
| `two_pages.pdf` | PDF → ZIP of pages, previews, PDF tools in the browser tests |
| `agreement.pdf` | Mock 3d's agreement (name, phone, email, account number) plus a picture-only page, for Redact PDF in the browser tests |
| `icon.ico` | ICO via the fallback |
| `fake.png` | A text file renamed: sniffing must reject it (415) |
| `huge_dims.png` | Over the pixel limit |
| `empty.txt` | Empty / unknown type |

Prefer generating fixtures with `tests/fixtures/make_fixtures.py` so they can be rebuilt; commit the outputs. PDF tool tests build their own small PDFs in the test (five pages with links and bookmarks; a photo scan) so each case is easy to read.

## Layers

- **Unit:** every input × every `FMTS` output; orientation; JPG alpha flattening; each tool's params and edge cases; JS parity for crop (`cropRect()`), adjust (`adjustMatrix()`) and cut-out (`cutoutBox()`, `wandFull()`), with the JS results computed in Node and stored in the test; limits; the cleanup TTL.
- **API:** status codes and exact `detail` text from [api.md](api.md); `Content-Disposition` names; `X-FileMill-Note`; audit lines.
- **E2E:** desktop only. Every spec runs at 1440×900 in light and dark; `desktop-sizes.spec.ts` checks 1366×768, 1440×900, 1920×1080, a 1024×768 window and 200% zoom (no sideways scrolling, no clipped buttons, Choose files on the first screen). Chromium only, so far. Screenshots go in `e2e/screenshots/`.
