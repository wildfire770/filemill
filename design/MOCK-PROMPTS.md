# Claude Design prompts: the clean UI redesign (2026-10-28)

Prompts for the full redesign, in the order they were written. Paste the **shared preamble** first, then one
prompt. Hand the finished handoffs (zips) back for building; shared pieces (drop zone, results list, error
cards, notes) get built first so every area picks them up.

| Mock | Status |
| --- | --- |
| Check (was "Check & fix") | mocked by owner; built 2026-10-29 |
| Convert | mocked by owner; built 2026-10-29 (FM-123) |
| Edit | mocked by owner; built 2026-10-29 (FM-124) |
| Create a password (Create area, FM-121) | mocked by owner (also drew its admin section); built |
| Admin | mocked by owner; built 2026-10-29 (FM-125) |
| App shell, sign-in, account, Ctrl+K, status and help moments | mocked by owner; built 2026-10-29 (FM-122) |
| Public site + live demo refresh (FM-119) | content refreshed in the existing landing design without a new mock (2026-10-29) |
| Follow-ups from the mock review (A–G) | see the last section |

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

## Themed passphrases (IK-151, add-on to Create a password) · DONE: mocked by owner and built (c6f5d89), do not mock again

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

## Follow-ups from the mock review (2026-10-29)

Gaps found by comparing every mock with the built app (the 2026-10-29 bug sweep). The four areas, the Admin page and
the app moments are all built, so these prompts ask for **additions to the existing mocks**, not new pages. Paste the
shared preamble above first, then the **follow-up preamble** below, then one prompt.

| Mock | Status |
| --- | --- |
| A. Edit: Copy text result, and Shrink when it can't get small enough | to do |
| B. Failed job: locked PDF, type the password and try again | to do |
| C. Upgrade in progress | to do |
| D. Convert: keep or remove photo details | to do |
| E. Admin: find a setting, version line, welcome line | to do |
| F. Check: "Is this password safe to use?" | needs a maintainer decision first (see the prompt) |
| G. Workspace leftovers: Redact finds more, plain background, exact crop size, 100% zoom, picture strip | to do |

### Follow-up preamble

```
FileMill is built: four areas (Convert · Edit · Check · Create), an Admin page, and the app moments. Design ONLY the
addition described below, inside the existing FileMill mock it belongs to, so it reads as part of the same screen
(same header, panels, verdict card, pop-up notes, buttons, motion tokens). Show light and dark. Desktop only
(1280–1920, survives 200% zoom and keyboard-only use). Plain words for office staff, no jargon. Rules that now
apply everywhere:
- FileMill never contacts the internet. Nothing may need an outside service, lookup or download.
- Files are deleted after 60 minutes (admins can change it). Job history never keeps file names.
- For links, files and QR codes the best answer is "No known problems found" on a grey card, never "Safe" or a
  green tick, because no check can prove that.
- Money is in US dollars by default ($).
```

### A. Edit: Copy text result, and Shrink when it can't get small enough

```
In the "FileMill Edit" mock, add two result screens.

1. Copy text (reads the words in a photo or scan). Today the result is only a download. Design an in-page result:
   - The words in a readable panel beside a small preview of the scan, with Copy all and "Save as text file".
   - Words the reader wasn't sure of are marked (dotted underline and a quiet "?" chip), with one line explaining
     why: "Reading a scan can mix up 0 and O, or 1 and l. Two words were hard to read and are marked."
   - A calm reminder: "Check names and numbers before you use them."
   - States: clear scan (nothing marked); several unsure words; no text found ("FileMill found no words in this
     picture. Is it a photo of a document? Try a straighter, brighter one."); a multi-page PDF (page headings,
     Copy per page).
   Example scan: a letter from "Northfield Housing" about a damp survey on 4 November.
2. Shrink to a size (compress a PDF or photo to "under 2 MB"). Design the moment it can't get there:
   - Headline "It can't get under 2 MB", then the honest reason in one line: "The smallest it can make is 6.1 MB,
     because 24 pages of photos are a lot for one email."
   - What was done: "18.4 MB → 6.1 MB, 67% smaller. Photos were shrunk as far as they can go and still be readable."
   - Next steps as buttons: "Save the 6.1 MB copy" and "Split it into 2 PDFs" (with "two files of 12 pages each
     would be about 3 MB each"), plus "Back to Edit".
   - The split result: two files with their sizes, Save all.
```

### B. Failed job: locked PDF, type the password and try again

