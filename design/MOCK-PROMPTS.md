# Claude Design prompts: the clean UI redesign (2026-10-28)

Prompts for the full redesign, in the order they were written. Paste the **shared preamble** first, then one
prompt. Hand the finished handoffs (zips) back for building; shared pieces (drop zone, results list, error
cards, notes) get built first so every area picks them up.

| Mock | Status |
| --- | --- |
| Check (was "Check & fix") | done by owner |
| Convert | in progress |
| Edit | in progress |
| Create a password (Create area, FM-121) | done by owner (also drew its admin section) |
| Admin | to do |
| App shell, sign-in, account, Ctrl+K, status and help moments | to do |
| Public site + live demo refresh (FM-119), to match the new look; starts from the landing prototype handoffs | later, after the app redesign |

## Shared preamble

```
FileMill is a self-hosted intranet tool for non-technical office staff. Redesign this area in the same visual
language as the "Check" mock (tiles, verdict-card clarity, spacing, type), keeping the B5 tokens, Sora,
light + dark, and the Motion Pass timings (--dur-1/2/3, ease-enter/exit/move). Desktop only (1280–1920 wide,
must survive 200% zoom and keyboard-only use). Plain words, no jargon. Motion explains, never decorates.
Top-level nav: Convert · Edit · Check · Create (Create shown as "coming later" until it has a tool),
plus Ctrl+K search and the admin's company branding.
```

## Check

```
Using FileMill's look (B5 tokens; the Workspace and Motion Pass mocks), design:
1. A "Check" area beside Convert and Edit, with tiles written as questions: "Is this message a scam?",
   "Is this email really from them?", "Is this link or file safe?", "Why won't this open?",
   "Is this ready to send?", "What's my computer?".
2. One verdict card pattern used by all of them: Safe / Be careful / Don't (colour + icon + one-line reason),
   the evidence folded away, and the single next step as a button (e.g. "Report to IT", "Call the supplier").
   Show each state, light and dark.
3. Signature moments, with timings from the motion tokens: a drop zone that says what's being dragged in before the
   drop ("3 photos and a PDF") and suggests actions; a file's thumbnail travelling from step 1 to its result in step 3;
   an "Undo" note after removing something; "Try a sample" on an empty start screen; a "?" shortcuts overlay.
Desktop only; plain words for non-technical staff; motion that explains, never decorates.
```

## Convert

```
Design the Convert area: "turn this file into that file", in batches.

Entry (empty state)
- One large drop zone that's the hero of the page, plus "Choose files" and "Try a sample".
- Under it, the common jobs as quick-start tiles: HEIC → JPG, Pictures → PDF, PDF → pictures, WEBP/PNG → JPG,
  Word/Excel → PDF (shown as "Not set up on this server" in a dimmed style), Logo → SVG (Trace).
- A small "What can I convert?" link that opens a format matrix (from → to) instead of a wall of text.

Smart drop
- While files are dragged over: "3 photos and a PDF" with suggested actions before the drop.
- After the drop: a file list (thumbnail, name, size, type chip, remove with Undo) and a clear "Turn into" picker:
  big format choices (JPG, PNG, WEBP, PDF, SVG), with the best one pre-picked and a one-line reason
  ("JPG: smallest for photos, opens everywhere").
- Mixed batches: show which files each choice applies to; files that can't convert are greyed with why.
- Options folded behind "More options" (quality, max size, keep metadata, one PDF vs one per file).

Working and done
- Per-file progress that settles into results in place (the thumbnail travels from the list to its result).
- Results: Save all (zip), per-file Save / Copy, and a size story ("4.2 MB → 680 KB, 84% smaller").
- Errors as plain verdict-style cards: what happened, one next step (e.g. "This PDF has a password: Unlock it").
- "Do something else with these" chips that hand results to Edit tools (Compress, Combine, Sign).

States to show: empty, dragging, files added, mixed batch, working, done, one failed, dark mode.
```

## Edit

```
Design the Edit area: change a file without changing its type. Two kinds of tools:

Quick tools (one screen, options then go): Compress / shrink to a size, Resize, Compress PDF, Combine PDFs,
Split PDF, Protect PDF, Rename files, Searchable PDF, Copy text.
Hands-on editors (open the full-screen Workspace from the "FileMill Workspace" mock — keep that layout, just
restyle to match): Sign a PDF, Redact, PDF pages, Crop & rotate, Cut out, Blur or pixelate.

Entry
- Tiles grouped by what people have, not by tech: "Pictures", "PDFs", "Scans", "Lots of files".
  Each tile: icon, verb-first name, one-line job ("Get under 2 MB for email"), and a small marker for the
  hands-on editors so people know a bigger screen opens.
- If files are already dropped, only the tools that fit are shown, best match first.

Quick-tool screen
- File list on the left, the tool's few options on the right with live hints ("about 640 KB"),
  the before/after slider for Compress and Resize, one main button whose label says the result
  ("Shrink 3 photos").
- Copy text result: the text shown in a readable panel with Copy, and a "check names and numbers" note.

Hand-off into the Workspace
- Show the transition from tile → Workspace (card grows into the full screen) and back.

Shared with Convert: the same results list, size story, Undo notes, verdict-style errors, and "Do something
else with these" chips.

States to show: tool grid empty, grid filtered by dropped files, a quick tool before/after, Copy text result,
the Workspace restyled (Sign a PDF), an error, dark mode.
```

