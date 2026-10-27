# 0001: FastAPI backend with a framework-free front end

- **Status:** accepted
- **Date:** 2026-10-26

## Context

The design is one page with three steps. The handoff ships plain ES modules (`filemill-engine.js`, `filemill-tools.js`) and the image and PDF tooling is best in Python.

## Decision

- Backend: Python 3.12, FastAPI, uvicorn, managed with `uv`; pytest for tests.
- Engines: Pillow + pillow-heif, img2pdf, PyMuPDF; ImageMagick as a fallback.
- Front end: plain HTML, CSS and ES modules served by FastAPI. If a framework becomes necessary, use Preact or Svelte and keep the same markup.
- The design runtime (`support.js`) is not shipped.

## Consequences

- No build step for v1; the static files are served as they are.
- State management is hand-rolled (one state object + `render()`), which is fine at this size and gets revisited if the page grows.
