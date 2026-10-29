# Backlog | done | 2026-10-28. **Workers:** each job in its own process (`app/worker.py`; forkserver on Linux): killed at the time limit (before, a timed-out thread kept running), memory cap (`FILEMILL_JOB_MEMORY_MB`, 3072; a worker starts at ~850 MB of address space), CPU cap, sockets blocked, a library crash fails only that job. **Container:** `read_only`, tmpfs `/tmp` (2 GB), `cap_drop: ALL`, `no-new-privileges`, `pids_limit` in both compose files; all job types smoke-tested in the hardened container. **Supply chain:** Dependabot (uv, Docker, npm, Actions), `SECURITY.md`. **Leaner:** PyMuPDF 2.0's optional `onnxruntime` (page-layout analysis, bundled telemetry) excluded via a uv override. Not done: a scheduled image rebuild (wait for the first published version). | | done | 2026-10-28 (from IK-005). Security headers on every response: a Content-Security-Policy allowing only FileMill's own files (no inline scripts; the theme script moved to `web/theme.js`), `nosniff`, `no-referrer`, `SAMEORIGIN` framing, a Permissions-Policy; checked by a test that fails on any blocked resource. The image workflow attaches an SBOM and provenance, signs with cosign (keyless) and keeps a CycloneDX Python list: written but **not run yet** (no version tagged). Teams/SharePoint embedding (IK-010) will need `frame-ancestors` opened for Microsoft's domains. |

The working plan for FileMill. Items are worked top to bottom within a milestone, and a milestone's exit check must pass before the next one starts.