## Create a password (FM-121)

```
Design the Create area and its first tool, "Create a password".

Create area (entry)
- Fourth top-level tab: Convert · Edit · Check · Create. Same tile style as the other areas.
- Tiles: "Create a password" (live), plus dimmed "Coming later" tiles for "Diagram or org chart",
  "QR code", "Email signature", so the area doesn't look empty and shows where it's going.
- No drop zone here: Create starts from nothing, so the hero is the tiles, not a file well.

Create a password (one screen, no steps)
- Top: a mode switch, "Passphrase" (default) | "Password".
- Centre, the hero: the generated result, big, in a readable monospaced/large type, with:
  - "Copy" (main button) → "Copied" confirmation that fades back (motion tokens, no pop-up)
  - "Make another" (icon + key hint "Space" or "R"), with a quick swap animation between results
  - the strength in plain words right under it: a short bar + "Very strong: would take centuries to guess",
    never just "Entropy 77 bits" (show bits only in a small "Why?" disclosure).
  - Passphrase words lightly colour-separated so they're easy to read aloud and type.
- Options panel beside it (right side), live: every change makes a new result instantly.
  Passphrase: Number of words (3–8 stepper/slider), Separator (- . _ space none, as chips),
  Capitals (None / First letters / One word), Add a number (toggle), Add a symbol (toggle).
  Password: Length (8–64 slider + number), Upper, Lower, Numbers, Symbols (toggles),
  "Leave out look-alikes (0 O l 1 I)" (toggle), "Leave out these characters" (small text field).
- Company rules: if the admin set rules, a calm note at the top of the options:
  "Your company asks for at least 14 characters with a number. Every password here follows that."
  Options that would break the rules are disabled with a short reason, not hidden.
- "Make several" (for IT handing out new-starter passwords): a disclosure to pick how many (e.g. 10),
  shows a numbered list with a copy button per row, plus "Copy all" and "Save as .txt".
- Privacy line, small and reassuring, near the result: "Made on this computer. Never sent or saved."
- Tip strip: "Use a different one for every account" + link to "Check a password" in the Check area
  (shown as coming later).

Admin side (Settings tab, one small section)
- "Passwords": minimum length, required types (upper, lower, number, symbol), allow passphrases (toggle).
  Live preview of an example that meets the rules.

States to show: Create entry; Passphrase default; Password mode with look-alikes off; company rules
note with one disabled option; Copied state; Make several (10) list; weak setting (e.g. 3 words,
no extras) showing an honest "OK, but longer is safer" strength; the admin Settings section; dark mode.
Keyboard: Tab order result → Copy → Make another → options; visible focus; announces "Copied" to
screen readers.
```

## Admin

```
Design FileMill's admin area: a fresh, clean redesign in the same language as the new Convert / Edit /
Check / Create mocks. Audience: an IT person or office manager, not a sysadmin. Everything is changed here
in the app (environment variables are only first-run defaults; secrets and infrastructure stay out of the UI).

Structure
- Reached from the account menu ("Admin"), visible only to admins. Left-side section list, content on the
  right, a calm page header with the company name/logo. Sections:
  1. Overview (new, the landing page)
  2. Tools & formats
  3. Files & privacy
  4. People & limits
  5. Passwords (new, for Create a password)
  6. AI assistants
  7. Branding
  8. Usage & savings
  9. Audit log
  "Your recent jobs" stays in the normal (non-admin) account menu, not here.

1. Overview — "Is FileMill healthy and is it worth it?" at a glance
- Status cards in plain words, verdict-style (Good / Needs attention / Off):
  Virus scanning (ClamAV, with "signatures updated 2 h ago"), Engines (PDF, HEIC, Text recognition with
  languages, Office "not set up", Media "not set up"), Sign-in (LDAP on/off), Storage/cleanup.
  Each "Needs attention" card has one next step ("How to set up Office conversion →" docs link).
- This month: jobs, people, top 5 tools (small bar list), and "Licences saved: about £1,240 a year".
- Version + "What's new" link.

2. Tools & formats
- Every tool as a row grouped by area (Convert, Edit, Check, Create) with an on/off switch, a one-line
  description and its usage count. "Not set up on this server" tools shown with the reason, switch disabled.
- Formats: which input/output formats are allowed (chips), e.g. turn off SVG uploads.
- Optional "Advanced editor" link (name + URL) shown to staff for jobs FileMill doesn't do.

3. Files & privacy
- Max file size (MB), how long results are kept (minutes), "Keep nothing" (no retention) switch,
  "Recent results in this browser" switch, how long job history is kept (days).
- Each setting shows its effect in a sentence ("Results are deleted 60 minutes after they're made").

4. People & limits
- Sign-in session length (hours). Fair use per person: jobs at once, jobs per minute, with a sentence
  ("Nobody can run more than 3 jobs at the same time").

5. Passwords (Create a password)
- Minimum length, required types (upper, lower, number, symbol), allow passphrases; live example that meets
  the rules. Same as the section shown in the Create a password mock — reuse it.

6. AI assistants (off by default)
- Master switch with a plain explanation of what it allows (people connect Claude, Copilot etc. with a
  personal key). Per-tool switches for what assistants may use. List of people with active keys + revoke.

7. Branding
- Company name, main colour (with contrast check + live preview of a button and the header), logo upload,
  a short welcome line. Live preview of the start screen in light and dark.

8. Usage & savings
- Jobs over time (simple chart), by tool, by area, by person (top 10), busiest hours.
- Licences saved: seat price per PDF licence and per picture tool, currency, and the yearly estimate
  with how it's worked out in one sentence. Export CSV.

9. Audit log
- Filterable table (person, tool, date range, result: done / failed / blocked by virus scan, via: web or
  assistant), search, export CSV. Rows are plain sentences ("Sam signed contract.pdf").

Patterns across all sections
- Settings save with an explicit "Save changes" bar that appears when something changed, plus "Undo";
  show who changed it last and when ("Changed by Alex, 2 days ago").
- Every value shows its default and a "Reset to default".
- Validation inline in plain words; nothing technical (no env var names, no JSON).

States to show: Overview all good; Overview with ClamAV "Needs attention"; Tools & formats with one tool
switched off and one not set up; Files & privacy with unsaved changes bar; AI assistants off and on with
keys; Branding with a low-contrast colour warning; Usage & savings; Audit log filtered; dark mode.
Keyboard and screen-reader friendly; switches announce their state.
```

