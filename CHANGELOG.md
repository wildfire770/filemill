# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow semver once v1 ships.

## [Unreleased]

### Added (2026-10-27)
- **Adjust photo** (FM-050, mock 4a): brightness, contrast, saturation and warmth, five presets, and a before/after divider; works with or without the server.
- **Protect PDF** (FM-057, mock 6c): watermark, page numbers and an AES-256 open password.
- **Rename files** (FM-061, mock 6d): bulk renaming with `{name}`, `{n}` and `{date}`, a live preview and clash checks; nothing is uploaded.
- Edit tools are grouped under Pictures, PDF and Any file when files of different kinds are added.

### Fixed (2026-10-27)
- Files added while an earlier batch was still being read could land in the middle of that batch (and so in the wrong place in a combined PDF). Each batch is now listed in order straight away.
- **Quick wins** (mocks 3c and 6e):
  - Crop & rotate: 3:2 shape, Flip ↔ / Flip ↕ / Grayscale, and "Frame each file separately" (FM-062, FM-063).
  - Convert: "More options" for JPG/WEBP quality, PDF page resolution and icon sizes; ICO is now an output format (FM-065).
  - Paste files or screenshots with Ctrl+V (FM-076).
  - Optional "Advanced editor" link card for power users via `FILEMILL_EDITOR_URL` (FM-082).
- **IT readiness** (v1.5 small items):
  - Audit log: one JSON line per job on stdout, never file names or contents; optional user from a sign-in proxy header (`FILEMILL_AUDIT`, `FILEMILL_USER_HEADER`).
  - `GET /api/metrics`: usage counters in Prometheus format (`FILEMILL_METRICS`).
  - [Install guide](docs/install.md) with a production compose file (ClamAV + HTTPS), proxy settings, sizing and a go-live checklist; GitHub workflow to publish the image to GHCR on a version tag.
  - Licensed under AGPL-3.0 ([ADR 0004](docs/decisions/0004-licence.md)), with `THIRD_PARTY_NOTICES.md`.
  - README: "What FileMill is not", screenshots, licence; [comparison](docs/comparison.md) with similar tools; GitHub Pages demo workflow (browser mode).
- **PDF tools** in Edit, shown when PDFs are added (picture tools for pictures, both for a mix; each tool skips files it doesn't fit):
  - **PDF pages** (FM-054, mock 4b): page cards to select, drag to reorder, rotate, delete, move earlier or later, with undo. Saves a new PDF and keeps links and bookmarks.
  - **Split PDF** (FM-055): every page as its own PDF, pull out pages into one PDF, or split into parts. Pages typed like `1-3, 5, 8-`.
  - **Compress PDF** (FM-064): Smallest / Balanced / Best quality, shrinking the photos and scans inside while text stays sharp. Gives the original back if it isn't smaller.
  - `POST /api/pdf/thumbs` for the organizer's page thumbnails.
- **Images → one PDF** (FM-053, and the combine half of FM-055): `POST /api/combine` puts pictures and PDFs, in the order you choose, into one PDF with a bookmark per file. Choosing PDF for two or more files now offers "One PDF per file" or "All in one PDF", with a reorder list. The tool card is live in server mode.
- [ADR 0003](docs/decisions/0003-pdf-engine.md): the PDF tools are built on PyMuPDF rather than running Stirling-PDF behind FileMill (FM-091).

### Fixed
- "Download all" opened a save dialog for every file. It now asks once: in Chrome and Edge you pick one folder and every file is saved there (existing files are never overwritten; clashes become "name (2).ext"). Other browsers get one ZIP, `FileMill files.zip`. A note confirms where the files went.

### Added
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

### Changed
- `detectServer()` now uses `/api/health`; `convert()` sends `to` and returns `{ blob, name, note }`. Server error `detail` text is shown word for word.

## 2026-10-26: scaffold
- Repo scaffold, design handoff in `design/`, documentation in `docs/`.
