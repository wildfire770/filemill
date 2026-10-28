# FileMill

Internal file converter with simple picture and PDF tools. One page and three steps (add files → choose → download), served by a small FastAPI app. Everything runs on the server it's deployed to: no outside converter sites and no outbound network calls.

## Why FileMill

Most people at work only need simple things: turn an iPhone photo into something that opens, shrink a picture for email, crop a logo, combine a few scans into a PDF. Today that means installing a desktop tool on every computer, using outside converter websites (which sends company files to strangers), or buying PDF licences for features nobody uses.

Professional suites like Acrobat and Photoshop are mostly advanced features that everyday staff never touch. The 10% they do use (merge or sign a PDF, crop a photo, shrink a file) is often the whole reason a company pays for licences. FileMill delivers that 10%, made easy.

FileMill is one internal intranet site the company hosts itself. Everyone gets the same simple tools in the browser, nothing is installed on their computers, and files never leave company servers. The idea came from local, single-computer file tools such as filee.sh; FileMill offers the same convenience, centrally hosted for a whole business.

### What FileMill is not

- **Not a Photoshop or Acrobat replacement.** It does the handful of everyday jobs (convert, crop, shrink, combine, split, rearrange pages) and leaves the advanced 90% out on purpose. Power users keep their full editors.
- **Not a 1,000-format converter.** Tools like ConvertX and Transmute cover far more formats. FileMill covers the formats office staff actually meet (iPhone photos, scans, screenshots, PDFs) and does them well, with plain-language messages.
- **Not a file store.** Results are deleted after an hour, nothing is shared, and there are no folders or accounts inside FileMill. Sign-in uses the company directory (LDAP/Active Directory), a trial password for pilots, or a sign-in proxy.
- **Not a cloud service.** It runs on the company's own server, and files are never sent to an outside conversion service. (FileMill itself only talks to the services IT points it at, such as the company directory and ClamAV; a picture dragged in from another website is fetched by the person's browser, not the server.)

How FileMill compares with similar tools: [docs/comparison.md](docs/comparison.md).

**Documentation:** start at [`docs/README.md`](docs/README.md). Work is tracked in [`docs/backlog.md`](docs/backlog.md).

## Screenshots

| Convert in three steps | Combine pictures and PDFs |
| --- | --- |
| ![FileMill home page with the three-step converter](docs/img/home-light.png) | ![Choosing All in one PDF, with a reorder list](docs/img/combine-light.png) |
| **PDF page organizer (dark theme)** | **Redact a PDF** |
| ![PDF page cards with Rotate, Delete and Undo](docs/img/pdf-pages-dark.png) | ![Redact PDF: found phone number, email and account number marked on the page](docs/img/redact-light.png) |

FileMill is for **desktop browsers** (Chrome and Edge first; tested in Chromium) and aims for WCAG 2.2 AA ([accessibility statement](docs/accessibility.md)). There's no phone or tablet layout; windows from 1024 px wide and 200% zoom are supported.

**Product page:** `/about/` explains FileMill for IT, with a live in-browser demo ([docs/landing.md](docs/landing.md)).

**Demo:** the page can run without a server ("browser mode", common picture formats only, nothing uploaded). `.github/workflows/demo.yml` publishes it to GitHub Pages when started by hand.

## Setup

