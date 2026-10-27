# 0003: Build the PDF tools on PyMuPDF, not Stirling-PDF

- **Status:** accepted (backlog FM-091)
- **Date:** 2026-10-27

## Context

The next tools are the everyday PDF jobs: combine images and PDFs into one PDF (FM-053, FM-055), split (FM-055), reorder/rotate/delete pages (FM-054), compress (FM-064) and later redact (FM-056). Stirling-PDF already does all of these, and FileMill could call it as an internal container instead of building them. The options:

**(a) Build on PyMuPDF ourselves.** It's already in the image (PDF input, previews). It covers combine (`insert_pdf`, which keeps links and annotations), split, rotate, delete, reorder, image downsampling for compress, and redaction (`add_redact_annot` + `apply_redactions`).

**(b) Run Stirling-PDF behind FileMill's UI** and call its REST API.

Checked 2026-10-27:

| | (a) PyMuPDF | (b) Stirling-PDF |
| --- | --- | --- |
| Extra image size | none (already installed) | about 1 GB download and about 3.3 GB on disk for the standard image; about 950 MB for "ultra-lite" |
| Extra RAM | none worth measuring for these jobs | its compose files set a 4 GB limit for the standard image (2 GB ultra-lite); about 1.3 GB idle in a third-party benchmark |
| Licence | AGPL-3.0 (or a commercial licence from Artifex) | "open-core": MIT by default, but `app/proprietary/`, `engine/` and some frontend folders have their own licences; enterprise features (SSO, auditing) are paid |
| Error messages | ours, word for word (`app/errors.py`) | its own; we'd have to map them |
| Moving parts | one container | two containers, an internal API contract that can change between releases, and a Java service to patch |
| Malware scanning, limits, TTL | the existing intake pipeline | the same, plus making sure Stirling never sees an unscanned file |

## Decision

Build the PDF basics on PyMuPDF inside FileMill (option a). The jobs we want are the simple 10%, and each is a few dozen lines on a library we already ship. Adding a second, multi-gigabyte service to get them would undo the "small, easy for IT" pitch. FM-082 (an "Advanced editor" link) remains the escape hatch for power users, and a company that already runs Stirling-PDF can link to it the same way.

Add pikepdf only if PyMuPDF can't do something well, such as lossless object-stream compression for FM-064 or keeping form fields when splitting.

## Consequences

- **Licence (feeds FM-095):** PyMuPDF is AGPL-3.0. Running FileMill internally is fine. If FileMill is published under MIT/Apache, the combined Docker image is still bound by the AGPL, so anyone offering a modified hosted version to others must share its source. Choosing AGPL for FileMill itself (as ConvertX does) avoids the mismatch. If a permissive licence matters more, the alternatives are pypdfium2 (Apache-2.0/BSD) for rendering plus pikepdf (MPL-2.0) for page operations.
- **Multi-file jobs:** combining needs several uploads in one request. This is `POST /api/combine` (see [api.md](../api.md)); every file still goes through the same intake: size limit, malware scan, then type sniffing.
- **Revisit** if OCR (FM-059) or Office conversion (FM-058) pulls in heavy engines anyway. At that point a separate worker container is needed regardless, and Stirling-PDF's "fat" image might be worth comparing again.
