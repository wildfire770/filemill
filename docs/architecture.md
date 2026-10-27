# Architecture

## Overview

FileMill is a single FastAPI service that serves a one-page front end and a small conversion API. All processing happens on the server it runs on: no outbound network calls, no third-party converters.

```
 Browser (web/)                         FastAPI (app/)
 ┌──────────────────────────┐           ┌──────────────────────────────┐
 │ index.html + styles.css  │  GET /    │ main.py   routes, static     │
 │ app.js   state + render  │──────────▶│ sniff.py  magic bytes        │
 │ filemill-engine.js       │  /api/*   │ imaging.py open/prepare/save │
 │ vendor/ Preact + htm     │           │ convert.py  Pillow, img2pdf, │
 │ filemill-tools.js        │◀──────────│             PyMuPDF          │
 └──────────────────────────┘  file +   │ tools.py  crop/resize/...    │
                               note hdr │ storage.py temp + TTL sweep  │
                                        │ errors.py  user-facing text  │
                                        └──────────────────────────────┘
```

## Modes

On load the page calls `detectServer()`, which requests `GET /api/health`. `?mode=browser` forces browser mode (used by the E2E suite).

| Mode | When | Behaviour |
| --- | --- | --- |
| **server** | `/api/health` returns 200 | All conversions and tools go to the API. |
| **browser** | No server is reachable | Canvas fallback for PNG/JPG/WEBP/BMP only. Other formats show "needs the server". |

The footer always shows the current mode.

When the browser can't decode a file in server mode, the page calls `POST /api/preview` for its size, transparency, photo/graphic kind and a thumbnail. That drives the row thumbnail, the crop stage and the suggested format, just as `analyze()` does for files the browser can read.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Python backend (one module per concern, see diagram) |
| `web/` | Static front end. `app.js` is one Preact component ([ADR 0002](decisions/0002-preact-htm.md)); `filemill-engine.js` and `filemill-tools.js` are framework-free logic shared by server and browser modes; `filemill-save.js` is "Download all" (one folder picker, or one ZIP) |
| `tests/` | pytest unit and API tests; `tests/fixtures/` holds small committed sample files |
| `e2e/` | Playwright specs; screenshots go in `e2e/screenshots/` (git-ignored) |
| `design/` | Read-only handoff material |
| `docs/` | This documentation |

## Request flow (`POST /api/convert`)

1. Stream the upload to a per-request temp dir, enforcing `FILEMILL_MAX_MB`.
2. `scan.py` streams it to ClamAV (clamd INSTREAM). Infected: 422; no clean verdict: 503. Either way the job dir is deleted.
3. `sniff.py` identifies the type from magic bytes; a mismatch gives 415.
4. Check the engine is available for that type, or return 501.
5. Run the conversion in the thread pool with a 60-second timeout.
6. Return the file with `Content-Disposition` and an optional `X-FileMill-Note`.
7. The result stays on disk until the TTL sweep (every 5 minutes) deletes anything older than `FILEMILL_TTL_MIN`.

The upload is never modified. File names and contents are never logged; only a request id is.

## Engines

| Engine | Used for | Reported in `/api/health` as |
| --- | --- | --- |
| Pillow + pillow-heif | All raster images, HEIC/HEIF | `heic` |
| img2pdf | Images → PDF | `pdf` |
| PyMuPDF | PDF → images, later redaction | `pdf` |
| ImageMagick | Fallback for ICO and odd TIFFs | n/a |
| LibreOffice, FFmpeg, OCRmyPDF, rembg | Planned (see [backlog](backlog.md)) | `office`, `media`, … |

## Invariants

These hold everywhere, and a test should break if any of them does:

- Python `crop` produces exactly the same rectangle as JS `cropRect()`.
- Results are deleted within TTL + 5 minutes.
- Every error a user can see comes from `errors.py`, with the text from [api.md](api.md).
