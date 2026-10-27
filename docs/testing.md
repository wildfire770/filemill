# Testing

## Commands

```
uv run python -m pytest -q     # unit + API

cd e2e && npm install && npx playwright install chromium   # once
npx playwright test            # end-to-end; starts its own server on :8766
```

| File | Covers |
| --- | --- |
| `tests/test_health.py` | Health shape, deployed flag, static page, request id |
| `tests/test_sniff.py` | Magic bytes for every fixture and family; rejects `fake.png` and `empty.txt` |
| `tests/test_convert.py` | Every input × every output, orientation, alpha, animation, PDF in/out, filenames, original untouched |
| `tests/test_errors.py` | Every row of the error table with its exact text |
| `tests/test_tools.py` | Crop parity with JS (5 cases), each tool's normal and "returns original" paths |
| `tests/test_cleanup.py` | TTL sweep |
| `tests/test_preview.py` | Preview for HEIC, rotated JPG, transparent PNG, TIFF, large images and PDF; errors; nothing left on disk |
| `tests/test_scan.py` | ClamAV gate against a fake clamd: clean, infected, scanner down, bad replies, startup rules |
| `e2e/filemill.spec.ts` | Layout (no horizontal scroll or clipped buttons), theme, convert, crop, tool cards, server errors, rejection, HEIC and PDF previews, Download all (one ZIP / one folder, no overwrites), drop overlay, reduced motion, browser mode |

## Fixtures (`tests/fixtures/`, small and committed)

| File | Exercises |
| --- | --- |
| `photo.heic` | HEIC decoding; grainy enough that both Chromium and the server class it as a photo (~1200 colours vs the 700 cutoff) |
| `photo_rotated.jpg` | EXIF orientation 6 is applied |
| `logo_transparent.png` | Alpha flattening, trim with nothing to trim |
| `logo_padded.png` | Trim removes the transparent border |
| `anim.gif` | First-frame rule and note |
| `scan.tiff` | TIFF input |
| `two_pages.pdf` | PDF → ZIP of pages |
| `icon.ico` | ICO via the fallback |
| `fake.png` | A text file renamed: sniffing must reject it (415) |
| `huge_dims.png` | Over the pixel limit |
| `empty.txt` | Empty / unknown type |

Prefer generating fixtures with a script in `tests/fixtures/make_fixtures.py` so they can be rebuilt; commit the outputs.

## Layers

- **Unit:** every input × every `FMTS` output; orientation; JPG alpha flattening; each tool's params and edge cases; crop parity with JS (5 precomputed `cropRect()` results stored in the test); limits; the cleanup TTL.
- **API:** status codes and exact `detail` text from [api.md](api.md); `Content-Disposition` names; `X-FileMill-Note`.
- **E2E:** 1440×900 and 375×812, light and dark. Covers convert → download, edit → crop → download, the drag-drop overlay, reduced-motion end state, no horizontal scroll and no clipped buttons. Screenshots go in `e2e/screenshots/`.
