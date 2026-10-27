# FileMill: build plan for the repo

This is a handoff guide for building FileMill as a real app from the design prototypes in this project. Do the phases in order and finish each phase's checks before starting the next.

## 0. Source files to hand over

| File | What it is | Use it as |
| --- | --- | --- |
| `FileMill B5.dc.html` | Current page design: converter, edit tools, tools grid, formats, light/dark, 4 brands (Ink is the chosen default) | **The visual and interaction spec.** Match layout, copy, states and animation timings. |
| `FileMill Logo.dc.html` | Logo component; variant `word` is the chosen 2e wordmark | Port to an SVG component plus a static favicon |
| `filemill-engine.js` | Format list (`FMTS`), catalog (`CATALOG`), file sniffing (`kindOfFile`), `analyze`, `recommend`, `warning`, browser conversion, `detectServer`, `kb` | Port as-is to a front-end module (it is plain ES) |
| `filemill-tools.js` | Edit tools: crop, resize, compress, clean, trim; `cropRect`, `resizeDims` | Port as-is; the Python side must reproduce `cropRect` exactly |
| `TOOLS-API.md` | Server contract for `/api/tools/{tool}` | Backend spec |
| `FileMill Tools Research.dc.html` | Mocks for later tools: adjust photo (4a), PDF page organizer (4b), lasso cut-out (5a), redaction, crop variants | Phase 5+ reference only |
| `assets/tractor.png` | Hero illustration | **Replace before release**: it is a watermarked stock image |

Ignore the older A, B, B2, B3, B4 and `Sandhills FileMill` files. They are history and still carry the old branding.

Reading `.dc.html` files: the markup between `<x-dc>` and `</x-dc>` is the template (`{{ name }}` holes are values from `renderVals()`). The `<script data-dc-script>` block holds the logic class. Port the template to real components; don't ship the DC runtime (`support.js`).

## 1. Stack and repo layout

- **Backend:** Python 3.12, FastAPI, uvicorn, managed with `uv`. Tests with pytest.
- **Image engine:** Pillow, pillow-heif (HEIC/HEIF), with ImageMagick as a fallback for ICO and odd TIFFs.
- **PDF engine:** img2pdf (images to PDF), pikepdf (page operations, later), PyMuPDF (rasterising a PDF to images, redaction later).
- **Front end:** plain HTML + CSS + ES modules, served by FastAPI as static files. No framework is required; the design is one page with three steps. If the team wants a framework, use a small one (Preact/Svelte) and keep the same markup.
- **Later engines (not in v1):** LibreOffice headless (Office docs), FFmpeg (video/audio), Tesseract via OCRmyPDF (searchable PDF), rembg (background removal).

```
filemill/
  pyproject.toml
  README.md
  app/
    main.py            # FastAPI app, routes, static mount
    config.py          # env settings
    storage.py         # temp dirs, 1-hour cleanup
    sniff.py           # magic-byte detection, size limits
    convert.py         # format conversion
    tools.py           # crop/resize/compress/clean/trim
    errors.py          # user-facing error messages
  web/
    index.html
    styles.css         # tokens + base, see section 3
    app.js             # page logic, ported from B5 renderVals
    filemill-engine.js # copied from prototype
    filemill-tools.js  # copied from prototype
    logo.svg  favicon.svg  favicon-32.png  apple-touch-icon.png
    img/hero.png       # replacement for tractor.png
  tests/
    fixtures/          # sample files, see section 6
    test_health.py  test_convert.py  test_tools.py  test_sniff.py  test_cleanup.py
  e2e/
    playwright.config.ts  filemill.spec.ts
```

## 2. Backend API

The front end already calls these endpoints. Keep the paths and shapes exactly.

### `GET /api/health`
`200 {"ok": true, "engines": {"heic": true, "pdf": true, "office": false, "media": false}}`.
`detectServer()` in the engine treats any 200 as "server mode". The `engines` map drives the "Available / Not yet" labels; see Phase 4.

### `POST /api/convert`
Multipart: `file`, `to` (format id from `FMTS`: `png`, `jpg`, `webp`, `pdf`, `tiff`, `gif`, `bmp`).
Returns the converted file as the body with the right `Content-Type` and `Content-Disposition: attachment; filename="{base}.{ext}"`.
Optional header `X-FileMill-Note` with one short sentence (e.g. "Transparency replaced with white for JPG.").
Errors: `4xx/5xx` with `{"detail": "..."}`. The front end shows `detail` verbatim, so write it for people (see 2.4).

