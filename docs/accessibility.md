# Accessibility statement

FileMill aims to meet **WCAG 2.2 level AA**. This page says what was checked, how, and what still falls short, so IT and procurement can judge it for themselves.

- **Checked:** 2026-10-27, on the app (`/`, including sign-in, every tool panel, results, search and the admin views) and the product page (`/about/`).
- **Browsers:** Chromium (Chrome and Edge) on desktop, at 1366×768, 1440×900, 1920×1080, a 1024×768 window and 200% zoom, in light and dark themes, with and without company branding. FileMill is for desktop browsers only.

## How it was checked

**Automated, on every test run** (`e2e/a11y.spec.ts` and the other browser tests):

- Every button, link, field and list option has an accessible name, and every picture has alt text (empty for decoration).
- One `h1` per screen and no skipped heading levels; no duplicate ids; no positive `tabindex`; the page language and title are set.
- Text contrast: at least 4.5:1 (3:1 for large text) on solid backgrounds, measured in both themes and with a yellow company brand. Company colours are adjusted automatically to keep this ([configuration](configuration.md#branding)).
- A visible focus ring at every stop when tabbing through the home page and the product page.
- No sideways scrolling and no clipped buttons at the window sizes above and at 200% zoom.
- Reduced motion: animations stop, and the product page shows its route in full.

**By hand:** the keyboard routes below; the skip link; Escape closing the search box and the user menu with focus going back to where it was; status messages announced through live regions.

**Not yet:** a screen reader (NVDA, JAWS or Narrator) walkthrough, and an outside audit. Both should happen before a public-sector rollout.

## What works with the keyboard

- The four areas (Convert, Edit, Check, Create, also Alt+1 to Alt+4): adding files (Choose files, or paste with Ctrl+V), choosing a format or tool, running it and saving results.
- **Ctrl+K search** to jump to any tool or format; arrows, Enter and Escape.
- **PDF pages:** select pages, then Rotate, Earlier, Later, Delete and Undo, without dragging.
- **Polls and forms:** every answer is a real radio button, checkbox or text box; ranking has Up and Down buttons beside each choice (dragging is optional); each chart has a written summary above it. Present mode works from the keyboard: arrows move between questions, H hides results, F goes full screen, Escape closes.
- **Share a secret link:** the limits are standard sliders with their value read out ("7 days"); the secret can be shown or hidden; the reader's page needs one button press and no drag or timing.
- **Crop & rotate:** the frame moves with the arrow keys (Shift for bigger steps) and resizes with Alt and the arrow keys, so the handles aren't needed; shape, size, rotate and flip are buttons.
- **Workspace** (hands-on tools): its own page heading (the tool's name, `h1`), a breadcrumb, Back to FileMill, a Files list of buttons, and zoom buttons with the level announced. Everything in the tools works as it does in the card.
- **Before/after previews** (Adjust photo, Compress, Resize): the divider is a slider ("Before and after divider"), and the sizes below it are announced when they change.
- **AI assistants:** the Create a key dialog takes focus, closes with Escape, and its Claude Code / Copilot / Other choice is a tab list. Removing a key asks first in an inline alert, not a pop-up.
- **Sign a PDF:** typing a name makes a signature without drawing. Every placed box is a button: arrow keys move it (Shift for bigger steps), Alt and arrows resize it, Delete removes it, Escape lets go; moves are announced. The placed list has a Remove button for each item.
- **Redact PDF:** "Find and mark" and "Names or words" mark text without drawing; each mark is a button that can be skipped.
- **Cut out, Points mode:** Enter closes the outline and Backspace removes the last point; the magic wand's tolerance is a slider.
- **Check:** every check is a form with a button; the verdict is a `role="status"` card whose colour, icon shape and words agree, with the reasons under a Why? button.
- **Create:** every tool is fields and buttons. Pictures (chart, timeline, QR code) come with a text description (the chart's to copy as alt text); the PDF tools' preview picture has alt text; fields the reader wasn't sure of (business cards, receipts) are marked with a ? button that says what to check, and saving moves focus to the first one left.
- Sign-in, the user menu, Your recent jobs, and the Admin page (its section list, the save bar with Undo, Usage & savings, Audit log and Branding).

## Known gaps

| Where | What | Workaround |
| --- | --- | --- |
| Cut out (lasso, magic wand) | Placing outline points and wand clicks needs a mouse, pen or touchscreen | Ask a colleague, or use Remove location / Crop for simpler jobs. A keyboard way to place points is on the list |
| Blur or pixelate | Drawing a box needs a pointer | None yet; each box drawn is a button that removes it |
| Sign a PDF | The signature pad needs a pointer | Type or Upload make a signature without one |
| Redact PDF | Drawing a box by hand needs a pointer (needed on scanned pages) | Find and mark covers typed text; scans need a pointer for now |
| PDF pages | Dragging cards is pointer-only | Earlier and Later do the same with the keyboard |
| Screen readers | Not yet tested with one | Report problems to IT, who can pass them on |
| Product page | Always light colours (it's FileMill's own brand page) | Browser zoom and high-contrast settings still work |

## Reporting a problem

Tell your IT team what you were doing and what went wrong; the request id in the browser's network panel (`X-Request-Id`) helps them find it in the audit log. Developers: add the case to `e2e/a11y.spec.ts` when you fix it.
