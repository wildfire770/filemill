# HTTP API

Same-origin JSON and multipart. The front end depends on these paths and shapes, so any change needs a matching change in `web/` and in this file.

## `GET /api/health`

```json
200 {"ok": true, "deployed": false,
     "engines": {"heic": true, "pdf": true, "office": false, "media": false},
     "editor": {"url": "https://pdf.corp.example.com/", "label": "Advanced editor"},
     "limits": {"max_mb": 50, "max_pixels": 80000000, "ttl_min": 60},
     "scan": {"enabled": true, "ok": true}}
```

`editor` is `null` unless `FILEMILL_EDITOR_URL` is set; the page then adds a link card for power users (FM-082). `scan.ok` is a live `PING` to clamd (`null` when scanning is off). Any 200 means server mode. `engines` drives the "Available / Not yet" labels in the formats catalog (`pdf` also lets PDFs past the page's file check). `deployed` (from `FILEMILL_DEPLOYED`) switches the page copy to "Runs on company servers".

## `POST /api/preview`

Multipart: `file`. For files the browser can't decode (HEIC, most TIFFs, PDF), the page asks the server to measure them. The upload goes through the same intake as convert (size limit, malware scan, byte sniffing) and is deleted as soon as the answer is sent.

```json
200 {"w": 4032, "h": 3024, "alpha": false, "kind": "photo", "thumb": "data:image/jpeg;base64,…", "pages": 2}
```

- `w`, `h`: upright size in pixels (EXIF orientation applied). For a PDF, the first page's size at 200 DPI, which is what it converts to.
- `alpha`, `kind`: the same measurement as `analyze()` in `filemill-engine.js` (transparent if any sampled alpha < 250; `photo` if > 700 distinct 15-bit colours in a 48×48 sample). Sampling copies Chrome's canvas downscale, so the server and browser agree on the suggested format.
- `thumb`: upright, longest side ≤ 800 px. PNG when transparent, otherwise JPEG.
- `pages`: PDF only.

Errors are the same as for convert. The page shows them in the file's row and rejects the file.

## `POST /api/convert`

Multipart form:

| Field | Required | Value |
| --- | --- | --- |
| `file` | yes | The upload |
| `to` | yes | Format id: `png`, `jpg`, `webp`, `pdf`, `tiff`, `gif`, `bmp`, `ico` |
| `quality` | no | 40–100, JPG and WEBP output only (defaults 90 and 85) |
| `dpi` | no | `72`, `200` (default) or `300`: resolution PDF pages are rendered at when converting a PDF to pictures |
| `ico_sizes` | no | Comma-separated subset of `16,24,32,48,64,128,256` (default `16,32,48,256`). ICO output squares the picture on a transparent canvas; sizes bigger than the picture are left out, with a note |

Invalid `quality`, `dpi` or `ico_sizes`: 400 `The convert settings weren't valid. Reload the page and try again.` The page sends these only from "More options" (FM-065) and only once someone changes them.

`format` is accepted as an alias for `to`, and `jpeg` for `jpg`. The page sends `to`.

PDF input is accepted for any image output. PDF → PDF returns the original with the note "Already a PDF. You get the original."

**Success:** the converted file, with the correct `Content-Type` and `Content-Disposition: attachment; filename="{base}.{ext}"`. Optionally an `X-FileMill-Note` header with one short sentence.

**Conversion rules**

- Apply `ImageOps.exif_transpose` first.
- JPG/BMP output: flatten transparency onto white. Note: "Transparency replaced with white for JPG."
- Animated GIF/WEBP to a still format: first frame only, with a note.
- PDF output: one page per image (img2pdf), page size = image size at 150 DPI.
- PDF input: the first page at 200 DPI; for several pages, a ZIP of all pages with a note.
- Keep the ICC profile. Drop EXIF only in `clean`.

## `POST /api/tools/{tool}`

Multipart: `file`, plus `params` (a JSON string). Params are validated with Pydantic and unknown keys are rejected. The source format is kept unless noted.

| Tool | Params | Behaviour |
| --- | --- | --- |
| `crop` | `ratio` (`orig`,`sq`,`32`,`43`,`169`), `scale` 0.3–1, `cx`,`cy` 0–1, `rot` (multiple of 90), `flipH`, `flipV`, `gray` (booleans) | EXIF transpose, rotate, then flips in screen space (after rotation, so `flipH` always mirrors left-right as seen), then the rect from `cropRect()`, then grayscale with Rec. 709 weights (as CSS `grayscale()`), keeping transparency. The page can send a different frame per file ("Frame each file separately") |
| `resize` | `max` 16–10000 | `thumbnail((max,max), LANCZOS)`. If already smaller: the original, with note "Already {N} px or smaller. You get the original." |
| `compress` | `quality` 40–95 | JPEG/WEBP `quality=`; PNG `optimize=True`. If it isn't smaller: the original, with note "Already as small as it gets. You get the original." |
| `clean` | none | Re-save without EXIF/XMP/IPTC, keeping ICC. Note: "Location, camera and date data removed." |
| `trim` | none | Alpha bbox. JPG/BMP sources return PNG. No transparent edges: the original, with note "No transparent edges found. You get the original." |
| `adjust` | `b`, `c`, `s`, `w` (brightness, contrast, saturation, warmth), each −50…50, default 0 | One 3×4 colour matrix on RGB (brightness, then contrast, then CSS `saturate()`, then warmth: red ×(1+w/200), blue ×(1−w/200)), applied with Pillow; transparency kept. `adjustMatrix()` in `filemill-tools.js` is the same function (parity test) and drives the preview's SVG `feColorMatrix`. All zero: the original, with note "No changes made. You get the original." |

**PDF tools** take one PDF each (a picture gets 415 "This tool works on PDFs. Pictures have their own tools."):

| Tool | Params | Behaviour |
| --- | --- | --- |
| `split` | `mode`: `each` (default), `extract` or `ranges`; `ranges`: text like `1-3, 5, 8-` (≤ 200 chars; `8-` = to the end, `-3` = 1–3; commas, semicolons or spaces separate groups) | `each`: a ZIP with one PDF per page (`{base}_page1.pdf`…, zero-padded to the page count's width, so `page01` from 10 pages), or the original for a one-page PDF. `extract`: one PDF with the listed pages in the listed order, `{base}_pages_1-3_5.pdf`. `ranges`: a ZIP with one PDF per group, `{base}_split.zip`; a single group gives a single PDF. Bad text: 400 `Type the pages like this: 1-3, 5, 8-`; pages outside the PDF: 400 `Pages "{group}" aren't in this PDF. It has {N} pages.` |
| `pdfcompress` | `level`: `small`, `balanced` (default) or `light` | Resamples images above 110/170/240 DPI down to 96/144/200 DPI as JPEG at quality 60/75/85, then rewrites the file compactly (object streams, deflate, clean). Text and vector art are untouched. Not at least 2% smaller: the original, with note "Already as small as it gets. You get the original." |
| `pages` | `pages`: 1–300 entries `{"n": original page number, "rot": multiple of 90}` in the new order (pages left out are deleted) | `select()` keeps links and bookmarks that point at kept pages; `rot` adds to the page's own rotation. Unchanged order and no rotation: the original, with note "No changes made. You get the original." A page number beyond the PDF: 400 as for invalid params. |
| `protect` | `watermark` (≤ 24 chars, empty = none), `numbers`: `off`, `left`, `center` or `right`, `password` (empty = none, else 8–128 chars); at least one must be on | Diagonal watermark at 22% opacity, sized to fit; footer `{page} / {pages}`; both upright on rotated pages. Password: AES-256 with the same open and owner password, never stored or logged; note "Keep the password safe: FileMill doesn't store it, so it can't be recovered." Output `{base}_protected.pdf` |

Output names: `{base}_{cropped|resized|compressed|clean|trimmed|adjusted}.{ext}`; PDF tools as above, plus `{base}_compressed.pdf` and `{base}_organized.pdf`.

Output format: the source format for PNG, JPG, WEBP, BMP, TIFF and GIF (first frame only); HEIC stays HEIC; ICO becomes PNG. The bulk renamer (FM-061) never calls the server: it renames copies in the browser, for pictures and PDFs alike. Picture tools only accept pictures; a PDF gets 415 "The edit tools work on pictures. Convert this file first." The page only offers the tools that fit the added files and skips the rest.

## `POST /api/pdf/thumbs`

Multipart: `file` (a PDF). For the page organizer. Same intake as convert; the upload is deleted as soon as the answer is sent.

```json
200 {"pages": [{"w": 150, "h": 200, "thumb": "data:image/jpeg;base64,…"}, …]}
```

Thumbnails are upright (the page's own rotation applied) with the longest side 200 px. Over 300 pages: 413 `The page organizer handles up to 300 pages. Split this PDF first.` A picture: 415 as for the PDF tools.

## `POST /api/combine`

Multipart: `files`, repeated 2–50 times, in page order. Pictures and PDFs can be mixed. Every file goes through the same intake as convert (size limit per file, malware scan, byte sniffing), and an error names the file it's about.

- Pictures become pages exactly as in convert to PDF (EXIF orientation, 150 DPI, transparency on white, multi-page TIFF → several pages).
- PDFs are copied page for page, keeping links and annotations. Their own bookmarks are nested under the file's bookmark.
- The result has one top-level bookmark per file, named after it.

**Success:** `application/pdf`, `filename="{first file's base}_combined.pdf"`, plus `X-FileMill-Note` when a picture lost transparency or animation.

| Case | Status | `detail` |
| --- | --- | --- |
| Fewer than 2 files | 400 | `Add at least two files to combine.` |
| More than 50 files | 413 | `Combine up to 50 files at a time.` |
| Office, video or audio file | 415 | `{name}: Only pictures and PDFs can go into one PDF.` |
| Any per-file error (size, type, password, damaged, malware) | as below | `{name}: {detail}`, e.g. `Q3 report: This PDF is password-protected. Remove the password and try again.` |

## `GET /api/metrics`

Prometheus text format (`text/plain; version=0.0.4`): job, error, input-type and byte counters since the process started. 404 when `FILEMILL_METRICS=false`. Metric names and labels: [operations.md](operations.md). Every `POST /api/...` request also writes one audit line, described there too.

## Errors

All errors are JSON `{"detail": "..."}`. The page shows `detail` word for word. Route-specific errors (combine, PDF tools, convert options) are listed with their routes above. A failed job's upload is deleted at once.

| Case | Status | `detail` |
| --- | --- | --- |
| Over size limit | 413 | `This file is over {N} MB. Try a smaller one.` Checked from the declared request size before the body is read, and again per file while saving |
| Upload that doesn't declare its size (no `Content-Length`) | 411 | `FileMill couldn't tell how big this upload is. Try again from the FileMill page.` Browsers always declare it |
| Combine request over 50 files' worth | 413 | `These files add up to over {N} MB. Combine fewer at a time.` |
| Unknown type | 415 | `FileMill can't read this kind of file yet.` |
| Engine missing | 501 | `{Type} files need {engine} on the server. Not set up yet.` |
| Corrupt file | 422 | `This file looks damaged and couldn't be opened.` |
| Unknown format id | 400 | `Unknown format "{to}".` |
| Over pixel limit | 413 | `This picture is over {N} megapixels. Try a smaller one.` |
| Password-protected PDF | 422 | `This PDF is password-protected. Remove the password and try again.` |
| Fully transparent (trim) | 422 | `The picture is fully transparent.` |
| Invalid tool params | 400 | `The {tool} settings weren't valid. Reload the page and try again.` |
| Unknown tool | 404 | `Unknown tool "{tool}".` |
| PDF tool given a picture | 415 | `This tool works on PDFs. Pictures have their own tools.` |
| Picture tool given a PDF | 415 | `The edit tools work on pictures. Convert this file first.` |
| Took over 60 s | 504 | `This file took too long to process. Try a smaller one.` |
| Malware found | 422 | `This file was blocked because it contains malware. It has been deleted.` |
| Scanner unavailable | 503 | `FileMill can't check files for viruses right now, so it isn't accepting uploads. Try again in a few minutes.` |

The page shows the server's `detail` after "Didn't work." in the file's row.

## Adding an endpoint or tool

1. Add a section or row here.
2. Add the `TOOLS` entry in `web/filemill-tools.js`.
3. Add a fixture and tests (see [testing.md](testing.md)).
4. Update the backlog item and the CHANGELOG.