Conversion rules:
- Always apply `ImageOps.exif_transpose` first so phone photos aren't sideways.
- JPG/BMP output: flatten transparency onto white and add the note.
- Animated GIF/WEBP to a still format: first frame, plus a note.
- PDF output: one page per image via img2pdf, page size = image size at 150 DPI.
- PDF input (scan to image): first page at 200 DPI via PyMuPDF; if multiple pages, return a ZIP of all pages and a note.
- Keep the ICC profile; drop EXIF only in `clean`.

### `POST /api/tools/{tool}`
See `TOOLS-API.md`. Tools: `crop`, `resize`, `compress`, `clean`, `trim`.
`params` is a JSON string. Validate with Pydantic; reject unknown keys.
`crop` must use the same maths as `cropRect()` in `filemill-tools.js` (rotate first, then frame relative to the rotated image). Write a unit test that checks Python and JS agree on 5 fixed inputs (precompute the JS outputs and store them in the test).

### 2.4 Error messages (user-facing)
| Case | Status | `detail` |
| --- | --- | --- |
| Over size limit | 413 | `This file is over {N} MB. Try a smaller one.` |
| Unknown type | 415 | `FileMill can't read this kind of file yet.` |
| Type known but engine missing | 501 | `{Type} files need {engine} on the server. Not set up yet.` |
| Corrupt file | 422 | `This file looks damaged and couldn't be opened.` |
| Unknown format id | 400 | `Unknown format "{to}".` |

### 2.5 Storage and safety
- Limits from env: `FILEMILL_MAX_MB` (default 50), `FILEMILL_MAX_PIXELS` (default 80 MP; set `Image.MAX_IMAGE_PIXELS`).
- Sniff by magic bytes, not by extension. Reject files whose bytes don't match a supported type.
- Write uploads and results to a temp dir per request (`FILEMILL_TMP`, default the system temp dir). Never modify the upload.
- Delete results after 1 hour: a background task every 5 minutes removes files older than `FILEMILL_TTL_MIN` (default 60). The page copy says "Deleted after 1 hour", so this must hold.
- No outbound network calls. No logging of file contents or names beyond a request id.
- Run conversions in a thread pool (`run_in_threadpool`) with a per-job timeout of 60 s.
- CORS: off by default (same origin). `FILEMILL_CORS_ORIGINS` for dev only.

## 3. Front end

### 3.1 Brand: Ink (chosen)
Typeface **Sora** 400/500/600/700/800 (self-host the woff2 files; no Google Fonts call in production).
Logo: **2e wordmark**. "FileMill" in Sora 800, letter-spacing −0.03em, both i's dotless (`ı`) with a lime square dot (0.2em, radius 0.04em). Icon: indigo rounded square (radius 9/32), white "F" stroke, lime square bottom right. Export the exact SVG from `FileMill Logo.dc.html` (`isWord` branch) as `favicon.svg`, plus PNG 32 and 180.

Tokens (CSS custom properties; names follow daisyUI so a later daisyUI/Tailwind move is a rename-free swap):

| Token | Light | Dark |
| --- | --- | --- |
| `--band` | #221E5C | #14123A |
| `--onBand` | #FFFFFF | #ECEBFA |
| `--onBandMuted` | #CFCCF2 | #ABA8D6 |
| `--bandTint` | rgba(255,255,255,.09) | rgba(255,255,255,.05) |
| `--color-base-100` | #FFFFFF | #16142E |
| `--color-base-200` | #F6F6FB | #0D0C1F |
| `--color-base-300` | #ECECF6 | #1F1C3D |
| `--line` | #DCDBEC | #2E2A55 |
| `--color-base-content` | #15132E | #ECEBFA |
| `--muted` | #575573 | #A3A0C8 |
| `--color-primary` / `--brand` | #4B3FD6 | #A49CFF |
| `--color-primary-content` | #FFFFFF | #120F33 |
| `--tint` | #E6E3FB | #26225A |
| `--accent` | #C6F24E | #C6F24E |
| `--color-success` / `--okTint` | #1F6B48 / #E5F2EA | #7AD3A4 / #14302A |
| `--color-warning` / `-content` | #FFF3D6 / #6B4A00 | #2C2513 / #F4CB6B |
| `--color-error` / `--errTint` | #A12622 / #FBE9E7 | #FF9A90 / #3A1E1C |