**Guiding principle (2026-10-26):** FileMill is *the one obvious internal page for everyday file jobs, built for non-technical staff*. Simplicity is the product. Say no to most format and feature requests; a new tool has to be a common job for ordinary staff, not a power-user feature. If a request fails that test, point power users elsewhere (FM-082). Rationale: [honest assessment](#milestone-v15-adoption--it-readiness).

**The 10% rule:** professional suites (Acrobat, Photoshop, Office and their open-source counterparts like the [ArtCraft suite](research/artcraft.md)) are mostly advanced features that non-technical staff never touch. The everyday 10% (merge a PDF, sign it, crop a photo, shrink a file, cut out a logo) is what people actually use, and it's often the only reason a company pays for a licence. FileMill delivers that 10%, made easy, and leaves the other 90% out on purpose.

**Desktop browsers only (2026-10-27, owner's decision):** FileMill is for staff at desktop browsers. No phone or tablet layouts or tests; test desktop sizes, a 1024 px window and 200% zoom instead ([design.md](design.md#supported-screens)).

**Settings live in the app (2026-10-27, owner's direction):** anything an admin would reasonably change is editable on the page by admins, not only through `FILEMILL_*` settings. The env settings become the defaults IT starts from; saved changes are checked on the server, admin-only and audited, with a "Reset to defaults". Secrets and infrastructure (secret key, directory credentials, ClamAV address, deployed mode) stay in the environment.

New ideas that aren't committed yet go in the [idea kit](ideas.md) first; promote them here when chosen.

**Status key:** `todo` · `doing` · `done` · `blocked` · `idea` (not yet committed to)
**Size key:** S ≤ ½ day · M ≈ 1 day · L ≈ 2+ days

Last reviewed: 2026-10-27 (doc and code audit; FM-068 browser-only)

---

## Open issues (fix before or during Phase 1)

| ID | Item | Status | Notes |
| --- | --- | --- | --- |
| FM-001 | Point `detectServer()` at `GET /api/health` | done | probes `/api/health` and returns `{ mode, engines, deployed }`. |
| FM-002 | Reconcile the convert field name (`format` vs `to`) | done | client sends `to`; server also accepts `format`. |
| FM-003 | Replace the hero illustration | done | original SVG at `web/img/hero.svg`. |
| FM-004 | Install `uv` on dev machines | done | installed with `pip install --user uv` on the dev box. |
| FM-005 | Self-host Sora woff2 (400–800) | done | latin subset from @fontsource/sora 5.1.0 in `web/fonts/` (OFL). |

---

## Milestone v1: Phases 1–4

### Phase 1: Skeleton (S–M)

| ID | Item | Status |
| --- | --- | --- |
| FM-010 | FastAPI app, `GET /api/health`, static mount of `web/` | done |
| FM-011 | Port B5 markup into `web/index.html` and `styles.css` with Ink tokens | done |
| FM-012 | `app.js`: one state object, `render()` and the renderVals helpers ported | done |
| FM-013 | Theme toggle (system default, `localStorage['filemill-theme']`, `data-theme` on `<html>`) | done |
| FM-014 | Logo SVG component, `favicon.svg`, PNG 32 and 180 | done |

**Exit check:** the page matches B5 at 1440 and 375 px in light and dark. (The 375 px phone layout was dropped on 2026-10-27: desktop browsers only.)

### Phase 2: Convert (M–L)

| ID | Item | Status |
| --- | --- | --- |
| FM-020 | `sniff.py`: magic-byte detection and size/pixel limits | done |
| FM-021 | `convert.py`: all `FMTS` targets, EXIF transpose, alpha flatten, first-frame rule, ICC kept | done |
| FM-022 | PDF output via img2pdf at 150 DPI; PDF input via PyMuPDF at 200 DPI (ZIP if multipage) | done |
| FM-023 | `POST /api/convert` with `X-FileMill-Note` and `Content-Disposition` | done |
| FM-024 | `errors.py`: the user-facing error table (413/415/501/422/400) | done |
| FM-025 | `storage.py`: per-request temp dirs, 5-minute sweep, 60-minute TTL | done |
| FM-026 | Thread pool and a 60-second per-job timeout | done |
| FM-027 | Wire the front end to the server, with 450 ms minimum per file | done |

**Exit check:** every fixture × format pair converts; every error case returns its exact `detail`; the cleanup test passes.

### Phase 3: Edit tools (M–L)

| ID | Item | Status |
| --- | --- | --- |
| FM-030 | `tools.py`: crop, resize, compress, clean, trim | done |
| FM-031 | `POST /api/tools/{tool}` with Pydantic params (reject unknown keys) | done |
| FM-032 | Crop parity test: Python matches JS `cropRect()` on 5 stored inputs | done |
| FM-033 | Front-end tool panels wired: crop stage drag, centre snap, keyboard arrows | done |
| FM-034 | "Returns original" notes for resize, compress and trim | done |

**Exit check:** each tool works in server and browser mode on the fixtures.

### Phase 4: Status and rollout (S)

| ID | Item | Status |
| --- | --- | --- |
| FM-040 | Catalog "Available / Not yet" driven by the `/api/health` `engines` map | done |
| FM-041 | `FILEMILL_DEPLOYED` switches the copy to "Runs on company servers" | done |
| FM-042 | Dockerfile (python:3.12-slim + libheif + ImageMagick) with a healthcheck | done |
| FM-043 | README "Current behaviour": routes, limits, planned tools | done |
| FM-044 | Playwright E2E at 1440×900 and 375×812 in both themes, with screenshots | done (mobile projects removed 2026-10-27) |

**Exit check (v1 definition of done):** all tests are green; the page matches B5; there are no Sandhills references, external calls or watermarked images; README is complete.

---

## Milestone v1.5: Adoption & IT readiness

From the 2026-10-26 assessment. Free self-hosted tools already exist (Stirling-PDF for PDFs; ConvertX, Transmute, VERT and HRConvert2 for conversion), so FileMill won't win on number of formats. It wins by being the simplest, safest option for non-technical staff, *and* by passing IT's checks, since IT decides whether it gets deployed. Do this milestone alongside the PDF basics (FM-053–055, FM-064), ahead of new image tools such as the lasso. Malware scanning (FM-049b, under follow-ups) also counts toward this milestone.

| ID | Item | Size | Status | Notes |
| --- | --- | --- | --- | --- |
| FM-090 | Write the positioning down where people see it | S | done | 2026-10-27: README "Why FileMill" and "What FileMill is not"; the guiding principle at the top of this backlog is the triage rule. |
| FM-091 | **Decide: Stirling-PDF as the PDF engine behind FileMill's simple UI?** | M | done | 2026-10-27: build on PyMuPDF ourselves; see [ADR 0003](decisions/0003-pdf-engine.md) (note the AGPL consequence for FM-095). Compared licence, image size and RAM, API stability, upgrades and error messages. |
| FM-073 | **Sign-in** | M | done | 2026-10-27, [ADR 0005](decisions/0005-sign-in.md), by the owner's choice of directory sign-in or a trial mode before SSO. `FILEMILL_AUTH`: `off` (default), `trial` (typed name + shared password, a second password for admins), `ldap` (direct bind or search-then-bind with a service account; admin group, optional allowed group, AD nested groups). Signed-cookie sessions, lockout after 5 failures, passwords never stored or logged, encrypted LDAP required when deployed. Sign-in card in place of the converter; user chip with Sign out. **Mock 6a.** Still open: a `header` mode for SSO through a proxy (with groups), so admin views work behind Entra ID/Okta. |
| FM-098 | Audit log | S | done | 2026-10-27: `app/audit.py`. One JSON line per `POST /api/...` on stdout: time, request id, user (from `FILEMILL_USER_HEADER`), action, target, input types, file count, bytes in/out, status, error (file names stripped), duration. Never file names or contents. Format in [operations.md](operations.md). |
| FM-072 | Usage metrics | S | done | 2026-10-27: `GET /api/metrics` (Prometheus): jobs by action/target/result, errors by status, input types, bytes in/out/saved, job time. Per process. A friendly admin page or "licences saved" report is IK-002. |
| FM-092 | **Lock down file reading** | M | done | 2026-10-28 (81ff692). `app/worker.py`: each job runs in its own process (forkserver on Linux) with a memory cap (`FILEMILL_JOB_MEMORY_MB`, 3072), a CPU limit, no network, and is killed at the timeout; the compose files run read-only with all capabilities dropped. `FILEMILL_ISOLATION=thread` for tests. |
| FM-093 | **One-command install guide** | S | done | 2026-10-27: [install.md](install.md): one-command trial, production compose with ClamAV + Caddy HTTPS, nginx/IIS settings, sign-in outline, logs, upgrades, sizing estimates, go-live checklist. `.github/workflows/image.yml` publishes to GHCR on a `v*` tag (not run yet). Hardening (`read_only`, `cap_drop`) comes with FM-092. |
| FM-094 | **Company branding** | M | done | 2026-10-27, mock 6b. `FILEMILL_BRAND_NAME`, `_COLOR`, `_LOGO`, `_STRIP` (env vars rather than the mock's `branding.yml`: one place for all settings). `app/branding.py` derives both themes' tokens from the main colour and guarantees WCAG AA: dark button text when white fails, links darkened (light) or lightened (dark) to 4.5:1, band at 7:1; each change logged. Served as `/api/brand.css`, linked from the page, so there's no flash of default colours. Logo beside the wordmark, served with a CSP. **Follow-up the same day (owner):** admins edit all of it on the page (Branding tab: preview, readability checks, logo upload re-saved as PNG, Save, Reset to defaults), saved in `FILEMILL_DATA_DIR` over the env defaults. |
| FM-095 | Choose an open-source licence | S | done | 2026-10-27: AGPL-3.0-only ([ADR 0004](decisions/0004-licence.md)), matching PyMuPDF; `LICENSE` and `THIRD_PARTY_NOTICES.md` added. Can still change while private and single-author. |
| FM-096 | Screenshots and a public demo | S | done | 2026-10-27: README gallery from the Playwright screenshots (`docs/img/`). `.github/workflows/demo.yml` publishes `web/` to GitHub Pages in browser mode, started by hand; Pages on a private repo needs a paid plan or making the repo public. |
| FM-097 | Honest comparison table | S | done | 2026-10-27: [comparison.md](comparison.md), dated and sourced, with "when to pick something else". |
| FM-099 | **Admin views: Usage, Audit log, and "Your recent jobs"** | M | done | 2026-10-27, mock 6a. `app/history.py`: the audit fields in SQLite (`FILEMILL_DATA_DIR/history.db`), kept only with sign-in on, pruned after `FILEMILL_HISTORY_DAYS` (30). `GET /api/me/jobs` (own last 20 jobs only), `GET /api/admin/usage?days=7\|30`, `GET /api/admin/audit[?problems=true]` and `/api/admin/audit.csv`: **403** for non-admins. Opened from the user menu. Never file names or contents. |
| FM-108 | **Rollout kit** | S | done | 2026-10-28 (from IK-001). `docs/rollout/`: a suggested launch order, a one-page staff guide, an announcement email and intranet post, managed favourites for Edge, Chrome and Firefox (Group Policy, Intune, registry, policies.json), and converter sites to block, warn first and then block, after checking your own proxy logs. |
| FM-109 | **"Licences saved" on the Usage tab** | S | done | 2026-10-28 (from IK-002). Usage tab, "What FileMill replaces": PDF jobs (combine, pages, split, protect, redact, compress), picture editing and conversions, each with the number of people, from the job history. An estimate in money (people × monthly seat price) only once an admin enters seat prices on the Settings tab; none by default. |
| FM-110 | **Accessibility statement (WCAG 2.2 AA)** | S | done | 2026-10-27 (from IK-006). [accessibility.md](accessibility.md): what was checked, keyboard routes, known gaps (pointer-only drawing in Cut out and Redact's hand-drawn boxes; no screen-reader walkthrough yet). `e2e/a11y.spec.ts` checks names, alt text, headings, ids, tabindex, language, contrast and focus rings on every main screen in both themes, without installing axe-core. Fixes it found: the catalog's arrows on grey cards (4.15:1), the activity views' missing `h1`, and the Branding preview's link in dark mode. Follow-ups: a keyboard way to place Cut out points and Redact boxes; a screen-reader pass. |
| FM-113 | **No-retention mode** | M | done | 2026-10-27 (from IK-003). "Don't keep anything on the server" on the Settings tab: each job folder is deleted as soon as the response is sent (a background task), and the trust strip and notes say "Nothing kept". Switching it on also switches off recent results in browsers (they can be switched back). Retention minutes are adjustable on the same tab. |
| FM-114 | **SBOM, signed image, security headers** | S | done | 2026-10-28 (81ff692, from IK-005). Security headers on every response (CSP with no inline scripts, frame-ancestors self); the image workflow adds an SBOM, max provenance and keyless cosign signing (not run until the first `v*` tag); Dependabot and SECURITY.md. |
| FM-115 | **Fair-use limits per person** | S | done | 2026-10-28 (from IK-008). `app/fairuse.py`: per person, jobs at once (2) and a minute (120), checked before the upload is read; over it, 429 with `Retry-After`, which the page waits out and retries (up to ~75 s) with a "carrying on in N s" note. Per person = signed in or named by the proxy header; by address alone everyone behind a proxy would share one allowance, so there's no per-person limit then. Server-wide, `FILEMILL_MAX_JOBS` (CPU count) jobs run at once and the rest queue. Per-person limits editable on the Settings tab. |
| FM-102 | **Admin settings page** | M | done | 2026-10-27 (from IK-007). Admin **Settings** tab: upload limit, how long results and job history are kept, sign-in length, advanced-editor link. `app/admin_settings.py` saves `settings.json` in `FILEMILL_DATA_DIR`; the `FILEMILL_*` values are the defaults and "Reset to defaults" goes back to them; applied at once (the server reads limits and retention through the saved settings). Admin-only, audited. Trial passwords, the secret key, directory and ClamAV settings stay in the environment by design. Later: limits per group. |
| FM-103 | **Product page at `/about/`** | M | done | 2026-10-27, from the ChatGPT review and the **Product Landing D2** mock. Static HTML (reads without JavaScript), its own CSS, a small script: live demo on the app's browser converter, "Where does the file go?" route (the one animation), what it does, For IT (install from the repo, who sees what), FAQ, closing call to action. Copy corrected to the code (PDF tools and redaction built, LDAP/trial sign-in, image not published). Linked from the app footer. Rules in [landing.md](landing.md). |
| FM-104 | **Admin controls: turn tools and conversions on or off** | M | done | 2026-10-27. Switches for every tool (incl. Images → one PDF and Rename) and output format on the Settings tab. Switched-off ones disappear from Edit, the tool cards, the format buttons and Ctrl+K search, and the server refuses them with 403 "Your IT team has turned off …" (also the page-picture and find routes behind PDF pages and Redact). At least one must stay on. Later: per-group access. |
| FM-105 | **Copy result to clipboard** | S | done | 2026-10-27 (promoted from IK-107). A "Copy" button beside Save for pictures (PNG), so a result pastes straight into email, Teams or Word. Uses the browser clipboard; shown only where the browser supports copying images. |
| FM-106 | **Blur or pixelate part of a picture** | S | done | 2026-10-28 (from IK-106). Blur, Pixelate or Black box over boxes dragged on the picture (select a box to remove it), per picture; only pictures with something marked are changed. Server at full resolution (`blur_areas` in `app/tools.py`) with a browser fallback; strong on purpose, and EXIF is dropped so its embedded preview can't show what was hidden. Also offered to AI assistants. |
| FM-107 | **Recent results in this browser** | S | done | 2026-10-27 (from IK-111). `web/filemill-recent.js`: each result is kept in the browser's IndexedDB for an hour (at most 30, none over 50 MB; renamed copies aren't kept), listed under "Recent results in this browser" on step 1 with Save and Clear. Per signed-in person, cleared on sign-out and when an admin switches it off (Settings). |
| FM-111 | **Before/after preview for Compress and Resize** | M | done | 2026-10-28 (from IK-109). Compress and Resize show the middle of the first picture at full size, original against result, with Adjust photo's divider and both file sizes; remade a moment after any change (quality, "Under a size", longest side). Made in the browser in both modes (`previewTool` in `filemill-tools.js`), so it's instant and adds no server jobs; it says the saved file can differ a little. Pictures the browser can't open (HEIC, TIFF) get a line saying the server will still do it. |
| FM-112 | **Copy text from a picture or scan** | M | done | 2026-10-28 (batch 6, from IK-108). **Copy text** (`text` tool): pictures and PDFs; pages with a text layer are read exactly, scanned pages and pictures go through Tesseract. The text appears on the result to copy (Copy text) and as a .txt; the note says how many words and to check names and numbers when OCR was used. Languages are the ones installed in the image, picked on the page. |
| FM-116 | **Shrink to a target size** | M | done | 2026-10-28 (from IK-102). "Under a size" on Compress and Compress PDF: presets 500 KB, 1, 2, 5 and 10 MB, or a size typed in MB. Pictures: the highest quality that fits, then smaller dimensions (down to 320 px), on the server and in the browser alike; PDFs: the lightest Compress PDF level that fits, plus one smallest-possible step. Already under: the original. Can't get there: a plain 422 with the smallest size reached. |
| FM-117 | **Sign a PDF** | M | done | 2026-10-28 (from IK-103), from the Claude Design mock "FileMill Sign a PDF", fitted into the step 2 card like Redact (page on the left, Make and Place on the right; the mock's Done is step 3). Draw (signature pad), type (Caveat, Dancing Script or Homemade Apple, shipped in `web/fonts/`) or upload (paper background removed in the browser); then place signatures, initials, a date or a note, drag or arrow keys to move, Alt+arrows or the corner to resize, Delete to remove, with page thumbnails. Signatures and initials go to the server as PNGs; `sign` places them (`app/pdftools.py`). "Remember on this computer" is opt-in, kept only in this browser per person and cleared on sign-out; nothing is kept on the server. The result says it isn't a certified digital signature. |
| FM-118 | **Full-screen workspace for hands-on tools** | L | done | 2026-10-28, from the owner's Claude Design mock "FileMill Workspace". Sign a PDF, Redact PDF, PDF pages, Cut out, Crop & rotate and Blur or pixelate open full screen (`CANVAS` in `web/app.js`): breadcrumb and Back to FileMill, Files column (click to switch), canvas sized to the space with Fit and zoom 50–400%, the tool's options and a sticky main button, and the results inside (Save, Make changes, Back to FileMill). In step 2 these tools show "… opens in the editor" with Open the editor / Choose another tool; coming from a tool card, Next opens it directly. Each tool's own canvas and options are placed into the shell's grid, so the tools themselves are unchanged. **Not yet, from the mock:** Redact finding names, postal addresses and dates; Cut out black or colour backgrounds; crop output size as fields; a true 100% (actual pixels) zoom; a picture strip under the canvas. |
| FM-119 | **Public site: landing page first, the app at /app/** | S | todo | Added 2026-10-28 at the owner's request. Someone who finds FileMill online should see the product page first, with "Try it" into a working demo. Only for the public site: the GitHub Pages demo (`.github/workflows/demo.yml`, FM-096) would publish `web/about/` at the root and the app (browser mode) at `/app/`, fixing the relative links between them. A company's own install keeps the tool at `/` for staff and the product page at `/about/` for IT. Needs Pages to work (a paid plan for a private repo, or a public repo) to try it end to end. |
| FM-120 | **Motion pass** | M | done | 2026-10-28, from the owner's Claude Design "FileMill Motion Pass". Tokens (`--dur-1..3`, `--ease-enter/exit/move`) replace every one-off value; `web/filemill-motion.js` (swap, flip, leave, grow; no library). The card grows into the workspace and back, steps slide the way you went, files leave and close the gap, PDF pages slide on move/delete/undo, found marks appear in reading order, placed signatures settle in, zoom eases, the tick has no bounce, Download has no delay, "Saving…" only after 400 ms, pictures fade in, the theme cross-fades. Reduced motion zeroes the tokens; tests check nothing runs then, and that motion plays otherwise. Rules in [design.md](design.md#motion). |
| FM-122 | **App moments** (the screens around the tools) | L | done | 2026-10-29, from the owner's Claude Design "FileMill App Moments" (design/). Header on the band (company mark, Convert · Edit, Search, theme, account with Admin badge; areas on their own row below 760 px), browser-only bar, sign-in card (signed-out-after-N-hours notice, Caps Lock, Show), Your recent jobs filters and Do it again, AI key removal with Undo, Ctrl+K plain words and groups (IK-146), server-lost card with auto retry, failed-job card, 404 page, admin notice (Settings), welcome card, `?` shortcuts (IK-148), Try a sample (IK-144; web/samples, made by tests/fixtures/make_samples.py), pop-up notes with Undo and Ctrl+Z (IK-145). Not done from the mock: "Save again" on recent jobs (file names are never kept), Check and Create tabs (they come with their tools). |

## Milestone v2: Next tools (Phase 5+)

Build these one at a time. Each tool needs an entry in `TOOLS` in `filemill-tools.js`, a section in [api.md](api.md), a fixture and a test, and must come off the "planned" list on the page. Mocks are in `design/FileMill Tools Research.dc.html`.

| ID | Item | Size | Status | Build notes |
| --- | --- | --- | --- | --- |
| FM-050 | **Adjust photo** with a before/after compare (mock 4a) | M | done | 2026-10-27. Four sliders and the mock's five presets. One colour matrix shared by server (Pillow) and browser (canvas), previewed live with an SVG `feColorMatrix`, so the saved file matches the preview; parity test like crop's. Warmth is a red/blue channel shift (both directions) instead of the mock's sepia + hue-rotate, which couldn't cool a photo or be matched on the server. |
| FM-051 | **Cut out** with a Photoshop-style lasso: freehand and point (polygonal) first (mock 5a) | L | done | 2026-10-27. `cutout` tool. Freehand (smoothed: each point averaged with its neighbours, at most 800 points) or Points (click corner to corner; click the first point, double-click or Enter closes; Backspace removes the last point; Esc clears). Keep inside or outside, soft edge 0–10 px, see-through PNG or white JPG. The outline is sent as fractions of the upright picture; the server masks at full resolution (Pillow `ImageDraw.polygon` + `GaussianBlur`), with a canvas fallback in browser mode. Preview on a checkerboard with an SVG mask. Inside is trimmed to the outline's box (+2× the soft edge), identical in both modes (`cutoutBox()` parity test). One outline per picture, with a pager. Later: adding shapes together with Shift (FM-084). |
| FM-052 | Background removal | M | idea | rembg. Shown as planned until the model is installed; this adds `engines.bgremove`. |
| FM-080 | Magic wand select | M | done | 2026-10-27. A third tool in Cut out. Each click selects the connected area of similar colour (tolerance 0–100); clicks add up, Backspace takes the last one back. The selection is the lasso outline and the wand areas together, so "Keep: Outside" removes a backdrop. The server finds connected areas at 1000 px (Pillow flood fill, ~0.5 s) and takes the edges from the full-resolution colours; the browser does the same steps (`wandFull()`, parity test) and previews the area as a tint. Subtracting an area (Alt) is FM-084. |
| FM-081 | Refine-edge brush over an automatic cut-out | M | idea | From mock 5a ("Later"). Paint to add or remove where Remove background (FM-052) missed. Needs FM-052 first. |
| FM-083 | **Magnetic lasso** (Photoshop-style, snaps to edges) | L | idea | After FM-051. Port PhotoCraft's `crates/algo/src/magnetic.rs` (live wire: Sobel edges + Dijkstra in a corridor, `width`/`contrast` settings, edge-snapping anchors) to JS for live tracing on the preview; the server masks at full resolution. MIT option: keep its copyright notice in the port and in `THIRD_PARTY_NOTICES.md`. |
| FM-084 | Selection modes: add, subtract, intersect (Shift / Alt like Photoshop) | M | done | 2026-10-28. Once there's a selection, "Next outline" (New, Add, Subtract, Intersect) or Shift / Alt / Shift+Alt while starting an outline combines more freehand or points outlines with it, in order (`extra` in the cutout params). Server (`cutout_mask`), browser and the on-page preview all combine them the same way; subtracted outlines show in red. The magic wand still only adds. |
| FM-053 | **Images → one PDF** | S | done | 2026-10-27. `POST /api/combine` (`app/combine.py`) takes pictures *and* PDFs in list order; one bookmark per file. On the page: PDF for 2+ files offers "One PDF per file / All in one PDF" with a reorder list, and the "Images → one PDF" tool card is live in server mode. |
| FM-054 | **PDF page organizer** (mock 4b) | L | done | 2026-10-27. `pages` tool (`app/pdftools.py`) + `POST /api/pdf/thumbs`. Page cards as in mock 4b: click to select, drag to reorder, Rotate / Delete / Undo (an undo history behind every change), plus Earlier / Later buttons for touch and keyboard. One arrangement per PDF, with a pager for several. PyMuPDF `select()` keeps links and bookmarks. Up to 300 pages. Insert pages from another file: later. |
| FM-055 | PDF combine / split | M | done | 2026-10-27. Combine with FM-053 (`/api/combine`). Split is the `split` tool: every page, pull out pages into one PDF, or split into parts (a ZIP). Ranges like `1-3, 5, 8-`. Form fields across split parts: untested. |
| FM-056 | **Redact a PDF** | M | done | 2026-10-27, mock 3d. `redact` tool + `POST /api/pdf/find`. Find and mark: phone numbers, email addresses, account/ID numbers (off by default: noisier) and typed names or words; every mark can be skipped, and boxes can be drawn by hand (the only way on scanned pages, which the panel names). Redacting runs `apply_redactions` (text removed, picture pixels blacked out, covered drawings removed), deletes comments and links/fields under the marks, scrubs metadata, attachments and scripts, then re-reads the text under every box and **fails closed** if anything is left. Up to 100 pages. The mock's "Names" became "Names or words" (no name recognition: people type the names). Not done: content in hidden layers isn't searched; text that isn't in the text layer (scans, outlined text) can only be covered by drawn boxes, which do black out picture pixels. Legal/IT review before rollout, as the mock says. |
| FM-057 | Protect a PDF (watermark, page numbers, password) | M | done | 2026-10-27, mock 6c. `protect` tool on PyMuPDF (not pikepdf: already shipped, ADR 0003): diagonal watermark, `n / N` footer left/centre/right, AES-256 open password (8+ chars, never stored). Text is upright on rotated pages. The preview shows the PDF's real first page. |
| FM-058 | Office docs → PDF | M | todo | LibreOffice headless in its own container; adds `engines.office`. **Mock 6e** (turn 6, 2026-10-27). |
| FM-059 | Searchable PDF (OCR) | M | done | 2026-10-28 (batch 6). **Searchable PDF** (`ocr` tool): OCRmyPDF adds an invisible text layer to scanned pages (`--skip-text`, so typed pages are left alone; pages turned and straightened first); pictures become a one-page PDF. Own time limit `FILEMILL_OCR_TIMEOUT_S` (300). Tesseract from Debian in the image (`OCR_LANGS` build argument for more languages), OCRmyPDF from the Python dependencies (no Ghostscript needed); without them both tools show "Not set up on this server". Same day: the image went from 1.53 GB to 1.03 GB by taking OCRmyPDF from PyPI instead of Debian and dropping uv's download cache from the image. |
| FM-060 | Video and audio conversion | L | todo | FFmpeg; adds `engines.media`. Needs streaming upload and higher size limits. **Mock 6g** (turn 6, 2026-10-27). |
| FM-061 | **Bulk file renamer** | M | done | 2026-10-27, mock 6d. "Rename files" tool for every added file (pictures and PDFs), entirely in the browser in both modes: pattern with `{name}`, `{n}` (01, 02…; wider for 100+), `{date}` (the file's own date), Lower case and Spaces → dashes; extension kept; live before → after list; blocks clashes (case-insensitive, as Windows), forbidden characters, names ending in a space or dot, and names over 200 characters. Saved through "Download all" (one folder or one ZIP). Still open: accepting *any* file type for renaming only, find/replace and regex rules, renaming results at step 3. |
| FM-062 | Flip (horizontal/vertical) and grayscale in Crop & rotate | S | done | 2026-10-27, mock 3c. `flipH`/`flipV`/`gray` crop params; flips are in screen space (after rotation) on both server and browser; grayscale uses Rec. 709 weights on both, keeping transparency. |
| FM-063 | 3:2 crop ratio and per-file framing | S | done | 2026-10-27, mock 3c. 3:2 added (parity test extended with two Node-computed cases). "Frame each file separately" switch (off by default, so batches still share one frame); each file's frame starts from the shared one and the pager moves between them. |
| FM-064 | Compress a PDF | M | done | 2026-10-27. `pdfcompress` tool: Smallest / Balanced / Best quality resample images (PyMuPDF `rewrite_images`) and rewrite the file compactly; the original comes back if it isn't smaller. A 290 DPI photo scan shrinks well over 30% at every level. Ghostscript `/ebook` not needed so far. |
| FM-065 | Output options on Convert | S | done | 2026-10-27, mock 6e. "More options" disclosure, shown only when the format has settings: JPG/WEBP quality, PDF page resolution (72 / 200 / 300; 200 is the existing default, so the mock's 150 became 200), and ICO icon sizes. ICO added as an output format (server only). TIFF compression stays LZW (not exposed). Route display waits for FM-066. |
| FM-066 | Multi-step conversion routes (e.g. DOCX → PDF → PNG) | M | todo | From Filee research. Once FM-058 (Office) exists, chain engines on the server so any input reaches any image output. **Mock 6e** (turn 6, 2026-10-27). |
| FM-067 | Trace to SVG for logos | M | done | 2026-10-27. `trace` tool on vtracer (MIT; potrace is GPL and black-and-white only). Full colour or black and white (split halfway between the darkest and lightest tone, so light logos don't vanish), three detail levels. Traced at up to 1200 px; results over 15 MB are refused as "too much detail" (photos). Server only; the tile is hidden in browser mode. |
| FM-068 | Drag an image straight from another web page | S | done | 2026-10-27, decided browser-only to keep "no outbound network calls": the page copies the picture from the dropped `<img src>` or `text/uri-list` (http(s) or `data:` images only) with a CORS fetch. When the site doesn't allow it, the row says to save the picture first. Drags that start on FileMill's own page are ignored. A server-side fetch (opt-in, allow-list, private addresses refused; mock 6h) stays an idea if staff hit blocked sites often. |
| FM-069 | Install as an app (PWA) with a share target | M | idea | From Filee research. The browser equivalent of Filee's Send To: "Share → FileMill" from the OS and other apps. Manifest + `share_target` + service worker. **Mock 6h (notes)** (turn 6, 2026-10-27). |
| FM-100 | **Ctrl+K search** | S | done | 2026-10-27. Ctrl+K / ⌘K or the header's Search button. `web/filemill-search.js` ranks the existing `TOOLS` and `FMTS` (plus a few actions: Images → one PDF, Add files, Your recent jobs, admin views, theme, About) by label and everyday synonyms ("shrink" → Compress, "black out" → Redact, "iphone" → PNG/JPG). Combobox + listbox with arrow keys, Enter, Escape (focus returns), Tab kept inside; server-only items marked "Needs the server" and skipped in browser mode; before sign-in only theme and About. Pairs with IK-101 (start from the task) later. |
| FM-101 | **MCP readiness** | M | done | 2026-10-28, from the Claude Design mock "FileMill AI Assistants" ([ADR 0006](decisions/0006-mcp.md)). `POST /mcp` (Streamable HTTP, JSON replies) in `app/mcp.py`; tool calls go through the page's own routes, so limits, ClamAV, switched-off tools, workers, fair use and the audit log all apply, with `via` naming the assistant. Personal access keys (`app/assistants.py`, SHA-256 only, up to 10 each) on the AI assistants page, with setup steps for Claude Code, Copilot (VS Code) and others. Admin Settings: off by default; switching off refuses `/mcp` but keeps keys; which tools assistants may use; every key, remove one or all. Cut out, Redact and Rename aren't offered. Not yet: OAuth for assistant apps that only sign in that way. |
| FM-121 | **Create a password** (first tool in the **Create** area, IK-150; from IK-134) | M | todo | 2026-10-28, owner. Opens the Create tab (Convert · Edit · Check · Create). Made entirely in the browser with `crypto.getRandomValues` (no modulo bias); nothing is sent, logged or kept, and it works in browser mode too. **Passphrase**: 3-8 words from a built-in list (EFF long list, CC BY 3.0, added to THIRD_PARTY_NOTICES), separator (- . _ space, none), capitalise (none / first letter / one word), add a number and/or a symbol. **Password**: length 8-64, upper / lower / digits / symbols toggles, leave out look-alikes (0 O l 1 I), exclude characters you type. **Both**: live strength in plain words from the real entropy ("would take centuries to guess"), Copy with a "Copied" note, Make another, make several at once (e.g. 10 for new starters) with Copy all / save as .txt. **Company rules**: admins set minimum length and required character types on the Settings tab; every result follows them and the page says so. Tool can be switched off like any other. **Check a password** (the Check side of IK-134: strength + local breached-password list, never sent) is a separate later item. Layout follows the Convert / Edit / Check mocks; no mock of its own needed unless those don't cover the Create tab. Tests: generator rules and character sets (unit, many runs), admin rules applied, e2e copy and several-at-once. |

---

## Follow-ups found during the v1 build

| ID | Item | Status | Notes |
| --- | --- | --- | --- |
| FM-045 | `docker compose up --build`; confirm the ImageMagick ICO/TIFF fallback | done | 2026-10-26: image builds, healthcheck goes healthy, HEIC/ICO/TIFF/PDF/JPG convert, crop works, runs as non-root `filemill`, `magick` (IM 7) is on PATH. Docker program and data are on `L:\Docker`. |
| FM-046 | Thumbnails and crop preview for HEIC/TIFF/PDF in server mode | done | `POST /api/preview` (`app/preview.py`) returns size, kind and an upright thumbnail; the page uses it when `analyze()` fails. 2026-10-26. |
| FM-047 | Suggested format for files the browser can't analyse | done | Preview returns `alpha`/`kind` using Chrome-matching sampling (checked: 1228 vs 1223 colours on the HEIC fixture). 2026-10-26. |
| FM-048 | Swap httpx for httpx2 in the test client | done | 2026-10-27: `httpx2` (Pydantic's maintained continuation of httpx, which Starlette imports first) replaces `httpx` in the dev group, approved by the user. pytest now runs with no warnings. |
| FM-049 | ClamAV scan code: every upload checked before it is accepted | done | `app/scan.py` and 17 tests against a fake clamd. Fails closed. Dormant until FM-049b. |
| FM-049b | **Switch on ClamAV** | done (verified 2026-10-28) | Checked against real ClamAV 1.4.6 with the `docker-compose.clamav.yml` overlay: health shows `scan.ok`, EICAR is blocked (422), clean files and a 49 MB upload are scanned and accepted, and `StreamMaxLength` is 100 MB (default), double FileMill's 50 MB. Found and fixed: uploads over clamd's limit (possible once admins raise the upload limit) were reported as "scanner down" (503) because clamd hangs up mid-stream; they're now 413 "too big for the virus scanner" (still refused), told apart from a dead scanner by a ping. Also: body-less JSON POSTs (e.g. Settings reset) no longer need a declared size (411 is for uploads only). About 1 GB of RAM at rest. The plain compose file still runs without scanning for quick trials; deployment uses the overlay or the install guide's production compose. |

## Later / ideas (not committed)

| ID | Idea | Why it might matter |
| --- | --- | --- |
| FM-070 | Job queue (e.g. RQ/Arq) instead of in-request processing | Needed once OCR, video or Office jobs exceed request timeouts |
| FM-071 | ~~Server-side ZIP for "Download all"~~ | Done differently on 2026-10-26: `web/filemill-save.js` writes to one picked folder (Chrome/Edge) or builds a ZIP in the browser, so it works in browser mode too and needs no server round trip. |
| FM-074 | Crop variants from the research page (free aspect, handles) | **Done 2026-10-28.** Corner handles on every frame (the shape is kept), and a **Free** shape with corner and edge handles for any shape (`ratio: "free"`, `fw`/`fh`); Alt+arrows resize from the keyboard; the frame can now go down to 5%. `crop_rect` and `cropRect` still match (parity tests include Free). |
| FM-075 | Move tokens to daisyUI/Tailwind | Token names already match, so it's a rename-free swap |
| FM-076 | Paste from clipboard (Ctrl+V) to add files | **Done 2026-10-27.** Works anywhere on the page except text fields; screenshots named `image.png` become `Pasted image {date} {time}.png`. The drop hint mentions it. |
| FM-082 | "Advanced editor" link for power users | **Done 2026-10-27.** `FILEMILL_EDITOR_URL` (+ `FILEMILL_EDITOR_LABEL`) adds a card in Tools that opens the editor in a new tab; https/http only, checked at start-up. Hosting the editor (PdfCraft, Stirling-PDF…) is up to IT. |

---

## Done

_Finished items stay in their milestone tables with status `done`; this table records each batch and its commit._

| ID | Item | Done | Commit |
| --- | --- | --- | --- |
| FM-000 | Repo scaffold and source material imported | 2026-10-26 | 6dcbc22 |
| FM-001–045 | v1 build (Phases 1–4) including the first Docker run | 2026-10-26 | see git log |
| FM-049 | ClamAV scan code (dormant until FM-049b) | 2026-10-26 | 551bcf6 |
| FM-046, 047 | Server previews for files the browser can't decode | 2026-10-26 | e74ed8c |
| FM-053, 091 | Images → one PDF; PDF engine decision (ADR 0003) | 2026-10-27 | 1535c0d |
| FM-054, 055, 064 | PDF pages, split, compress | 2026-10-27 | e9f564e |
| FM-072, 090, 093, 095–098 | v1.5 small items: audit log, metrics, install guide, licence, screenshots, comparison | 2026-10-27 | d574176 |
| FM-048, 062, 063, 065, 076, 082 | Quick wins: crop flips/3:2/per-file frames, convert options, paste, editor link, httpx2 | 2026-10-27 | 50b0288, 351216a |
| FM-050, 057, 061 | Adjust photo, Protect PDF, Rename files | 2026-10-27 | ebb401d |
| — | Doc and code audit (5 bugs fixed) | 2026-10-27 | f9898ca |
| FM-068 | Drag a picture from another web page (browser-only); uploads must declare their size | 2026-10-27 | 8186374 |
| FM-056 | Redact PDF | 2026-10-27 | a8d4891 |
| FM-051, 080 | Cut out: lasso and magic wand | 2026-10-27 | 06b824d, 666e353 |
| FM-067 | Trace to SVG | 2026-10-27 | 6a4e87c |
| FM-073, 094, 099 | Sign-in (LDAP and trial), company branding, Your recent jobs and admin views | 2026-10-27 | 03a38ba, 224340f |
