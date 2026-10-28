# Idea kit

A parking place for ideas we may want later. **Nothing here is committed work.** When an idea is chosen, it moves to [backlog.md](backlog.md) with an `FM-` ID and its row here is marked `→ FM-xxx`.

The [backlog](backlog.md) is what we're building; this page is what we *might* build.

## How to add and evaluate an idea

- Give it the next free `IK-` ID (never reuse IDs) and put it in the section where it fits best. A short name and one line on why it helps is enough to start.
- **The 10% rule:** for any app or file type, look for the everyday 10% that non-technical staff actually use (and that companies buy licences for) and make that easy. The advanced 90% stays out on purpose. See the backlog's guiding principle.
- Before promoting an idea to the backlog, run the **fit test**, which comes from the guiding principle at the top of the backlog:
  1. **Common job?** Do ordinary, non-technical staff need this often, not just power users?
  2. **Simple?** Can it be done in FileMill's three steps without new jargon?
  3. **Replaces something worse?** A paid licence, an outside website, or a desktop install?
  4. **IT-safe?** Can it run self-hosted with no outbound calls and no stored files?
  5. **Cost?** Rough size: S ≤ ½ day, M ≈ 1 day, L ≈ 2+ days.

  Mostly "yes" means promote it. Mostly "no" means mark it `parked` with the reason, or point power users to a full editor (FM-082).
- **Status:** `new` (just captured), `evaluating`, `parked` (with reason), `→ FM-xxx` (promoted).
- **Picks** (★) are worth evaluating first.

---

## IT and admin

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-001 | ★ **Rollout kit** | Adoption is the hard part. A one-page user guide, an announcement email and intranet post, a browser favourites policy that adds FileMill, and a list of outside converter sites to block once it's live. Without the block, people keep using the old sites. | S | → FM-108 |
| IK-002 | ★ **"Licences saved" report** | Turns usage metrics (FM-072) into "412 PDF merges this month ≈ X Acrobat seats not needed", which is what gets management to approve it. | S | → FM-109 |
| IK-003 | ★ **No-retention mode** | Return the result directly and keep nothing on disk; also make the 1-hour storage window configurable. Healthcare, legal and finance compliance teams may require it. | M | → FM-113 |
| IK-004 | ★ **Windows Server install without Docker** | Many small and mid-size IT teams run only Windows: a Windows service plus IIS in front, with an installer script. | M | new |
| IK-005 | SBOM, signed images, security headers | Procurement and security reviews ask for an SBOM (a list of every component in the image) and signed images. A strict browser security policy so the page can't load outside resources. | S | → FM-114 |
| IK-006 | Accessibility statement (WCAG 2.2 AA) | Public sector and larger companies often require one before rollout. The page is already built to the rules; this is mostly documenting and checking. | S | → FM-110 |
| IK-007 | Admin settings | Turn tools on or off, set limits per group (e.g. a bigger upload limit for marketing) and set retention, without editing env vars. Needs sign-in (FM-073). | M | → FM-102 |
| IK-008 | Fair-use limits | Per-user limits on concurrent jobs and jobs per minute, so one person's 500-file batch doesn't slow everyone else. | S | → FM-115 |
| IK-009 | Offline / private-network install | Mirror ClamAV definitions internally and keep the image complete, so it runs with no internet at all. | S | new |
| IK-010 | Teams / SharePoint tab | Put FileMill where people already work: mostly a manifest and allowing the page to be embedded. | S | new |
| IK-011 | ~~"Stateless by design" note~~ | Superseded 2026-10-28: FileMill now keeps job history, branding and settings in `/data`, so the useful note is "what to back up", which [install.md](install.md) covers. | S | superseded |
| IK-012 | **Check and report a suspicious file or link** | Employees check a pasted link (against locally mirrored phishing and malware-URL lists) or, later, a file (ClamAV, optional hash lookup) and report it through Security's existing route. Results are only "known threat found", "no known threat found — this does not mean the item is safe", or "check incomplete"; never "safe". Security-owned and gated on discovery, Security approval and the pilot prerequisites. Full plan: [proposals/suspicious-check.md](proposals/suspicious-check.md). | L | new (not approved) |