Lime is decorative only (logo dots and icon). Never put text on lime or lime text on white.
Theme: follow `prefers-color-scheme`, toggle in the header, persist in `localStorage['filemill-theme']`, set `data-theme` on `<html>`.
Radius 12px for cards and buttons, 10px for small controls, 999px for pills. Shadows: `--shadow` from B5. Shaded backgrounds rather than thin outlines.
Icons: Lucide, inlined SVG, 2px stroke. Only the icons already used in B5.

### 3.2 Page structure (match B5 top to bottom)
1. Sticky header: thin band strip ("Internal file tools" + status note), wordmark, nav (Convert, How it works, Tools, Formats) with a sliding underline on the section in view, theme toggle.
2. Hero band: headline, subline, one-time HEIC→PNG demo card on the left; converter card on the right.
3. Converter card: 3-step stepper (progress bars that fill and turn green when done; earlier steps clickable).
   - **Step 1, add files:** large drop zone that shrinks once files are added; drop works anywhere on the page with a full-screen overlay; file rows with thumbnail, meta, remove; rejected rows tinted with the reason.
   - **Step 2, choose:** "Convert format / Edit" switch with a sliding thumb. Convert: 4-segment common formats (PNG, JPG, WEBP, PDF) with a sliding highlight, "More" pills (TIFF, GIF, BMP), suggested-format tip, heads-up warning. Edit: 5 tool tiles, then the selected tool's panel (crop stage with drag + centre snap, shape, frame size, rotate, per-file preview; resize presets + custom; compress slider; clean and trim explanations).
   - **Step 3, download:** progress bar while working, a success check that pops in, total size before/after, one Download button or "Download all", per-file rows with Save links and notes.
4. Trust strip: deleted after 1 hour, originals untouched, where it runs.
5. Edit tools grid: the 5 live tools (clicking opens the converter with that tool chosen) + planned tools greyed out.
6. Formats catalog from `CATALOG`.
7. Footer: "FileMill · internal file tools" + mode text.

### 3.3 Behaviour rules
- Port `renderVals()` from B5 into `app.js` as a single state object + `render()`; all derived values (step labels, button labels, totals) come from the same functions.
- Server mode vs browser mode: on load call `detectServer`. Server mode sends everything to the API. Browser mode uses canvas for PNG/JPG/WEBP/BMP and shows "needs the server" for the rest. Show the mode in the footer.
- Process files one at a time, with a minimum 450 ms per file, so the progress reads as progress.
- Output names: convert `{base}.{ext}`; tools `{base}_{cropped|resized|compressed|clean|trimmed}.{ext}`.
- Results are object URLs; revoke them on "Start with new files".

### 3.4 Animation rules
- Every animation plays once in response to something. No infinite loops.
- Hero demo: plays once on load (blur→sharp, HEIC→PNG label swap, progress fill), 3.4 s, after a 0.8 s delay.
- Easing `cubic-bezier(.3,.7,.2,1)`, 0.35–0.45 s for movement; 0.2 s for colour.
- `prefers-reduced-motion: reduce` → all durations 1 ms; the demo shows its end state.

### 3.5 Accessibility
- Hit targets ≥ 44 px (40 px for secondary pills).
- Text contrast ≥ 4.5:1 in both themes (check `--muted` on `--color-base-300`).
- Stepper is an `<ol>`; current step has `aria-current="step"`. Toggles use `aria-pressed`. The file list and step 3 status are `aria-live="polite"`.
- Visible `:focus-visible` ring (3 px, `--brand`).
- The crop stage needs keyboard control: arrow keys move the frame 2%, Shift+arrow 10%.

## 4. Phases

**Phase 1: Skeleton (½ day)**
FastAPI app, `/api/health`, static mount of `web/`, port the B5 markup and styles with Ink tokens, theme toggle, logo + favicons.
Done when: the page renders at 1440 and 375 px matching B5, both themes.

