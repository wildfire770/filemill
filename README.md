# FileMill

Internal file converter with crop, resize, compress and clean-up tools. One page and three steps (add files → choose → download), served by a small FastAPI app. Everything runs on the server it's deployed to: no outside converter sites and no outbound network calls.

**Documentation:** start at [`docs/README.md`](docs/README.md). Work is tracked in [`docs/backlog.md`](docs/backlog.md).

## Setup

Needs Python 3.12 and [uv](https://docs.astral.sh/uv/).

```
uv sync
uv run uvicorn app.main:app --reload
```

Open http://localhost:8000. Add `?mode=browser` to the URL to try the in-browser fallback without the server.

## Tests

```
uv run python -m pytest -q                 # unit + API (111 tests)

cd e2e
npm install
npx playwright install chromium
npx playwright test                        # E2E at 1440×900 and 375×812, light and dark
```

E2E starts its own server on port 8766 and saves screenshots to `e2e/screenshots/`. Rebuild the test fixtures with `uv run python tests/fixtures/make_fixtures.py`.

## Docker

Install Docker Desktop once. This script puts the program and all Docker data on `L:\Docker` (pass `-Root D:\Docker` for another drive):

```
powershell -ExecutionPolicy Bypass -File scripts/install-docker.ps1
```

Then, from this folder:

```
docker compose up --build
```

This starts FileMill on http://localhost:8000. Malware scanning is off by default (backlog FM-049b). To add a ClamAV container that scans every upload before it's accepted, use `docker compose -f docker-compose.yml -f docker-compose.clamav.yml up --build`; the first start waits a few minutes for virus definitions. The FileMill image is `python:3.12-slim` with ImageMagick, runs as a non-root user and has a healthcheck on `/api/health`.

## Current behaviour

**Routes** (full contract in [docs/api.md](docs/api.md))

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Server mode check, engine availability, deployed flag, limits |
| `POST /api/convert` | `file` + `to` (`png`, `jpg`, `webp`, `pdf`, `tiff`, `gif`, `bmp`) |
| `POST /api/tools/{tool}` | `file` + `params` JSON; tools `crop`, `resize`, `compress`, `clean`, `trim` |
| `GET /` | The page (`web/`) |

**Inputs:** HEIC/HEIF, PNG, JPG, WEBP, GIF, BMP, TIFF, ICO and PDF, identified by their bytes, not their extension.

**Limits** (environment variables, see [docs/configuration.md](docs/configuration.md))

| Limit | Default |
| --- | --- |
| Upload size | 50 MB per file (`FILEMILL_MAX_MB`) |
| Picture size | 80 megapixels (`FILEMILL_MAX_PIXELS`) |
| Result lifetime | 60 minutes, swept every 5 minutes (`FILEMILL_TTL_MIN`) |
| Time per file | 60 seconds |
| Malware scan | Off by default. Every upload goes through ClamAV when `FILEMILL_CLAMD` is set (see `docker-compose.clamav.yml`); required when deployed |

**Planned tools** (shown greyed out on the page): images → one PDF, PDF pages, protect a PDF, searchable PDF, redact a PDF. The formats catalog also lists Office, video and audio as "Not yet". See the [backlog](docs/backlog.md) for build notes.

## Layout

```
app/      FastAPI backend: main (routes), config, storage, sniff, imaging, convert, tools, errors
web/      Static page: index.html, styles.css, app.js, filemill-engine.js, filemill-tools.js,
          vendor/ (Preact + htm), fonts/ (Sora, self-hosted), img/, icons
tests/    pytest suite and fixtures
e2e/      Playwright suite
design/   Read-only design handoff (B5 is the visual spec)
docs/     Documentation
```
