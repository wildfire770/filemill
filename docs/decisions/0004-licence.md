# 0004: License FileMill under AGPL-3.0

- **Status:** accepted (backlog FM-095)
- **Date:** 2026-10-27

## Context

FileMill will be offered to other companies to host themselves, so it needs a licence before the repo or image is made public. The options were MIT/Apache-2.0 (permissive) or AGPL-3.0 (copyleft that also covers software offered over a network).

FileMill's own dependencies decide most of it (checked 2026-10-27, versions in `uv.lock`):

| Component | Licence | Effect |
| --- | --- | --- |
| PyMuPDF (PDF reading, previews, PDF tools; [ADR 0003](0003-pdf-engine.md)) | AGPL-3.0 (or a commercial licence from Artifex) | Anything distributed or offered over a network *with* it falls under the AGPL |
| pillow-heif wheel (HEIC) | BSD-3-Clause, bundling libheif and libde265 (LGPL-3.0) and the x265 encoder (GPL-2.0-or-later) | GPL-2.0-or-later can be combined with AGPL-3.0 code |
| img2pdf | LGPL-3.0 | Fine with any choice when used as a library |
| FastAPI, Pydantic, Pillow, Starlette, Uvicorn, python-multipart, Preact, htm, Sora font, ImageMagick | MIT / BSD / Apache-2.0 / OFL / ImageMagick licence | No constraint |

With MIT or Apache-2.0, FileMill's own files would be permissive, but the Docker image, the thing companies actually run, would still be bound by the AGPL through PyMuPDF. The README would have to explain that mismatch.

## Decision

FileMill is licensed under **AGPL-3.0-only** (`LICENSE`), with third-party licences listed in `THIRD_PARTY_NOTICES.md`.

What that means in plain terms:

- Any company can use, self-host and modify FileMill for free, including for internal business use. Running it on an intranet for your own staff doesn't trigger any obligation to publish anything.
- If someone modifies FileMill and offers it to *other people* over a network (for example as a paid hosted service), they must offer those users the source of their modified version.
- It matches ConvertX and VERT, which are also AGPL-3.0.

## Consequences

- No conflict with PyMuPDF, and the HEIC codecs are covered too.
- Contributions are accepted under the same licence. If a dual licence (AGPL + commercial) is ever wanted, contributors would need to sign a CLA first, so decide that before accepting outside contributions.
- **Changing course is still possible.** While the repo is private and all code has one author, the licence can be changed freely. Once released publicly under the AGPL, that published version stays AGPL. A future switch to MIT would also need PyMuPDF replaced (pypdfium2 + pikepdf, see ADR 0003).
- Keep `THIRD_PARTY_NOTICES.md` current when adding dependencies, and keep PhotoCraft's MIT notice there if its lasso code is ported (FM-051, FM-083).