**Phase 2: Convert (1–2 days)**
`sniff.py`, `convert.py`, `/api/convert`, error table, temp storage + 1-hour cleanup, front end wired to the server.
Done when: every pair in section 6 converts; error cases return the right messages; cleanup test passes.

**Phase 3: Edit tools (1–2 days)**
`tools.py`, `/api/tools/{tool}`, crop parity test with JS, front-end panels wired.
Done when: each tool works in server and browser mode on the fixtures; "returns original" notes appear where expected.

**Phase 4: Status and rollout (½ day)**
Drive the catalog's "Available / Not yet" from `/api/health` `engines`. Set `deployed` copy ("Runs on company servers") from an env flag `FILEMILL_DEPLOYED`. Dockerfile (python:3.12-slim + libheif + ImageMagick), healthcheck, README.
Done when: `docker run` serves the app; README "Current behaviour" lists routes and limits.

**Phase 5+: Next tools (from the research page; build one at a time)**
1. Adjust photo + before/after compare (4a): brightness, contrast, saturation, warmth, 5 presets. Pillow `ImageEnhance`.
2. Cut out (5a): freehand and point lasso in the browser; send the polygon to the server for full-resolution output. Background removal (rembg) shown as planned until installed.
3. Images → one PDF, PDF pages organizer (4b) with pikepdf, then combine/split.
4. PDF redaction (PyMuPDF `add_redact_annot` + `apply_redactions`, then verify the text is gone).
5. Office docs (LibreOffice), searchable PDF (OCRmyPDF), media (FFmpeg).
Each new tool: add to `TOOLS` in `filemill-tools.js`, a section in `TOOLS-API.md`, a fixture, a test, and move it out of the "planned" list.

## 5. Config

| Env | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_MAX_MB` | 50 | Upload limit per file |
| `FILEMILL_MAX_PIXELS` | 80000000 | Decompression-bomb guard |
| `FILEMILL_TTL_MIN` | 60 | Result lifetime |
| `FILEMILL_TMP` | system temp | Working directory |
| `FILEMILL_DEPLOYED` | false | Switches prototype copy to "Runs on company servers" |
| `FILEMILL_CORS_ORIGINS` | empty | Dev only |

## 6. Tests

Fixtures (small, committed): `photo.heic`, `photo_rotated.jpg` (EXIF orientation 6), `logo_transparent.png`, `logo_padded.png` (transparent border), `anim.gif`, `scan.tiff`, `two_pages.pdf`, `icon.ico`, `fake.png` (text file renamed), `huge_dims.png` (over the pixel limit), `empty.txt`.

- **Unit (pytest):** every input × every output in `FMTS`; orientation applied; JPG flattens alpha; each tool's params and edge cases (resize smaller than limit, compress not smaller, trim without alpha); crop parity with JS; sniffing rejects `fake.png`; limits return 413; cleanup deletes files older than TTL.
- **API:** status codes and `detail` text from table 2.4; `Content-Disposition` names.
- **E2E (Playwright):** at 1440×900 and 375×812, in both themes: add files → convert → download; edit → crop → download; drag-drop overlay appears; reduced-motion shows the demo's end state; no horizontal scroll; no clipped buttons. Save screenshots to `e2e/screenshots/`.
- Commands: `uv run python -m pytest -q`, `npx playwright test`.

## 7. Definition of done for v1
- Phases 1–4 complete; all tests green.
- Page matches B5 (Ink brand, 2e logo) at 1440 and 375 px in light and dark.
- No Sandhills references, no external network calls, no watermarked images.
- README covers setup (`uv sync`, `uv run uvicorn app.main:app`), Docker, env vars, routes, limits and the planned-tools list.


## Admin-only views (FM-072, FM-098)

- The sign-in proxy sends the user's email and groups in headers. Users in the group set by `FILEMILL_ADMIN_GROUP` are admins.
- `GET /api/admin/usage` and `GET /api/admin/audit` return **403** for anyone else. Hiding the tabs in the UI doesn't count as protection on its own.
- Non-admins get `GET /api/me/jobs`: their own last 20 jobs only (time, tool, sizes, result).
- Audit lines never include file names or contents, admin or not.
- Tests: a non-admin calling either admin endpoint gets 403; `/api/me/jobs` never returns another user's rows.
