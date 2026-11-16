# HTTP API

Same-origin JSON and multipart. The front end depends on these paths and shapes, so any change needs a matching change in `web/` and in this file.

## `GET /api/health`

```json
200 {"ok": true, "deployed": false,
     "engines": {"heic": true, "pdf": true, "office": true, "media": false},   # office: LibreOffice is in the image (FM-058)
     "editor": {"url": "https://pdf.corp.example.com/", "label": "Advanced editor"},
     "limits": {"max_mb": 50, "max_pixels": 80000000, "ttl_min": 60, "session_hours": null},   # session_hours when sign-in is on
     "scan": {"enabled": true, "ok": true},
     "notice": null,   # the admin's notice for everyone (Admin page), or null
     "password_rules": null,   # Create a password: {"min", "upper", "lower", "number", "symbol", "phrase"} when an admin set rules (FM-121)
     "offices": [{"city": "London", "tz": "Europe/London"}],   # calendar invites (FM-129); [] when none are set
     "holidays": ["2026-12-25"],   # out-of-office return day (FM-128)
     "currency": "$",   # money in the Create tools; also how receipt dates are read
     "ocr_langs": ["eng"]}   # engines also has "ocr": true when Tesseract and OCRmyPDF are installed (FM-059, FM-112)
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
| `strip` | no | `1` leaves out the photo's details (EXIF: date, camera, GPS place). Default: kept. The page sends it when "Keep photo details" is off, which it is by default for a batch where a photo records a place (FM-143) |

`X-FileMill-Meta` (JSON) carries extras for the page: `{"unsure": [words]}` from Copy text (words read with under 70% confidence), `{"missed": {target_kb, before, after, pages, parts, part_bytes}}` when Compress PDF can't reach `target_kb` (the response is then the smallest copy, 200), and `{"parts": [{name, pages, bytes}]}` for `pdfcompress` with `target_kb` and `split` (a zip of that many PDFs).

Any single-file job also accepts `pdf_password` (form field): a locked PDF is unlocked with it for that job only, never stored or logged. Without it, a locked PDF is 422 with `X-FileMill-Locked: 1`; with a wrong one, 422 with `X-FileMill-Locked: wrong`.

Invalid `quality`, `dpi` or `ico_sizes`: 400 `The convert settings weren't valid. Reload the page and try again.` The page sends these only from "More options" (FM-065) and only once someone changes them.

`format` is accepted as an alias for `to`, and `jpeg` for `jpg`. The page sends `to`.

PDF input is accepted for any image output. PDF → PDF returns the original with the note "Already a PDF. You get the original."

