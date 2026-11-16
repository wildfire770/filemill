# How FileMill compares

Checked **2026-10-27** from each project's README and docs; projects change quickly, so re-check before quoting this. Format counts are each project's own claims.

**The short version:** FileMill covers fewer formats and fewer PDF features than the tools below. Its aim is to be the one internal page that non-technical staff can use without help, and that IT can sign off on: malware scanning, an audit log without file names, the company's own sign-in (planned), and a short go-live checklist.

| | **FileMill** | **Stirling-PDF** | **ConvertX** | **Transmute** | **VERT** | **Filee** |
| --- | --- | --- | --- | --- | --- | --- |
| What it is | Self-hosted page for everyday file jobs | Self-hosted PDF workbench | Self-hosted converter | Self-hosted converter | Converter in the browser (WebAssembly), self-hostable | Desktop converter app |
| Built for | Non-technical staff in one company | PDF power users and teams | Home labs and tech-savvy users | Teams wanting broad conversion with an API | Privacy-minded individuals | One person on their own PC |
| Licence | AGPL-3.0 | Open-core: MIT, with proprietary parts; some enterprise features paid | AGPL-3.0 | MIT | AGPL-3.0 | MIT |
| Formats | Pictures (incl. iPhone HEIC, TIFF, ICO), PDF, and Word/Excel/PowerPoint to PDF or pictures (LibreOffice); video and audio planned | PDF-focused; converts Office and images to and from PDF | 1,000+ (22 engines incl. LibreOffice, FFmpeg, ImageMagick) | "3,000+ conversions" across 100+ formats | 250+ (video needs its `vertd` server) | About 180–255, plus optional engines |
| PDF tools | Combine (pictures + PDFs), split, page organizer with undo, compress, protect (watermark, page numbers, password), redact, sign, searchable PDF and copy text (OCR) | 60+ operations: merge, split, compress, OCR, sign, redact, forms and more | None listed | None listed | None listed | Merge, split, compress |
| Picture tools | Crop & rotate (with flip and grayscale), resize, compress, remove location, trim, adjust photo, lasso and magic-wand cut-out, trace to SVG; bulk rename | Some image ↔ PDF | Conversion only | Conversion and compression | Conversion only | Crop, rotate, flip, grayscale, remove background |
| Checks for staff | Is this message a scam? Is this email real? A link, file or QR code; why a file won't open (with a fix); a document before sending (with a clean copy). Never says "safe"; Report to IT | None listed | None listed | None listed | None listed | None listed |
| Things to make | Passwords and themed passphrases, QR codes, out-of-office replies, calendar invites, notices, sign-in sheets, certificates, badges, Avery barcode labels, charts, timelines, meeting backgrounds; business cards to contacts, receipts to an expense pack | None listed | None listed | None listed | None listed | None listed |
| Sign-in | The company directory (LDAP / Active Directory) with an admin group, a shared trial password for pilots, or a sign-in proxy | Built-in accounts; OAuth/OIDC and SAML SSO | Built-in accounts, password protection | Built-in accounts, roles, API keys, OIDC SSO | Not mentioned | Not needed (desktop) |
| Malware scan of uploads | ClamAV, fails closed; required when deployed | Not mentioned | Not mentioned | Not mentioned | Not applicable (files stay in the browser) | Not applicable |
| Audit trail | JSON line per job, no file names; Prometheus metrics | Auditing listed under enterprise features | Not mentioned | Not mentioned | Not mentioned | Not applicable |
| Files kept | Deleted after 1 hour | Has file sharing and processing folders | Kept per user until deleted | Not stated | Never uploaded (except server video) | On the PC |
| Footprint | One container, about 1.6 GB image (1 GB without Office conversion); ClamAV optional (+2–3 GB RAM) | About 3.3 GB image (standard), 4 GB RAM limit in its compose files; "ultra-lite" about 1 GB | One container plus its engines | One container | Static site; optional `vertd` | Installer per PC |
| Works without a server | Yes, in a limited "browser mode" for common picture formats | No | No | No | Yes (main mode) | Yes |

## When to pick something else

- **You need serious PDF work** (OCR, signing, forms, redaction now, automation): Stirling-PDF. FileMill has searchable PDFs, signing and redaction, but stays simpler: no forms or automation.
- **You need lots of formats** (e-books, CAD, 3D, subtitles, unusual video): ConvertX or Transmute.
- **Files must never leave the user's computer:** VERT (in the browser) or Filee (desktop).
- **Your users are technical** and happy with long format menus: any of the above.

FileMill fits when the people using it aren't technical, when the company wants one approved internal page instead of outside converter sites or per-PC installs, and when IT needs scanning, logging and the company sign-in before anything goes live.

## Sources

- Stirling-PDF: [GitHub](https://github.com/Stirling-Tools/Stirling-PDF), [LICENSE](https://github.com/Stirling-Tools/Stirling-PDF/blob/main/LICENSE), [docs](https://docs.stirlingpdf.com/), [Docker install](https://docs.stirlingpdf.com/Installation/Docker%20Install), image size from a [third-party benchmark](https://peppe8o.com/stirling-pdf-raspberry-pi-docker-benchmark/)
- ConvertX: [GitHub](https://github.com/C4illin/ConvertX)
- Transmute: [GitHub](https://github.com/transmute-app/transmute)
- VERT: [GitHub](https://github.com/VERT-sh/VERT)
- Filee: [filee.sh](https://filee.sh), [GitHub](https://github.com/KnifeLemon/Filee); see also [research/filee.md](research/filee.md)
