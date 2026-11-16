# Plan: the v2 mocks (FM-143)

The five v2 mocks in the Claude Design project are the first-round mocks with the **follow-up additions A–G** from the
2026-10-29 mock review added in place (the prompts are in [design/MOCK-PROMPTS.md](../../design/MOCK-PROMPTS.md)).
Copies are now in `design/` (`FileMill … v2.dc.html`). Compared with the app on 2026-11-08: **none of A–G is built**;
everything else in the mocks already is. The mocks predate polls (FM-141), secret links (FM-142) and the 2026-11-07
Check fixes, which stay as built.

## What's new, by mock

| Mock | Addition | What staff get | Server work | Size |
| --- | --- | --- | --- | --- |
| Convert v2 | **D. Keep or remove photo details** | One control in Convert's options, "Keep photo details (date, camera, place)", recommended off when a photo records where it was taken; a "Has location" chip on those files; the result says "Location and camera details removed" | `strip` option on convert (the clean tool's code already does it) | S |
| Edit v2 | **A1. Copy text, in the page** | The words beside a preview of the scan, Copy all / per page, Save as text file; unsure words marked with a dotted underline and "?"; "no text found" and multi-page states | Word confidences from Tesseract (as card_read does) | M |
| Edit v2 | **A2. Shrink can't reach the size** | "It can't get under 2 MB", the honest reason, what it did (18.4 → 6.1 MB), then **Save the 6.1 MB copy** or **Split it into 2 PDFs** (estimated sizes), Back to Edit | Return the best result with the refusal; split-to-fit | M |
| Edit v2 | **G. Workspace leftovers** | Redact finds Names, Postal addresses and Dates (suggestions to confirm one by one, "Mark all of this kind"); Crop output size in pixels with lock ratio; a true 100% zoom beside Fit; a picture strip to switch between open files; Cut out "Remove a plain background" | Redact finders for names, addresses, dates | L |
| App Moments v2 | **B. Locked PDF: type the password, try again** | The failed-job card asks for the password (show/hide), Try again, "used once and not kept"; wrong password, success ("Unlocked and done"), and one locked file among many | Accept a PDF password for one job (pikepdf), never stored or logged | M |
| App Moments v2 | **C. During an update** | A calm full-width card while the server is away for a planned update ("Back by 18:30. This page will reload by itself", from whom), browser tools still usable, server tools marked "Back after the update", "FileMill is back" note | An admin's planned-update window (start, end, who) shown in the notice and used when the server is unreachable | M |
| Admin v2 | **E. Find a setting, version, welcome line** | "Find a tool or setting" filtering every section (Enter jumps); "FileMill 0.1.0, installed …" with release notes (no "up to date" claim); Branding: a Welcome line with a start-screen preview; seat prices labelled "a month" with "about $X a year" | Version from the package; welcome line in branding | M |
| Check and Fix v2 | **F. Is this password safe to use?** | A Check tile and screen: password hidden by default, "Checked on this computer. Never sent or saved."; Don't (one of the most common passwords) / Be careful (short, a name and a year) / a modest positive; reasons under Why? (length, dictionary word, keyboard pattern, year); "Make a stronger one" opens Create a password; never claims "hasn't been leaked"; no Report to IT | None: a common-password list shipped in the page | M |

## Decisions (maintainer, 2026-11-08: both approved as proposed)

1. **F (password check):** FileMill can't ask an online breach service, so the check uses a list of common passwords
   shipped with FileMill. Proposed: the UK NCSC's list of the 100,000 most common passwords (Open Government Licence,
   about 1 MB, loaded only on that screen).
2. **C (update in progress):** FileMill can't tell a planned update from an outage by itself. Proposed: the admin's
   notice gains an optional "planned update" window (from, until); when the server can't be reached inside that
   window, staff see the update card instead of the outage one.

## Order

| Batch | Mock | Additions |
| --- | --- | --- |
| 1 ✓ | Convert v2 | D (done 2026-11-08) |
| 2 ✓ | Check and Fix v2 | F (done 2026-11-08) |
| 3 ✓ | Admin v2 | E (done 2026-11-08) |
| 4 ✓ | App Moments v2 | B, C (done 2026-11-08) |
| 5 ✓ | Edit v2 | A1, A2 (done 2026-11-08) |
| 6 ✓ | Edit v2 | G (done 2026-11-16): Redact names, addresses and dates; crop to an exact size; true 100% zoom and keys; finished files ticked; remove a plain background |

Then FM-058 (Office documents to PDF). A check-in after each batch.