**Office documents (FM-058, FM-066).** When the server has LibreOffice (`engines.office` in `/api/health`), Word, Excel and PowerPoint files (docx, doc, xlsx, xls, pptx, ppt, odt, ods, odp, rtf) are accepted for `to=pdf` (note: "Made with LibreOffice. Check the layout…"), and for `jpg`, `png` or `tiff`: a zip with a picture per page, as for a PDF. The kind is read from the file itself; the name decides only between the old binary formats. Refusals, all 422 unless noted: a password-protected document (`This document has a password…`), a ZIP that isn't a document (415), LibreOffice failing (`FileMill couldn't turn this document into a PDF…`) or running into the job time limit (`…took too long…`). Without LibreOffice: the usual "not set up on this server" message.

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
| `crop` | `ratio` (`orig`,`free`,`sq`,`32`,`43`,`169`), `scale` 0.05–1 (fixed shapes), `fw`,`fh` 0.02–1 (the frame's width and height as fractions of the turned picture, with `free`; FM-074), `cx`,`cy` 0–1, `rot` (multiple of 90), `flipH`, `flipV`, `gray` (booleans) | EXIF transpose, rotate, then flips in screen space (after rotation, so `flipH` always mirrors left-right as seen), then the rect from `cropRect()`, then grayscale with Rec. 709 weights (as CSS `grayscale()`), keeping transparency. The page can send a different frame per file ("Frame each file separately") |
| `resize` | `max` 16–10000 | `thumbnail((max,max), LANCZOS)`. If already smaller: the original, with note "Already {N} px or smaller. You get the original." |
| `compress` | `quality` 40–95, or `target_kb` 20–500000 | JPEG/WEBP `quality=`; PNG `optimize=True`. If it isn't smaller: the original, with note "Already as small as it gets. You get the original." With `target_kb` (FM-116; decimal, 2000 = 2,000,000 bytes) the quality is ignored: the highest quality 40–92 that fits, then smaller dimensions (not below 320 px on the longest side). Note `Now 1.84 MB: quality 71.` or `…: quality 40 and made smaller, 1200 x 900 px.`; already under it: the original, with note `Already under 2 MB. You get the original.`; can't get there: 422 below. Mirrored in the browser (`filemill-tools.js`) |
| `clean` | none | Re-save without EXIF/XMP/IPTC, keeping ICC. Note: "Location, camera and date data removed." |
| `trim` | none | Alpha bbox. JPG/BMP sources return PNG. No transparent edges: the original, with note "No transparent edges found. You get the original." |
| `adjust` | `b`, `c`, `s`, `w` (brightness, contrast, saturation, warmth), each −50…50, default 0 | One 3×4 colour matrix on RGB (brightness, then contrast, then CSS `saturate()`, then warmth: red ×(1+w/200), blue ×(1−w/200)), applied with Pillow; transparency kept. `adjustMatrix()` in `filemill-tools.js` is the same function (parity test) and drives the preview's SVG `feColorMatrix`. All zero: the original, with note "No changes made. You get the original." |
| `blur` | `boxes`: 1–50 `{"x0", "y0", "x1", "y1"}`, fractions 0–1 of the upright picture; `style`: `blur` (default), `pixelate` or `box` (solid black) | FM-106. Changes the pixels inside each box for good, strongly on purpose (blur radius about a sixth of the box's short side, at least 8 px; pixelate blocks at least 6 px and an eighth of the short side). Saved in the same format **without EXIF**, because a photo's EXIF can hold a small preview of the whole picture. Note `{N} areas blurred|pixelated|covered for good. Camera and location details removed too.` Mirrored in the browser (`filemill-tools.js`). Output `{base}_blurred.{ext}` |
| `trace` | `colors`: `color` (default) or `bw`; `detail`: `simple`, `balanced` (default) or `detailed` | Server only. vtracer (stacked splines) on the upright picture, at most 1200 px on the long side (note "Traced at {W} x {H} px; an SVG can be scaled to any size."). Detail sets speckle size, colour precision and layer gap: 10/4/32, 4/6/16, 2/7/8. `bw` flattens onto white and splits halfway between the darkest and lightest tone. Output `image/svg+xml`, `{base}_traced.svg`. Nothing to trace (one plain colour in `bw`): 422 `There's nothing to trace: the picture is one plain colour.` Over 15 MB of SVG: 422 `This picture has too much detail to trace. Tracing works best on logos, signatures and simple drawings.` |
| `cutout` | `points`: 3–4000 `[x, y]` pairs, the closed outline as fractions 0–1 of the upright picture (the page smooths freehand drawing first), and/or `wand`: up to 20 `[x, y]` magic-wand clicks with `tolerance` 0–100 (default 32); at least one of the two; `keep`: `in` (default) or `out`; `feather` 0–10 px; `background`: `transparent` (default) or `white`; `extra`: up to 20 more outlines, in order, each `{"op": "add"|"subtract"|"intersect", "points": [3+ points]}`, combined with the outline and wand areas before the soft edge (FM-084); with any, the result is trimmed to what's kept, as with the wand | EXIF transpose, then a full-resolution mask from the outline (Pillow `ImageDraw.polygon`, `GaussianBlur(feather)` for a soft edge), combined with any transparency already there. Magic wand: for each click, the 4-connected area where every RGBA channel is within ⌊tolerance × 2.55 + 0.5⌋ of the clicked colour, found on a copy at most 1000 px long, then grown one pixel, scaled up and kept only where the full-resolution pixel is near a clicked colour (sharp edges). The selection is the outline and the wand areas together. `in` is trimmed to the outline's box plus 2×feather (never past the picture), or with the wand to what's kept; `out` keeps the whole picture. `transparent` → PNG `{base}_cutout.png`; `white` → JPG `{base}_cutout.jpg`. `cutoutBox()` and `wandFull()` in `filemill-tools.js` are the same box and wand (parity tests). An outline with almost no area: 422 `Nothing is left inside the selection. Draw it again around the part to keep.` |

**PDF tools** take one PDF each (a picture gets 415 "This tool works on PDFs. Pictures have their own tools."):

