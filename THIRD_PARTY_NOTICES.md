# Third-party notices

FileMill is licensed under the GNU Affero General Public License v3.0 (see `LICENSE` and [ADR 0004](docs/decisions/0004-licence.md)). It includes or depends on the components below, each under its own licence. Versions are pinned in `uv.lock`; checked 2026-10-27.

## Shipped with the page (`web/`)

| Component | Where | Licence |
| --- | --- | --- |
| Preact + htm (`htm/preact/standalone.module.js`, htm 3.1.1) | `web/vendor/htm-preact-standalone.js` | Preact: MIT, © Jason Miller. htm: Apache-2.0, © Google LLC |
| Sora font (latin subset, via @fontsource/sora 5.1.0) | `web/fonts/` | SIL Open Font License 1.1, © The Sora Project Authors; full text in `web/fonts/OFL.txt` |
| Caveat 500 and Dancing Script 600 (latin subsets, via @fontsource 5.3.0), for typed signatures | `web/fonts/` | SIL Open Font License 1.1, © The Caveat Project Authors and © The Dancing Script Project Authors; same licence text as `web/fonts/OFL.txt` |
| Homemade Apple 400 (latin subset, via @fontsource/homemade-apple 5.3.0), for typed signatures | `web/fonts/` | Apache License 2.0, © Font Diner; full text in `web/fonts/LICENSE-Apache-2.0.txt` |
| EFF long word list (7,776 words, for Create a password) | `web/words/eff-large.txt` | CC BY 3.0 US, © Electronic Frontier Foundation (eff.org/dice) |
| NCSC list of the 100,000 most common passwords (from Have I Been Pwned), via SecLists; lowercased and de-duplicated (for "Is this password safe to use?") | `web/words/common-passwords.txt` | Open Government Licence v3.0, © Crown copyright, National Cyber Security Centre; SecLists is MIT |
| qrcode-generator 1.4.4 (QR code maker, from npm via jsDelivr; sha256 18ae399f…) | `web/vendor/qrcode-generator.js` (an ES-module wrapper around the unmodified file) | MIT, © 2009 Kazuhiko Arase. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED |
| jsQR 1.4.0 (QR code reader, from npm via jsDelivr; sha256 bc40c8a1…) | `web/vendor/jsqr.js` (an ES-module wrapper around the unmodified file) | Apache-2.0, © Cosmo Wolfe |
| Lucide icons (path data inlined in `web/app.js` and `web/filemill-tools.js`) | `web/` | ISC, © Lucide Contributors |
| Sora font as TTF (400, 600, 800), for PDFs made on the server by the Create tools; converted from @fontsource/sora 5.1.0's WOFF files | `app/fonts/` | SIL Open Font License 1.1, © The Sora Project Authors; full text in `app/fonts/OFL.txt` |

## Python packages (server)

| Package | Licence |
| --- | --- |
| PyMuPDF | AGPL-3.0 (or Artifex commercial licence). Its optional `onnxruntime` dependency (page-layout analysis) is excluded on purpose (`pyproject.toml`) |
| NumPy, NetworkX (needed by PyMuPDF) | BSD-3-Clause |
| pillow-heif | BSD-3-Clause; its binary wheels bundle libheif and libde265 (LGPL-3.0) and the x265 HEVC encoder (GPL-2.0-or-later) |
| img2pdf | LGPL-3.0 |
| OCRmyPDF (Searchable PDF, Copy text), pikepdf | MPL-2.0 |
| fpdf2 (needed by OCRmyPDF) | LGPL-3.0, used unmodified as a library |
| pypdfium2 (needed by OCRmyPDF) | Apache-2.0 or BSD-3-Clause; its wheels bundle PDFium (BSD-3-Clause) |
| uharfbuzz, cryptography, packaging (needed by OCRmyPDF) | Apache-2.0 (cryptography and packaging also BSD) |
| pdfminer.six, fontTools, rich, pluggy, markdown-it-py, mdurl, jsonschema, attrs, cffi, charset-normalizer (needed by OCRmyPDF) | MIT |
| lxml, Pygments, pycparser (needed by OCRmyPDF) | BSD |
| defusedxml | PSF-2.0 |
| Pillow | MIT-CMU (HPND) |
| vtracer (Trace to SVG) | MIT, © Vision Cortex |
| ldap3 (LDAP sign-in) | LGPL-3.0, used unmodified as a library |
| pyasn1 (needed by ldap3) | BSD-2-Clause |
| FastAPI | MIT |
| Starlette | BSD-3-Clause |
| Uvicorn | BSD-3-Clause |
| Pydantic, pydantic-core | MIT |
| python-multipart | Apache-2.0 |
| extract-msg (Outlook .msg in "Is this email real?") | GPL-3.0, compatible with FileMill's AGPL-3.0 |
| pcodedmp (needed by extract-msg) | GPL-3.0 |
| oletools, olefile, ebcdic, easygui (needed by extract-msg) | BSD |
| msoffcrypto-tool, compressed-rtf, red-black-tree-mod, colorclass, lark, beautifulsoup4, soupsieve, tzlocal (needed by extract-msg) | MIT |
| RTFDE (needed by extract-msg) | LGPL-3.0, used unmodified as a library |

Development only (not in the image): pytest (MIT), httpx2 (BSD-3-Clause), Playwright (Apache-2.0).

## Docker image

The image is based on the official `python:3.12-slim` image (Debian) and adds ImageMagick from Debian's packages (ImageMagick licence, Apache-2.0 style), Tesseract OCR with its English data (Apache-2.0), plus the `uv` binary (MIT or Apache-2.0). Debian packages keep their own copyright files under `/usr/share/doc/*/copyright` inside the image.

## Optional

| Component | When | Licence |
| --- | --- | --- |
| ClamAV (`clamav/clamav` image) | Only with `docker-compose.clamav.yml` | GPL-2.0; runs as a separate container that FileMill talks to over the network |