## App shell, sign-in, account, Ctrl+K, status and help moments

```
Design the remaining FileMill screens in the same language as the Convert / Edit / Check / Create / Admin mocks.

1. App shell: header with company logo/name, tabs Convert · Edit · Check · Create, Ctrl+K search button
   (with key hint), theme toggle, account menu. States: signed out, signed in, admin, browser-only mode
   (no server: tools that need it marked), narrow desktop window / 200% zoom.
2. Sign-in: company-branded, username + password (company directory sign-in), plain errors
   ("That password didn't work. Use the same one as your computer."), caps-lock hint, "Signed out after
   8 hours" message, light + dark.
3. Account menu + pages: Your recent jobs (list with tool, file, when, Save again until it expires,
   clear filters), "Connect an AI assistant" (make a personal key, shown once with Copy, list + revoke,
   short how-to for Claude / Copilot; hidden when the admin has assistants off), sign out.
4. Ctrl+K search: type a job in plain words ("shrink under 2 MB", "pages 3 to 5", "heic"), results show
   tools with the setting pre-filled as a chip, recent jobs, and help answers; keyboard-first.
5. Status moments: server unreachable (retry, keep working in browser mode), a job failed (verdict-style
   card + next step), page not found, maintenance/upgrade notice from the admin.
6. Help moments: "?" shortcuts overlay; first-visit welcome (one card, three steps, dismissible);
   "Try a sample" picker (photo, scanned letter, contract).
7. Notes that pop up and fade: Copied, Saved, Removed · Undo, Settings saved · Undo — one consistent style
   and position, timings from the motion tokens, announced to screen readers.
Show light and dark for each.
```

## Themed passphrases (IK-151, add-on to Create a password)

```
Add a "Theme" option to the existing "Create a password" screen in FileMill (keep its layout, options panel and
motion). Audience: office staff who find passphrases hard to remember; IT teaches them to build passphrases from a
world they love (e.g. a film saga, a sport, a hobby).

1. A third choice beside Passphrase | Password: "Themed passphrase".
2. Theme picker: a row of built-in theme tiles with a small icon each (Space, Fantasy, Football, Cooking, Music,
   The sea, Gardens, Film night), plus a "Your own words" tile.
3. "Your own words": a text box where people type 8 to 30 words they associate with something they love
   (example placeholder: "jawa, hoth, speeder, saber, cruiser, wookiee, droid, falcon"), shown as removable chips,
   with a counter ("12 words · enough") and a calm privacy line: "Your words stay on this computer. Never sent or saved."
4. The result area shows three themed passphrases at once (e.g. "Jawa.hoth.speederbike", "SABER-cruiser-STAR"),
   each with Copy, and under each a one-line picture to remember it by ("a Jawa on Hoth riding a speeder bike").
5. Honest strength: when the theme list is small, show a gentle note "Your words are a small list, so we added one
   random word to keep it strong", and the added word looks slightly different (e.g. underlined) so people see why.
6. A short tip: "Don't use words from your public profile, your pet's name, or the team you post about."
States: built-in theme chosen; own words with too few words (button disabled, "Add 5 more words"); own words enough;
the "we added a word" note; Copied; dark mode. Desktop only, plain words, keyboard friendly.
```
