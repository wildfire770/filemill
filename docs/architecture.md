# Architecture

## Overview

FileMill is a single FastAPI service that serves a one-page front end and a small API. All processing happens on the server it runs on: no outbound network calls, no third-party converters.

```
 Browser (web/)                           FastAPI (app/)
 ┌────────────────────────────┐           ┌──────────────────────────────────────┐
 │ index.html + styles.css    │  GET /    │ main.py     routes, intake, static   │
 │ app.js     state + render  │──────────▶│ audit.py    audit log + metrics      │
 │ filemill-engine.js convert │  /api/*   │ scan.py     ClamAV gate              │
 │ filemill-tools.js  tools   │           │ sniff.py    magic bytes              │
 │ filemill-save.js Download  │◀──────────│ imaging.py  open / prepare / save    │
 │   all (folder or ZIP)      │  file +   │ convert.py  formats, PDF in/out      │
 │ vendor/ Preact + htm       │  note hdr │ combine.py  many files → one PDF     │
 └────────────────────────────┘           │ tools.py    picture tools            │
                                          │ pdftools.py PDF tools, page thumbs   │
                                          │ preview.py  size, kind, thumbnail    │
                                          │ storage.py  temp dirs + TTL sweep    │
                                          │ config.py / errors.py                │
                                          └──────────────────────────────────────┘
```

## Modes

On load the page calls `detectServer()`, which requests `GET /api/health`. `?mode=browser` forces browser mode (used by the E2E suite and the GitHub Pages demo).

| Mode | When | Behaviour |
| --- | --- | --- |
| **server** | `/api/health` returns 200 | Conversions and tools go to the API, except Rename files, which never uploads anything. |
| **browser** | No server is reachable | Canvas fallback: convert between PNG, JPG, WEBP and BMP, and the picture tools (crop, resize, compress, clean, trim, adjust) plus Rename files. PDFs, HEIC and other formats say they need the server. |

The footer always shows the current mode.

A picture dragged from another web page is copied by the browser, never the server (FM-068): FileMill's server makes no outbound calls. If the other site doesn't allow copying, the page asks people to save the picture first.

When the browser can't decode a file in server mode, the page calls `POST /api/preview` for its size, transparency, photo/graphic kind and a thumbnail. That drives the row thumbnail, the crop stage and the suggested format, just as `analyze()` does for files the browser can read.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Python backend, one module per concern (see diagram) |
| `web/` | Static front end. `app.js` is one Preact component ([ADR 0002](decisions/0002-preact-htm.md)); `filemill-engine.js` and `filemill-tools.js` are framework-free logic shared by server and browser modes; `filemill-save.js` is "Download all" (one folder picker, or one ZIP) |
| `tests/` | pytest unit and API tests; `tests/fixtures/` holds small committed sample files |
| `e2e/` | Playwright specs; screenshots go in `e2e/screenshots/` (git-ignored) |
| `design/` | Read-only handoff material |
| `docs/` | This documentation |

## Request flow (every `POST /api/...` job)

1. Refuse at once if the request doesn't declare its size (411) or the declared size is already over the limit (413), before the body is read.
2. Stream each upload to a per-request temp dir, enforcing `FILEMILL_MAX_MB` per file.
3. `scan.py` streams it to ClamAV (clamd INSTREAM). Infected: 422; no clean verdict: 503. Either way the job dir is deleted.
4. `sniff.py` identifies the type from magic bytes; a mismatch gives 415.
5. Check the engine is available for that type, or return 501.
6. Run the job in the thread pool with a 60-second timeout. If it fails, the job dir is deleted at once.
7. Return the file with `Content-Disposition` and an optional `X-FileMill-Note`. Previews and page thumbnails return JSON and delete the job dir straight away.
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
| Tesseract + OCRmyPDF | Searchable PDF, Copy text ([app/ocr.py](../app/ocr.py)) | `ocr` |
| LibreOffice, FFmpeg, rembg | Planned (see [backlog](backlog.md)) | `office`, `media`, … |

## Invariants

These hold everywhere, and a test should break if any of them does:

- Python `crop` produces exactly the same rectangle as JS `cropRect()`, and `adjust_matrix()` the same colour matrix as JS `adjustMatrix()`.
- Results are deleted within TTL + 5 minutes; refused and failed jobs at once.
- Every error a user can see comes from `errors.py`, with the text from [api.md](api.md).
- No file name or file content ever reaches a log line.
