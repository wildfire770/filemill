# Architecture

## Overview

FileMill is a single FastAPI service that serves a one-page front end and a small API. All processing happens on the server it runs on: no outbound network calls, no third-party converters.

```
 Browser (web/)                             FastAPI (app/)
 ┌──────────────────────────────────┐       ┌───────────────────────────────────────────────┐
 │ index.html, styles.css, theme.js │ GET / │ main.py        routes, intake, static         │
 │ app.js        state + render     │──────▶│ audit.py       audit log + metrics            │
 │ filemill-engine.js  convert      │ /api/*│ scan.py        ClamAV gate   sniff.py  bytes  │
 │ filemill-tools.js   tools        │       │ imaging.py, convert.py, combine.py, tools.py  │
 │ filemill-save.js    Download all │◀──────│ pdftools.py, ocr.py, office.py, preview.py    │
 │ filemill-search.js  Ctrl+K       │ file, │ jobs.py + worker.py   jobs in worker processes│
 │ filemill-password.js Create pw   │ JSON  │ auth.py, history.py, admin_settings.py,       │
 │ filemill-check.js   scam, links  │       │ branding.py, fairuse.py, mcp.py, assistants.py│
 │ filemill-qr.js      QR codes     │       │ Check: checks.py, inspect_doc.py,             │
 │ filemill-create.js  text, .ics   │       │        email_check.py, file_check.py          │
 │ filemill-picture.js charts, pics │       │ Create: create_pdf.py, card_read.py,          │
 │ filemill-polls.js + pollviz.js   │       │         receipt_read.py   (fonts/: Sora TTF)  │
 │ filemill-secret.js secret links  │       │ polls.py (polls.db), secret_links.py          │
 │ vendor/ Preact + htm, QR libs    │       │         (secrets.db), both in the data folder │
 └──────────────────────────────────┘       │ storage.py temp dirs + TTL   config/errors.py │
                                            └───────────────────────────────────────────────┘
```

The page has four areas (Convert, Edit, Check, Create), an Admin page and the app moments around them (sign-in,
search, notes, help). Each area's tools are listed in [development.md](development.md#current-behaviour); build plans for the
Check and Create areas are in [plans/](plans/).

## Modes

On load the page calls `detectServer()`, which requests `GET /api/health`. `?mode=browser` forces browser mode (used by the E2E suite and the GitHub Pages demo).

| Mode | When | Behaviour |
| --- | --- | --- |
| **server** | `/api/health` returns 200 | Conversions and tools go to the API, except Rename files, which never uploads anything. |
| **browser** | No server is reachable | Canvas fallback: convert between PNG, JPG, WEBP and BMP, and the picture tools (crop, resize, compress, clean, trim, adjust) plus Rename files. In Check, the scam message check, link checks and QR codes; in Create, everything except the PDFs, business cards and receipts. Anything else says it needs the server. |

The footer always shows the current mode.

A picture dragged from another web page is copied by the browser, never the server (FM-068): FileMill's server makes no outbound calls. If the other site doesn't allow copying, the page asks people to save the picture first.

