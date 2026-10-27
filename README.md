# FileMill

Internal file converter and edit tools (FastAPI + plain ES modules).

**Status:** repo scaffold only. Building has not started.

**Documentation:** start at [`docs/README.md`](docs/README.md). Work is tracked in [`docs/backlog.md`](docs/backlog.md).

- Build plan: `design/BUILD-PLAN.md` (do the phases in order)
- Visual/interaction spec: `design/FileMill B5.dc.html` (Ink brand, 2e wordmark from `design/FileMill Logo.dc.html`)
- Tools server contract: `design/TOOLS-API.md`
- Front-end engine modules (ported as-is): `web/filemill-engine.js`, `web/filemill-tools.js`

## Notes before Phase 1
These are tracked as FM-001 to FM-004 in the backlog.
- `detectServer()` in `filemill-engine.js` still probes `/api/demo/samples/field.jpg`; the plan says `/api/health`. Switch it to `/api/health`.
- `convert()` posts the field `format`; the plan says `to`. The server should accept both, or change the client.
- The hero image (`tractor.png`) was left out because it's a watermarked stock image. A replacement goes in `web/img/hero.png`.
- `uv` is not installed on this machine yet (`pip install uv` or the official installer).

## Setup (once built)
    uv sync
    uv run uvicorn app.main:app
    uv run python -m pytest -q
