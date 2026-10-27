# Testing

## Commands

```
uv run python -m pytest -q     # unit + API
npx playwright test            # end-to-end (from e2e/)
```

## Fixtures (`tests/fixtures/`, small and committed)

| File | Exercises |
| --- | --- |
| `photo.heic` | HEIC decoding |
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