| Tool | Params | Behaviour |
| --- | --- | --- |
| `split` | `mode`: `each` (default), `extract` or `ranges`; `ranges`: text like `1-3, 5, 8-` (≤ 200 chars; `8-` = to the end, `-3` = 1–3; commas, semicolons or spaces separate groups) | `each`: a ZIP with one PDF per page (`{base}_page1.pdf`…, zero-padded to the page count's width, so `page01` from 10 pages), or the original for a one-page PDF. `extract`: one PDF with the listed pages in the listed order, `{base}_pages_1-3_5.pdf`. `ranges`: a ZIP with one PDF per group, `{base}_split.zip`; a single group gives a single PDF. Bad text: 400 `Type the pages like this: 1-3, 5, 8-`; pages outside the PDF: 400 `Pages "{group}" aren't in this PDF. It has {N} pages.` |
| `pdfcompress` | `level`: `small`, `balanced` (default) or `light` | Resamples images above 110/170/240 DPI down to 96/144/200 DPI as JPEG at quality 60/75/85, then rewrites the file compactly (object streams, deflate, clean). Text and vector art are untouched. Not at least 2% smaller: the original, with note "Already as small as it gets. You get the original." Or `target_kb` 20–500000 (FM-116): tries `light`, `balanced`, `small`, then a smallest-possible step (80 → 72 DPI, quality 45) and returns the first that fits, with note `Now 1.62 MB, at Balanced.` |
| `pages` | `pages`: 1–300 entries `{"n": original page number, "rot": multiple of 90}` in the new order (pages left out are deleted) | `select()` keeps links and bookmarks that point at kept pages; `rot` adds to the page's own rotation. Unchanged order and no rotation: the original, with note "No changes made. You get the original." A page number beyond the PDF: 400 as for invalid params. |
| `protect` | `watermark` (≤ 24 chars, empty = none), `numbers`: `off`, `left`, `center` or `right`, `password` (empty = none, else 8–128 chars); at least one must be on | Diagonal watermark at 22% opacity, sized to fit; footer `{page} / {pages}`; both upright on rotated pages. Password: AES-256 with the same open and owner password, never stored or logged; note "Keep the password safe: FileMill doesn't store it, so it can't be recovered." Output `{base}_protected.pdf` |
| `ocr` | `lang`: installed Tesseract languages joined with `+` (default `eng`; see `ocr_langs` in `/api/health`) | FM-059. PDFs and pictures. OCRmyPDF (`--skip-text --rotate-pages --deskew`) adds an invisible text layer over scanned pages; typed pages are left as they are, and if every page already has text, you get the original with note `Every page already has text you can search and copy. You get the original.` Pictures become a one-page PDF (300 dpi if the picture has none). Note `Now you can search and copy the text. The pages look the same.` or `{n} of {total} pages were scans; those now have text you can search and copy.` Up to 200 pages; time limit `FILEMILL_OCR_TIMEOUT_S`. Output `{base}_searchable.pdf`. Without the engine: 501 `Text recognition isn't set up on this server yet (it needs Tesseract and OCRmyPDF). Ask IT.` |
| `text` | `lang` as for `ocr`; `layout`: `paragraphs` (default) or `lines` | FM-112. The text of a picture or PDF as `text/plain; charset=utf-8`, `{base}.txt`. PDF pages with text are read exactly; scanned pages and pictures through Tesseract (300 dpi). Multi-page PDFs get `--- Page n ---` headings. Note `{words} words found.` plus `Read with text recognition, so check names and numbers.` when OCR was used. No text: 422 `No text was found. If there is text, try a clearer, straighter picture.` |
| `sign` | `images`: up to 4 PNGs (base64 or `data:` URLs, each ≤ 240,000 characters, ≤ 2400 px); `items`: 1–40 `{"page", "x0", "y0", "x1", "y1"}` (fractions of the page as shown, like `redact`) with either `"image"`: an index into `images` (signature or initials, drawn by the page in the handwriting fonts) or `"text"`: up to 120 characters (a date or note) | FM-117. Each picture is re-encoded through Pillow, then placed as large as fits against the box's left edge, upright on rotated pages; text goes in as real Helvetica text in ink #1B1F5E, sized to the box. Up to 60 pages. Note `Signed: {N} items on {P} pages. This adds a picture of your signature. It isn't a certified digital signature.` Output `{base}_signed.pdf`. Nothing about the signature is kept on the server |
| `redact` | `boxes`: up to 2000 `{"page": 1-based, "x0", "y0", "x1", "y1"}`, each 0–1 as fractions of the page *as shown* (after its own rotation); usually the marks from `/api/pdf/find` plus boxes drawn by hand | PyMuPDF `apply_redactions` on every box: text under it is deleted, picture pixels blacked out, drawings fully inside it removed, and the area filled black. Links and form fields touching a box are deleted; every comment and other annotation is deleted; `scrub()` clears metadata, XMP, attachments, embedded files, JavaScript and hidden text. **Fails closed:** if any character is still inside a box afterwards, no file is returned (422 `FileMill couldn't confirm the marked text was removed, so it didn't save a copy. Ask IT to look at this PDF.`). No boxes, or only zero-size ones: 400 `Nothing is marked on this PDF, so nothing was removed. Mark what to hide, or leave this PDF out.` Note "{N} areas removed for good. Check every page before you send it." Output `{base}_redacted.pdf` |

Output names: `{base}_{cropped|resized|compressed|clean|trimmed|adjusted|cutout}.{ext}`, `{base}_traced.svg`; PDF tools as above, plus `{base}_compressed.pdf`, `{base}_organized.pdf` and `{base}_redacted.pdf`.

Output format: the source format for PNG, JPG, WEBP, BMP, TIFF and GIF (first frame only); HEIC stays HEIC; ICO becomes PNG. The bulk renamer (FM-061) never calls the server: it renames copies in the browser, for pictures and PDFs alike. Picture tools only accept pictures; a PDF gets 415 "The edit tools work on pictures. Convert this file first." The page only offers the tools that fit the added files and skips the rest.

## Sign-in, job history and branding

With `FILEMILL_AUTH` set to `trial` or `ldap` ([configuration](configuration.md#sign-in)), every `/api/` route except those marked *open* below needs a session cookie (`filemill_session`), or it returns **401** `Sign in to use FileMill.` The page then shows its sign-in card again.

| Route | Open | What it does |
| --- | --- | --- |
| `GET /api/auth/me` | yes | `{"mode": "off"\|"trial"\|"ldap", "user": {"name", "display", "admin", "via"} or null, "history": bool}` |
| `POST /api/auth/login` | yes | JSON `{"username", "password"}` (in trial mode `username` is the person's name). Sets the session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` when deployed) and returns the same body as `me`. 404 when sign-in is off |
| `POST /api/auth/logout` | yes | Clears the cookie |
| `GET /api/me/jobs` | no | `{"jobs": [...]}`: your own last 20 `convert`, `tool` and `combine` jobs, newest first, with the audit fields ([operations.md](operations.md#job-history)) |
| `GET /api/admin/usage?days=7\|30` | no, admins | `{"days", "jobs", "failed", "people", "saved_bytes", "per_tool": [{"action", "target", "n"}], "replaces": {"pdf"\|"picture"\|"convert": {"jobs", "people"}}, "prices": {"pdf", "picture", "currency"}}` (successful jobs per tool; "What FileMill replaces" counts with distinct people; seat prices are `null` until an admin sets them) |
| `GET /api/admin/audit[?problems=true]` | no, admins | `{"rows": [...]}`: the latest 200 records of every kind, including sign-ins; `problems` keeps only errors |
| `GET /api/admin/audit.csv[?problems=true]` | no, admins | Everything kept, as CSV (`filemill-audit.csv`) |
| `GET /api/brand.css` | yes | The company colours as CSS custom properties for both themes; empty without `FILEMILL_BRAND_COLOR`. Linked from `index.html` |
| `GET /api/brand/logo` | yes | The logo file, with `Content-Security-Policy: default-src 'none'` so an SVG can't run script. 404 without one |
| `GET /api/admin/branding` | no, admins | The branding in use: `{"name", "color", "strip", "logo", "custom_logo", "customised", "notes", "checks", "brand"}`; `checks` are the readability rows shown under the preview |
| `GET /api/admin/branding/check?color=%23RRGGBB` | no, admins | The colours FileMill would use for that main colour (`tokens` for both themes), `notes` and `checks`, without saving |
| `POST /api/admin/branding` | no, admins | JSON `{"name", "color", "strip"}` (empty = none). Saves and applies at once. 400 with a message for a name over 40 or strip over 60 characters, or a colour not like `#0E6E6B` |
| `POST /api/admin/branding/logo` | no, admins | Multipart `file`: PNG, JPG or WEBP up to 2 MB, re-saved as PNG (≤ 400 px). Anything else: 400 `Upload the logo as a PNG, JPG or WEBP picture.` |
| `POST /api/admin/branding/logo/remove`, `POST /api/admin/branding/reset` | no, admins | Remove the logo (also hides one set by `FILEMILL_BRAND_LOGO`); go back to the `FILEMILL_BRAND_*` defaults |

| `GET /api/admin/settings` | no, admins | `{"values", "effective", "defaults", "tools", "formats", "customised", "history", "auth"}`: what's saved (empty = default), what's in force, and the `FILEMILL_*` defaults |
| `POST /api/admin/settings` | no, admins | JSON `{"disabled_tools": [...], "disabled_formats": [...], "max_mb" 1–500, "ttl_min" 5–1440, "no_retention", "recent_in_browser", "history_days" 1–3650, "session_hours" 1–720, "editor_url", "editor_label"}`; empty numbers mean the default. Applies at once. 400 with a message for a value out of range, an editor link that isn't http(s), or everything switched off |
| `POST /api/admin/settings/reset` | no, admins | Back to the `FILEMILL_*` defaults |

History routes return 404 when sign-in is off or `FILEMILL_HISTORY_DAYS=0`; branding and settings admin routes return 404 when sign-in is off. Every branding change is in the audit log (`action` `branding`, `target` `save`, `logo`, `remove-logo` or `reset`), and every settings change too (`action` `settings`, `target` `save` or `reset`).

**Switched-off tools and formats** (FM-104) are refused by the server, not just hidden: `/api/tools/{tool}`, `/api/convert` (by output format), `/api/combine` (`combine`), `/api/pdf/thumbs` (`pages`), `/api/pdf/find` (`redact`) and `/api/pdf/sign-pages` (`sign`) return **403** `Your IT team has turned off {tool name}.` or `Your IT team has turned off converting to {FORMAT}.`

**No-retention mode** (FM-113): the job folder (upload and result) is deleted as soon as the response has been sent, instead of after `ttl_min`. Admin routes return **403** `Only FileMill admins can see this.` for everyone else: hiding the menu item isn't the protection.

| Sign-in case | Status | `detail` |
| --- | --- | --- |
| Wrong password (LDAP), unknown user, empty password or a username with other characters | 401 | `That username or password didn't work. Use the same ones as for your computer.` (the same text for all, so it doesn't reveal which usernames exist) |
| Wrong trial password | 401 | `That trial password isn't right.` |
| Trial name under 2 or over 60 characters | 400 | `Type your name (2 to 60 characters).` |
| Not in `FILEMILL_LDAP_ALLOWED_GROUP` | 403 | `Your account isn't set up to use FileMill. Ask IT to add you to the FileMill group.` |
| 5 failures for one name (or 50 from one address) in 15 minutes | 429 | `Too many tries. Wait 15 minutes, then try again.` |
| Directory unreachable, TLS failure or wrong service account | 503 | `FileMill can't reach the company directory right now. Try again in a few minutes.` |

`GET /api/health` also reports `"auth"` (the mode), `"brand"` (`{"name", "strip", "color", "logo": bool, "rev"}` or null), `"disabled"` (`{"tools": [...], "formats": [...]}` switched off by an admin) and `"retention"` (`{"none": bool, "recent_in_browser": bool}`). `limits.max_mb`, `limits.ttl_min` and `editor` reflect the admin's settings.

## `POST /api/pdf/thumbs`

Multipart: `file` (a PDF). For the page organizer. Same intake as convert; the upload is deleted as soon as the answer is sent.

```json
200 {"pages": [{"w": 150, "h": 200, "thumb": "data:image/jpeg;base64,…"}, …]}
```

Thumbnails are upright (the page's own rotation applied) with the longest side 200 px. Over 300 pages: 413 `The page organizer handles up to 300 pages. Split this PDF first.` A picture: 415 as for the PDF tools.

## `POST /api/pdf/sign-pages`

Sign a PDF (FM-117). Multipart `file` (a PDF). Returns `{"pages": [{"w", "h", "image"}]}`: each page as shown (after its own rotation), 900 px on the longest side, as a JPEG `data:` URL. Up to 60 pages (413 `Sign a PDF handles up to 60 pages. Split this PDF first.`). Nothing is kept. Counts towards fair use.

## `POST /api/pdf/find`

Multipart: `file` (a PDF) and optional `params` JSON `{"terms": [...], "images": true}`: up to 20 names or words to look for (2–100 characters each, matched as whole phrases in any case, with any spacing), and whether to send page pictures. For "Redact PDF"; nothing is changed, and the upload is deleted as soon as the answer is sent.

```json
200 {"pages": [{"text": true, "w": 707, "h": 1000, "image": "data:image/jpeg;base64,…"}, …],
     "marks": [{"page": 1, "kind": "phone", "text": "(402) 555-0148", "rect": [0.09, 0.13, 0.31, 0.15]}, …]}
```

- `kind` is `phone`, `email`, `account` (cards and accounts in groups of four, runs of 8–19 digits, IBANs, US SSNs) or `term`. Matching runs line by line over the text layer, so a match never spans two lines. Finding is a helper: the page tells people to check every page.
- `rect` is `[x0, y0, x1, y1]` as fractions of the page as shown, padded by 1 pt, ready to send back as a `redact` box.
- `text` is `false` for pages with no text layer (scans): finding can't see them, and the page says so.
- Page pictures are upright, longest side 1000 px; `"images": false` leaves them out (a new word search).
- Over 100 pages: 413 `Redact a PDF handles up to 100 pages. Split this PDF first.` A picture: 415 as for the PDF tools. Bad params: 400 `The find settings weren't valid. Reload the page and try again.`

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

## AI assistants (FM-101, [ADR 0006](decisions/0006-mcp.md))

Only with sign-in on, and only working while an admin has turned them on (`assistants` in the admin settings; `/api/health` has `"assistants": true|false`).

| Route | Who | Does |
| --- | --- | --- |
| `GET /api/assistants` | signed in | `{"enabled", "keys": [{"id", "name", "tail", "created", "last_used"}]}`: your own keys, never the keys themselves |
| `POST /api/assistants/keys` | signed in | JSON `{"name"}` (1–60 characters) → the new key's row plus `"key"`, shown this once. 403 while turned off; 400 with no name or at 10 keys |
| `POST /api/assistants/keys/{id}/remove` | signed in | Removes one of your own keys (404 otherwise) |
| `GET /api/admin/assistants` | admins | `{"keys": [... with "user"]}`: everyone's keys |
| `POST /api/admin/assistants/keys/{id}/remove`, `POST /api/admin/assistants/remove-all` | admins | Remove one key or all of them (`{"removed": n}`) |

### `POST /mcp`

MCP Streamable HTTP, protocol versions `2025-11-25`, `2025-06-18` and `2025-03-26`. Send `Authorization: Bearer fm_…`: without a valid key the answer is 401 with `WWW-Authenticate: Bearer`, and while assistants are turned off it's 403 (the `assistants_off` message below). One JSON-RPC message per request, answered with JSON. Notifications get 202. `initialize` returns an `Mcp-Session-Id`, and sending it back lets the audit log name the assistant (`via`). `GET` and `DELETE` get 405. The body is capped at four uploads' worth of base64 (413 otherwise).

- `tools/list`: the tools assistants may use now. That's `convert`, `combine`, `crop`, `resize`, `compress`, `clean`, `trim`, `adjust`, `trace`, `pages`, `split`, `protect`, `pdfcompress` and `sign`, minus any the admin unticked for assistants or switched off for everyone. Each has an `inputSchema`: `{"file": {"name", "data" (base64)}, "params": {...}}` with the same params as `/api/tools/{tool}`. `convert` takes `{"file", "to", "quality"?, "dpi"?}` and `combine` takes `{"files": [2–50 files]}`. All are marked `readOnlyHint`.
- `tools/call` → `{"content": [{"type": "text", "text": "{name} ({bytes} bytes). {note}"}, …]}`. The second item is `{"type": "image", "data", "mimeType"}` for PNG, JPG, WEBP and GIF, otherwise `{"type": "resource", "resource": {"uri": "filemill://result/{name}", "mimeType", "blob"}}`. A problem comes back as `{"isError": true, "content": [{"type": "text", "text": <the message the page would show>}]}`, including fair-use limits. An unknown tool is JSON-RPC error -32602 and an unknown method -32601.
- Each call is a normal job in the audit log and job history (`action` and `target` as on the page, plus `via`), and its folder is deleted as soon as the answer is sent.

## `GET /api/metrics`

Prometheus text format (`text/plain; version=0.0.4`): job, error, input-type and byte counters since the process started. 404 when `FILEMILL_METRICS=false`. Metric names and labels: [operations.md](operations.md). Every `POST /api/...` request also writes one audit line, described there too.

## Polls and forms (FM-141, [plans/polls.md](plans/polls.md))

A poll is a form with one question. Stored in `polls.db` in `FILEMILL_DATA_DIR`; deleted `keep_days` (1–365, default 30)
after it closes, or after its last answer if it never closes. With sign-in on, the voter is the signed-in person and
the owner manages the poll; with sign-in off, the voter is a random `filemill_voter` cookie and the poll is managed with
the key returned when it's made (send it as `X-Poll-Key`). Admins can switch the tool off (`poll`).

| Route | What |
| --- | --- |
| `POST /api/polls` | Make one: `{title, intro, thanks, questions: [...], settings: {...}}` → the poll view plus `key`. 50 open polls per person. |
| `POST /api/polls/mine` | `{keys: {id: key}}` → `{polls: [{id, title, count, created, closed, questions, names, delete_after}]}`: the person's own, plus any whose key matches. |
| `GET /api/polls/{id}?v=etag` | The poll view: `{poll, etag, manage, mine, results, results_when, auth, link}`. With `v` equal to the current `etag`: `{"same": true}` (live views ask every 4 s). |
| `POST /api/polls/{id}/answer` | `{answers: {questionId: answer}, name?}`. Answering again changes the answer (unless `change` is off). 409 once closed. |
| `POST /api/polls/{id}/withdraw` | Take your answer back. |
| `POST /api/polls/{id}/edit` · `/close` `{closed}` · `/clear` · `/delete` · `/copy` | Owner only (403 otherwise). Once answered, edits may change wording and settings, not the questions. `copy` is "Run it again": same questions and settings, no answers. |
| `GET /api/polls/{id}/answers.csv` | Owner only. A row per person (anonymous: no names, the day only, shuffled); CSV-injection safe; UTF-8 with a BOM for Excel. |
| `GET /p/{id}` | The short link: 307 to `/#create-poll/{id}`. |

Question types and their answers: `single` (an option id, or `{other}`), `multi` (a list), `yesno` (`yes`/`maybe`/`no`),
`dates` (`{slotId: yes|maybe|no}`), `rating` (1–5 or 1–10), `nps` (0–10), `ranking` (every option id, in order),
`likert` (`{statementId: 1..5 or 7}`), `number`, `words` (up to `per`), `text`. Settings: `names` (`public`,
`private`, `anonymous`), `results` (`always`, `after_vote`, `after_close`, `owner`), `change`, `closes` (ISO time),
`max_answers`, `threshold` (anonymous polls show nothing, to anyone, below it; default 3), `keep_days`.

Admins: `GET /api/admin/polls` lists every poll (title, maker, count, delete date; never answers) with secret-link
counts; `POST /api/admin/polls/{id}/delete`. Admin settings `polls_open_max` (default 50), `polls_keep_max` (365),
`polls_guests` (off) and `secret_days_max` (90). With `polls_guests` on and a poll's `guests` setting on, its page and
answering work without signing in (`GET /api/polls/{id}`, `/answer`, `/withdraw`); a guest is one browser, like sign-in off.

Anonymous polls keep no name and no time (only the day), and store the voter as an HMAC with the server's secret, so
the database can't say who answered what; the audit log records "answer" without the poll.

## Share a secret link (FM-142)

The browser encrypts the secret (AES-GCM) with a key made from 32 random bytes that live only in the link's `#` part
(`#create-secret/{id}.{key}`), plus PBKDF2-SHA256 (210,000 rounds) of the passphrase when there is one. FileMill stores
the ciphertext, the limits and, with a passphrase, a check value (SHA-256 of the key bytes and the PBKDF2 output) that
can't be computed without the link. Stored in `secrets.db`; admins can switch the tool off (`secret`).

| Route | What |
| --- | --- |
| `POST /api/secrets` | `{ct, iv, verifier?, days (1–90, 7), views (1–100, 5), step, reader_delete}` → the link's details plus `key` (to manage it with sign-in off; send as `X-Secret-Key`). |
| `GET /api/secrets/{id}` | What the reader's page shows before opening: views left, expiry, whether a passphrase is needed, who made it, or why it has gone. Never the ciphertext; doesn't use a view. |
| `POST /api/secrets/{id}/open` | `{verifier?}` → `{ct, iv, views_left, expires, reader_delete}` and one view used. A wrong check value is 403 and uses no view; the fifth wrong one deletes it (410). After the last view, or the last day, the ciphertext is deleted (410 from then on). |
| `POST /api/secrets/{id}/delete` | The sender (owner, or `X-Secret-Key`) any time; the reader only when `reader_delete` is on. |
| `POST /api/secrets/mine` | `{keys: {id: key}}` → the sender's links with views used and why each one went. A note that a link existed is kept 30 days after it goes. |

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
| Empty outline (cutout) | 422 | `Nothing is left inside the selection. Draw it again around the part to keep.` |
| Invalid tool params | 400 | `The {tool} settings weren't valid. Reload the page and try again.` |
| Unknown tool | 404 | `Unknown tool "{tool}".` |
| PDF tool given a picture | 415 | `This tool works on PDFs. Pictures have their own tools.` |
| Picture tool given a PDF | 415 | `The edit tools work on pictures. Convert this file first.` |
| Over a per-person fair-use limit (jobs at once or a minute) | 429 | `You're sending files faster than FileMill allows for one person. It will carry on in a moment.` with `Retry-After` (seconds); the page waits and retries. Only for a signed-in or proxy-named person |
| Needs more memory than one job may use | 413 | `This file needs more memory than FileMill allows for one job. Try a smaller one.` |
| Can't get under the target size (FM-116) | 422 | `This can't get under 500 KB. The smallest FileMill could make was 712.4 KB. Any smaller and the picture would be too small to use.` (PDFs: `… Most of it is probably text and fonts, which don't shrink. Try splitting it into parts.`) |
| AI assistants turned off by an admin (`/mcp`, creating a key) | 403 | `Your IT team has turned AI assistants off. Your keys are kept and will work again when it's turned back on.` |
| Took over 60 s | 504 | `This file took too long to process. Try a smaller one.` |
| Malware found | 422 | `This file was blocked because it contains malware. It has been deleted.` |
| Over the scanner's size limit (clamd `StreamMaxLength`) | 413 | `This file is too big for the virus scanner, so it wasn't accepted. Try a smaller file, or ask IT to raise the scanner's limit.` |
| Scanner unavailable | 503 | `FileMill can't check files for viruses right now, so it isn't accepting uploads. Try again in a few minutes.` |

The page shows the server's `detail` after "Didn't work." in the file's row.

## Adding an endpoint or tool

1. Add a section or row here.
2. Add the `TOOLS` entry in `web/filemill-tools.js`.
3. Add a fixture and tests (see [testing.md](testing.md)).
4. Update the backlog item and the CHANGELOG.

### Admin page extras (FM-125)

`GET /api/admin/usage?days=7|30` also returns `per_day` (`[{day: "YYYY-MM-DD", n}]`), `people_top` (`[{user, n}]`, top 10) and `hours_utc` (24 counts, by UTC hour). `GET /api/admin/settings` also returns `changed`: `{user, ts}` of the last settings save, or `null`.

### Check area (docs/plans/check-area.md)

- `POST /api/check/open` (multipart `file`): "Why won't this file open?" Virus-scanned, then read in a worker; unknown, empty and broken files are checked, not refused. Returns a verdict `{tone: safe|careful|dont, label, reason, ev: [..3], next, fix}`; `fix` is `repair_pdf`, `rename:<ext>`, `convert:<format>` or null. Malware returns a `dont` verdict.
- `POST /api/check/open/fix` (multipart `file`, `fix`): the repaired PDF (`{base}_repaired.pdf`) or the same file with the right ending.
- `POST /api/check/inspect` (multipart `file`): "Check a document before sending" for .docx/.xlsx/.pptx, PDF and photos. A verdict as above; `fix` is `clean` when FileMill can make a clean copy.
- `POST /api/check/inspect/clean` (multipart `file`): the clean copy (`{base}_clean.{ext}`).
- `POST /api/create/card` (multipart `file`, optional form `lang`): read a business card photo. Returns `{fields: {name, role, company, email, phone, mobile, web, address}, unsure: [keys], other: [lines]}`; the photo is deleted. 503 when text recognition isn't set up.
- `POST /api/create/receipt` (multipart `file`, optional `lang`): read one receipt. Returns `{fields: {shop, date, total, currency}, unsure: [keys]}`; the photo is deleted. 503 without text recognition.
- `POST /api/create/receipts` (multipart `files` × n, form `rows` JSON `[{shop, date, total, currency}]` in the same order, `title`): the PDF pack, 1–50 receipts, nothing kept.
- `POST /api/create/pdf` (JSON `{kind, ...}`, at most 2 MB): the Create PDFs. `kind` is `notice`, `sheet`, `cert`, `cards` or `labels`; the other fields are the form's (see `app/create_pdf.py`). Returns the PDF (or a ZIP for certificates with `each`), nothing kept. With `?preview=1`, a PNG of page 1 and `X-FileMill-Pages`.
- `POST /api/check/link` (multipart `file`): the file half of "Check a link or file" (links are checked in the browser). Tone `none` ("No known problems found") is the best answer; it is never `safe`.
- `POST /api/check/email` (multipart `file` .eml/.msg, or form `headers` up to 200 KB): "Is this email real?". A verdict as above plus `subject` (`From: name <address>`). Uses the admin setting `company_domains` (a list; saved from a comma-separated string). 400 when pasted text isn't headers; 415 for .msg without `extract-msg`.
- `POST /api/check/report` (JSON `{check, label, reason, evidence}`, signed in): Report to IT. Admins read them at `GET /api/admin/reports`.