When the browser can't decode a file in server mode, the page calls `POST /api/preview` for its size, transparency, photo/graphic kind and a thumbnail. That drives the row thumbnail, the crop stage and the suggested format, just as `analyze()` does for files the browser can read.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Python backend, one module per concern (see diagram) |
| `web/` | Static front end. `app.js` is one Preact component ([ADR 0002](decisions/0002-preact-htm.md)); the `filemill-*.js` modules are framework-free logic (conversion, tools, search, passwords, checks, QR codes, the Create tools' text and pictures); `filemill-save.js` is "Download all" (one folder picker, or one ZIP); `about/` is the product page |
| `tests/` | pytest unit and API tests; `tests/fixtures/` holds small committed sample files |
| `e2e/` | Playwright specs; screenshots go in `e2e/screenshots/` (git-ignored) |
| `design/` | Read-only handoff material and the redesign mocks |
| `scripts/` | `install-docker.ps1`; `build_demo_site.py` for the public demo site (FM-119) |
| `docs/` | This documentation |

## Request flow (every `POST /api/...` job)

1. Refuse at once if the request doesn't declare its size (411) or the declared size is already over the limit (413), before the body is read.
2. Stream each upload to a per-request temp dir, enforcing `FILEMILL_MAX_MB` per file.
3. `scan.py` streams it to ClamAV (clamd INSTREAM). Infected: 422; no clean verdict: 503. Either way the job dir is deleted.
4. `sniff.py` identifies the type from magic bytes; a mismatch gives 415.
5. Check the engine is available for that type, or return 501.
6. Run the job in a worker process (below) with a 60-second timeout (300 s for text recognition). If it fails, the job dir is deleted at once.
7. Return the file with `Content-Disposition` and an optional `X-FileMill-Note`. Previews, page thumbnails, the Check area's verdicts and the Create tools' readings return JSON and delete the job dir straight away; the Create PDFs go straight back without being stored.
8. A successful result stays on disk until the TTL sweep (every 5 minutes) deletes anything older than `FILEMILL_TTL_MIN`.
9. `audit.py` writes one JSON line for the request and updates the counters behind `GET /api/metrics`.

The upload is never modified. File names, file contents and tool settings (such as a PDF password) are never logged; the audit line records only the kind of job, sizes, result and the request id ([operations.md](operations.md)).

Each job runs in its own worker process (`app/worker.py`, FM-092), forked on Linux from a pre-loaded fork server: a memory cap and a CPU cap, no network, and killed at the time limit (504) rather than left running. A crash inside an image or PDF library fails only that job. `FILEMILL_ISOLATION=thread` runs jobs in the server process instead, for local development and most tests. Entry points that cross into a worker are named functions in `app/jobs.py`.

The server adds browser security headers to every response (`SECURITY_HEADERS` in `app/main.py`): a Content-Security-Policy that allows only FileMill's own files, no inline scripts and no framing by other sites.

## Engines

| Engine | Used for | Reported in `/api/health` as |
| --- | --- | --- |
| Pillow + pillow-heif | All raster images, HEIC/HEIF, picture tools | `heic` |
| img2pdf | Pictures → PDF | `pdf` |
| PyMuPDF | PDF → pictures, combine, split, page organizer, compress, protect, redact, previews ([ADR 0003](decisions/0003-pdf-engine.md)) | `pdf` |
| vtracer | Trace to SVG (pictures → SVG paths) | n/a (always installed) |
| ImageMagick | Fallback for ICO and odd TIFFs | n/a |
| Tesseract + OCRmyPDF | Searchable PDF, Copy text ([app/ocr.py](../app/ocr.py)); Business card to a contact and Receipts to an expense pack (Tesseract's word-level TSV) | `ocr` |
| PyMuPDF + Sora (TTF) | The Create PDFs: notices, sheets, certificates, badges, labels with Code 128, receipt packs ([app/create_pdf.py](../app/create_pdf.py)) | `pdf` |
| lxml, extract-msg | Check a document before sending (Office XML); Is this email real? (Outlook .msg) | n/a |
| NumPy | Straightening a tilted receipt photo (no OpenCV) | n/a |
| LibreOffice (headless) + Liberation, Carlito, Caladea fonts | Word, Excel, PowerPoint, OpenDocument and RTF → PDF, and through PDF to pictures ([app/office.py](../app/office.py)); runs in the job's worker with a profile of its own per job; `OFFICE=false` build arg leaves it out | `office` |
| FFmpeg, rembg | Planned (see [backlog](backlog.md)) | `media`, … |

## Invariants

These hold everywhere, and a test should break if any of them does:

- Python `crop` produces exactly the same rectangle as JS `cropRect()`, and `adjust_matrix()` the same colour matrix as JS `adjustMatrix()`.
- Results are deleted within TTL + 5 minutes; refused and failed jobs at once.
- Every error a user can see comes from `errors.py`, with the text from [api.md](api.md).
- No file name or file content ever reaches a log line.