Needs Python 3.12 and [uv](https://docs.astral.sh/uv/).

```
uv sync
uv run uvicorn app.main:app --reload
```

Open http://localhost:8000. Add `?mode=browser` to the URL to try the in-browser fallback without the server.

## Tests

```
uv run python -m pytest -q                 # unit + API (235 tests)

cd e2e
npm install
npx playwright install chromium
npx playwright test                        # E2E at 1440×900 in light and dark, plus other desktop sizes and 200% zoom
```

E2E starts its own server on port 8766 and saves screenshots to `e2e/screenshots/`. Rebuild the test fixtures with `uv run python tests/fixtures/make_fixtures.py`.

## Docker

**Installing on a company server?** Follow [docs/install.md](docs/install.md). This section is for running it on your own PC.

Install Docker Desktop once. This script puts the program and all Docker data on `L:\Docker` (pass `-Root D:\Docker` for another drive):

```
powershell -ExecutionPolicy Bypass -File scripts/install-docker.ps1
```

Docker Desktop must be running (bottom-left says **Engine running**) before any `docker` command works.

### Everyday commands

Run these from this folder:

| Task | Command |
| --- | --- |
| Start, or rebuild after code changes | `docker compose up --build -d` |
| Check it's up (look for `healthy`) | `docker compose ps` |
| Watch the logs (Ctrl+C to stop watching) | `docker compose logs -f filemill` |
| Stop | `docker compose down` |
| Open a shell inside the container | `docker compose exec filemill sh` |

FileMill runs at http://localhost:8000. Results are kept inside the container, so `down` also clears them. The image is `python:3.12-slim` with ImageMagick, runs as a non-root user and has a healthcheck on `/api/health`.

### Malware scanning (ClamAV)

Every upload is scanned by ClamAV before anything reads it (`app/scan.py`), checked against real ClamAV 1.4 on 2026-10-28 (FM-049b): the EICAR test file is blocked, a 49 MB upload is scanned, and an upload over ClamAV's own limit is refused with its own message. The plain `docker-compose.yml` leaves it off for quick local trials; the overlay below and the [install guide](docs/install.md)'s production setup switch it on.

> **Before deploying to a company server** (`FILEMILL_DEPLOYED=true`), run with ClamAV. A deployed server refuses to start without a scanner, unless `FILEMILL_SCAN=off` is set on purpose.

To run with ClamAV:

```
docker compose -f docker-compose.yml -f docker-compose.clamav.yml up --build -d
```

The first start waits a few minutes while ClamAV downloads its virus definitions, and ClamAV needs about 1–3 GB of RAM (about 1 GB measured at rest). `curl localhost:8000/api/health` should then show `"scan": {"enabled": true, "ok": true}`. ClamAV accepts uploads up to 100 MB by default (`StreamMaxLength`); raise it to match if an admin sets a bigger upload limit on the Settings tab.

### Disk space

Docker images and data live in `L:\Docker\wsl`. To see usage or clean up:

| Task | Command |
| --- | --- |
| See what Docker is using | `docker system df` |
| Remove the ClamAV image (377 MB) if you only run without scanning | `docker image rm clamav/clamav:1.4` |
| Remove old build layers and stopped containers | `docker system prune` |

## Current behaviour

**Routes** (full contract in [docs/api.md](docs/api.md))

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Server mode check, engine availability, deployed flag, limits, malware-scan status, optional editor link |
| `POST /api/convert` | `file` + `to` (`png`, `jpg`, `webp`, `pdf`, `tiff`, `gif`, `bmp`, `ico`); optional `quality`, `dpi`, `ico_sizes` |
| `POST /api/combine` | `files` (2–50, in order): pictures and PDFs into one PDF |
| `POST /api/tools/{tool}` | `file` + `params` JSON; picture tools `crop`, `resize`, `compress`, `clean`, `trim`, `adjust`, `cutout`, `trace`; PDF tools `split`, `pdfcompress`, `pages`, `protect`, `redact` |
| `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/logout` | Sign-in (`FILEMILL_AUTH`: `off`, `trial` or `ldap`) |
| `GET /api/me/jobs`, `GET /api/admin/usage`, `GET /api/admin/audit[.csv]` | Your recent jobs; Usage and Audit log for admins (403 for anyone else) |
| `GET /api/brand.css`, `GET /api/brand/logo` | Company colours and logo (`FILEMILL_BRAND_*`) |
| `POST /api/pdf/thumbs` | Page thumbnails for the PDF page organizer |
| `POST /api/pdf/find` | Page pictures and suggested marks (phone numbers, emails, account numbers, typed names) for Redact PDF |
| `GET /api/metrics` | Usage counters (Prometheus format); see [docs/operations.md](docs/operations.md) |
| `GET /` | The page (`web/`) |

**Inputs:** HEIC/HEIF, PNG, JPG, WEBP, GIF, BMP, TIFF, ICO and PDF, identified by their bytes, not their extension. Drag them in (including pictures dragged from another web page, when that site allows copying), choose them, or paste with Ctrl+V (screenshots get a name like `Pasted image 2026-10-27 154210.png`).

**Limits** (environment variables, see [docs/configuration.md](docs/configuration.md))

| Limit | Default |
| --- | --- |
| Upload size | 50 MB per file (`FILEMILL_MAX_MB`) |
| Picture size | 80 megapixels (`FILEMILL_MAX_PIXELS`) |
| Result lifetime | 60 minutes, swept every 5 minutes (`FILEMILL_TTL_MIN`) |
| Time per file | 60 seconds |
| Combine | Up to 50 files at once |
| PDF page organizer | Up to 300 pages |
| Redact PDF | Up to 100 pages |
| Malware scan | Off by default. Every upload goes through ClamAV when `FILEMILL_CLAMD` is set (see `docker-compose.clamav.yml`); required when deployed |

**Crop & rotate** also flips and turns pictures grey, offers 3:2, and can keep a separate frame for each file. **More options** on Convert sets JPG/WEBP quality, PDF page resolution and icon sizes.

**Images → one PDF:** pick PDF for two or more files and choose "All in one PDF" (PDFs can go in too), or use the tool card.

**PDF tools:** add PDFs and choose Edit: **PDF pages** (reorder, rotate, delete, with undo), **Split PDF** (every page, pull out pages, or split into parts), **Protect PDF** (watermark, page numbers, open password), **Redact PDF** (find phone numbers, emails, account numbers and typed names, or drag boxes; really deletes what's underneath and checks it's gone) and **Compress PDF** (three levels). Server mode only.

**Trace to SVG** (logos and signatures to a scalable SVG, in colour or black and white; server only). **Cut out** (a lasso, freehand or point by point, and a magic wand for plain areas such as a backdrop; keep inside or outside, soft edge, see-through PNG or white JPG, masked at full resolution), **Adjust photo** (brightness, contrast, saturation, warmth, five presets, before/after) and **Rename files** (a pattern with `{name}`, `{n}` and `{date}`, done in the browser) work in both server and browser mode.

**Planned tools** (shown greyed out on the page): searchable PDF. The formats catalog also lists Office, video and audio as "Not yet". See the [backlog](docs/backlog.md) for build notes.

## Layout

```
app/      FastAPI backend: main (routes), config, storage, sniff, imaging, convert, combine, tools, pdftools, preview, scan, audit, errors
web/      Static page: index.html, styles.css, app.js, filemill-engine.js, filemill-tools.js, filemill-save.js,
          vendor/ (Preact + htm), fonts/ (Sora, self-hosted), img/, icons
tests/    pytest suite and fixtures
e2e/      Playwright suite
design/   Read-only design handoff (B5 is the visual spec)
docs/     Documentation
```

## Licence

FileMill is licensed under the [GNU Affero General Public License v3.0](LICENSE). Companies can use, self-host and modify it freely. If you offer a modified version to other people over a network, you must offer them its source. Third-party components and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Why AGPL: [ADR 0004](docs/decisions/0004-licence.md).
