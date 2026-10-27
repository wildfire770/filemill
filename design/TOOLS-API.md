# FileMill edit tools – server contract

The B4 page calls these when a FileMill server is detected. Without a server, `filemill-tools.js` runs the same tools in the browser (PNG/JPG/WEBP/BMP only).

`POST /api/tools/{tool}` — multipart form
- `file`: the upload
- `params`: JSON string (below)

Response: the result file as the body, with its real `Content-Type`. Optional header `X-FileMill-Note` (short sentence shown under the file, e.g. "Already as small as it gets. You get the original."). Errors: JSON `{ "detail": "..." }` with a 4xx/5xx status.

Keep the source format unless noted. Never modify the original. Delete results after 1 hour like `/api/convert`.

| tool | params | suggested Pillow implementation |
| --- | --- | --- |
| `crop` | `ratio` (`orig`,`sq`,`43`,`169`), `scale` 0.3–1, `cx`,`cy` 0–1 (frame centre, fraction of the rotated image), `rot` (multiple of 90) | `ImageOps.exif_transpose`, `rotate(-rot, expand=True)`, then the rect from `cropRect()` in `filemill-tools.js` |
| `resize` | `max` (longest side, px) | `thumbnail((max, max), Image.LANCZOS)`; if already smaller return the original with a note |
| `compress` | `quality` 40–95 | JPEG/WEBP `quality=`, PNG `optimize=True`; if the result isn't smaller return the original with a note |
| `clean` | – | re-save without `exif`, `icc_profile` kept; drop XMP/IPTC; HEIC via pillow-heif |
| `trim` | – | `img.getchannel('A').getbbox()`; JPG/BMP sources return PNG |

Output names: `{name}_{cropped|resized|compressed|clean|trimmed}.{ext}`.