## Everyday staff (non-technical)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-101 | ★ **Start from the task, not the format** | Big buttons: "Make it smaller for email", "Send as a PDF", "Open an iPhone photo", "Combine into one PDF". People think in tasks, not file formats. The biggest simplicity win. | M | new |
| IK-102 | ★ **Shrink to a target size** | "Make it under 2 MB" for job portals, government forms and email limits. Lower quality, then dimensions, until it fits. | M | → FM-116 |
| IK-103 | ★ **Sign a PDF** | Draw, type or upload a signature and place it on the page. One of the most common reasons people ask for Acrobat. | M | → FM-117 |
| IK-104 | ★ **Straighten a photo of a document into a clean PDF** | Reworded 2026-10-28 for desktop-only: someone photographs a page on their phone, adds the photo on their computer, and FileMill detects the page edges, straightens it, makes it black-and-white and saves a PDF. Replaces phone scanner apps for field staff, drivers and techs without a phone layout. | L | new |
| IK-105 | Annotate a screenshot | Arrows, boxes, text and highlights. Constant need for IT tickets, how-to guides and reporting problems. | M | new |
| IK-106 | Blur faces, plates or details | One-click blur or pixelate on a region, for insurance photos, social posts and incident reports. | S | → FM-106 |
| IK-107 | Copy result to clipboard | Paste straight into email, Teams or Word, with no saving or finding the file. | S | → FM-105 |
| IK-108 | Copy text from a picture or scan | Text recognition that just gives the text (lighter than FM-059's searchable PDF). | M | → FM-112 |
| IK-109 | Before/after preview for compress and resize | See quality and the new file size before downloading, instead of guessing at a slider. | M | → FM-111 |
| IK-110 | "What happened and what to do next" | Every error comes with a next step, e.g. password-protected PDF → "ask the sender for an unlocked copy". | S | new |
| IK-111 | Recent results in this browser | Re-download anything from the last hour after closing the tab by mistake. | S | → FM-107 |
| IK-112 | Fill in a simple PDF form | Type into form fields and save; another common Acrobat-only task. | M | new |
| IK-113 | Interface in several languages | Many workplaces have staff whose first language isn't English; all page text is already in one place. | M | new |
| IK-114 | **Make a process diagram or org chart** | Everyday job that companies buy Visio or Miro for. The small, useful version: choose a template (process flow, org chart), type the steps or names, and export a clean diagram (PNG, SVG or PDF). Note for the fit test: this *creates* a file rather than converting one, a stretch from FileMill's "everyday file jobs"; it could run entirely in the browser (e.g. text → diagram), so no server cost. | M–L | new |
| IK-115 | **Motion pass: one clean motion system** | Owner, 2026-10-28: the layout is right, the movement could be cleaner. Replace one-off transitions with motion tokens (durations and easings), make every animation explain a change (card → workspace, files arriving, pages reordering, results landing), and keep it quiet: transform and opacity only, no bounce, never blocking input, reduced motion respected. Claude Design reviews the repo and proposes it. | M | → FM-120 |
| IK-116 | **Compare two PDFs** | Drop the old and new version of a contract, policy or quote and see what changed: added, removed and changed wording highlighted side by side, with a list of changes to jump through, and a marked-up PDF to save. Acrobat Pro's "Compare files" is a common reason a few people per team keep a paid seat; the free alternative is uploading confidential contracts to an online diff site. Fits FileMill well: PyMuPDF already reads the text and positions (no new install), it runs on the company server, and it reuses the workspace (two pages side by side). Scans need OCR first (FM-059). Mainly for legal, procurement, HR and managers: roughly the 10% who review documents rather than make them. | M | idea |

## By file type

Room for ideas about *what kinds of files* FileMill handles and *which simple edits* make sense for each. The [ArtCraft suite](research/artcraft.md) maps neatly onto these (PhotoCraft ≈ Photoshop, PdfCraft ≈ Acrobat, WordCraft ≈ Word and so on) and is a good source of inspiration. For each one, the question is: **what's the 10% of this app that ordinary staff use, and that a company pays a licence for?** Capture that, not the advanced features.

### Images (PhotoCraft, LightCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-201 | _(add ideas here)_ | | | |

### PDF (PdfCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-301 | _(add ideas here)_ | | | |

### Documents: Word, text (WordCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-401 | _(add ideas here)_ | | | |

### Spreadsheets (GridCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-501 | _(add ideas here)_ | | | |

### Presentations (DeckCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-601 | _(add ideas here)_ | | | |

### Vector and logos (VectorCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-701 | _(add ideas here)_ | | | |

### Video (FilmCraft) and audio (SoundCraft)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-801 | _(add ideas here)_ | | | |

### Other (CAD, archives, fonts, …)

| ID | Idea | Why it might matter | Size | Status |
| --- | --- | --- | --- | --- |
| IK-901 | _(add ideas here)_ | | | |

---

## Where these ideas came from

- 2026-10-26: brainstorm after the honest assessment of FileMill's chances (IT and everyday-staff ideas, IK-001–113). Related committed work is in the backlog's v1.5 milestone.
- Research notes: [Filee](research/filee.md), [ArtCraft](research/artcraft.md).