```
In the "FileMill App Moments" mock's "a job failed" card, design the locked-PDF case end to end.

- The card: "The PDF has a password, so FileMill can't open it. Your original file hasn't changed."
- Inside the card: a password field (show/hide), "Try again", and a quiet line "The password is used once for
  this job and not kept."
- States: typing; wrong password ("That password didn't open it. Check with whoever sent it."); success (the card
  gives way to the normal result, with a pop-up note "Unlocked and done"); several files where only one is locked
  (the others finish; the card names the locked one).
- Keyboard: Enter tries again; focus lands in the password field when the card appears.
```

### C. Upgrade in progress

```
In the "FileMill App Moments" mock, the admin's notice ("FileMill will be updated tonight at 18:00. Save anything
you need before then.") is built. Design what staff see DURING the upgrade, while the server is briefly away:

- A calm full-width card (not an error): "FileMill is being updated. Back by 18:30. This page will reload by
  itself." with who said so ("From Alex Morgan, IT") and when it started.
- What still works: "Browser tools still work: convert pictures, crop, resize, make a password, check a message,"
  with those tools usable and server-only tools marked "Back after the update".
- When it returns: the card goes, a pop-up note "FileMill is back", nothing lost.
- Show it beside the existing "server unreachable" card (unplanned) so the difference is obvious.
```

### D. Convert: keep or remove photo details

```
In the "FileMill Convert" mock, add the photo-details choice the mock showed but the app doesn't have yet.

- Today conversions keep each photo's date, camera and place (GPS). Add one control in Convert's options:
  "Keep photo details (date, camera, place)". Show the default, and recommend OFF when the files include a
  location, with a one-line reason ("These photos record where they were taken").
- Files with a location get a gentle chip in the file list: "Has location".
- After converting with details removed, the result card says "Location and camera details removed".
- One control, not a settings panel. Show: no photos; photos without location; photos with location.
```

### E. Admin: find a setting, version line, welcome line

```
In the "FileMill Admin" mock, add three small things the mock showed but the app doesn't have yet:

1. "Find a tool or setting" search at the top of the section list: typing "size" or "logo" filters to matching
   settings across all sections, highlights the match, and Enter jumps to it. Empty result: "Nothing matches. Try
   other words, like 'size' or 'logo'."
2. A version line in Overview: "FileMill 3.4.0". FileMill can't check the internet for updates, so show only the
   installed version, when it was installed, and a link to the release notes. No "up to date" claim.
3. Branding: a "Welcome line" (the sentence under the company name on the start screen, e.g. "Files, with
   FileMill") with a live "Start screen preview" beside it, light and dark.
Also: in "What FileMill replaces" the licence prices are entered per person per MONTH in the app (the mock said per
year). Label the fields "a month" and show the estimate as "about $X a year".
```

### F. Check: "Is this password safe to use?"

```
MAINTAINER DECISION FIRST: FileMill can't contact the internet, so it cannot ask a breached-password service. This check
can only judge strength and compare against a list of common and leaked passwords shipped inside FileMill (a large
offline list, refreshed with each FileMill release). Confirm that's acceptable before mocking.

In the "FileMill Check and Fix" mock, add a tile "Is this password safe to use?" and its screen, linked from Create
a password's "Already have one? Check a password".
- A password box (hidden by default, show/hide) and a strong privacy line: "Checked on this computer. Never sent or
  saved." Nothing is logged, and there is no Report to IT on this card.
- The verdict card: Don't ("It's one of the most common passwords. It would be guessed in seconds."), Be careful
  ("It's short, and uses a name and a year"), or a modest positive ("Strong: it would take centuries to guess").
  Never claim it "hasn't been leaked".
- Under "Why?": plain reasons (length, a dictionary word, a keyboard pattern like "qwerty", a year).
- One next step: "Make a stronger one" (opens Create a password with the company's rules).
```

### G. Workspace leftovers

```
In the "FileMill Workspace" mock (the full-screen tools), these were shown but aren't built. Design each as a small
addition to the existing tool, not a new screen:

1. Redact: "Find" adds Names, Postal addresses and Dates beside the existing phone numbers, emails and ID numbers.
   Matches are suggestions to confirm one by one (they will sometimes be wrong), with Skip and "Mark all of this
   kind".
2. Cut out: "Remove a plain background" for logos and product photos on white, black or one colour: one click on
   the background colour, a tolerance slider, the preview on a checkerboard.
3. Crop: output size as fields ("Width 1200 px, height 630 px", lock ratio), with the existing presets kept (Email
   signature, LinkedIn, Slides 16:9).
4. Zoom: a true "100%" (actual pixels) beside Fit, with the current zoom shown and +/− keys.
5. A picture strip under the canvas when several files are open: thumbnails to switch between them, the current
   one marked, finished ones ticked.
```
