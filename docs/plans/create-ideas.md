# Plan: the new Create tools and the "New Ideas" (IK-152 to IK-165)

From the maintainer's Claude Design mocks **FileMill Create Ideas** (nine Create tools, IK-157 to IK-165; copy in
`design/`) and **FileMill New Ideas** (IK-152 to IK-156; in the Claude Design project). The maintainer asked for both to be
built (2026-10-30). Ideas are recorded in [ideas.md](../ideas.md).

## Decisions

1. **PDFs are made on the server** (maintainer, 2026-10-30). The browser sends the words (names, labels, notice text); the
   server draws the PDF with PyMuPDF, which FileMill already has, and the result is deleted after 60 minutes like every
   result. Exact millimetres, so Avery labels and badges line up. Not available in the browser-only demo (those tiles say
   "Needs the server").
2. **The PDFs use Sora**, the app's font, in the company colours from branding. `app/fonts/sora-{400,600,800}.ttf` were
   converted once from @fontsource/sora 5.1.0's WOFF files (OFL 1.1, `app/fonts/OFL.txt`); PyMuPDF can't read WOFF2.
3. **Everything else stays in the browser**: text (out-of-office, fixed text), .ics, SVG and PNG pictures (chart,
   timeline, meeting background). Nothing sent.
4. **Money is in dollars** by default: the chart's "Pounds" option becomes "Money ($)", following the admin's currency
   setting.
5. **Fix copied text** (IK-154) goes in Create, not Edit as the mock suggests: Edit works on files, and this starts from
   pasted text.
6. **Each new tool has an admin switch** and a Ctrl+K entry, like the other tools.

## Order

| Batch | Tools | Engine | Size |
| --- | --- | --- | --- |
| 1 ✓ | Write an out-of-office (IK-158 → FM-128), Make a calendar invite (IK-161 → FM-129), Fix copied text (IK-154 → FM-130). Done 2026-10-30, with the Admin page's offices and company holidays | Browser: text, .ics | S each |
| 2 ✓ | Make a chart (IK-159 → FM-131), Make a timeline (IK-165 → FM-132), Meeting background and profile photo (IK-156 → FM-133). Done 2026-10-30 | Browser: SVG / PNG | S each |
| 3 ✓ | Done 2026-10-30 (FM-134..138; Letter or A4, Letter by default as the currency is dollars). Make a notice (IK-157), Sign-in and sign-up sheets (IK-164), Certificates (IK-163), Name cards and badges (IK-162), Asset and stock labels (IK-160) | Server: `POST /api/create/pdf` with PyMuPDF and Sora; Code 128 drawn as bars; the labels' QR made in the browser (qrcode-generator) and sent as its grid | S each |
| 4 ✓ | Done 2026-11-04: Business card to a contact (IK-155 → FM-139), Receipt photos to an expense pack (IK-153 → FM-140; straightening without OpenCV, tilt only) | Server: OCR (FM-112); receipts also want straightening (IK-104, needs OpenCV: maintainer's OK for the package) | S, M |
| 5 | Recipes (IK-152) | Browser + Admin: save the steps of a finished job; IT publishes team recipes | M |

A check-in after each batch, with a commit and push.

## Shared pieces

- **The Create grid** grows from 3 tiles to 14, so it gets groups: *For people* (out-of-office, invite, name cards,
  certificates, meeting background), *For the office* (notice, sign-in sheets, labels, QR code), *For slides and
  documents* (chart, timeline, fix copied text), *Accounts* (password).
- **One editor layout** for every Create tool, from the mock: options on the left, a live preview on the right in the
  company colours, the save buttons under the preview.
- **One PDF endpoint**, `POST /api/create/pdf` with `{kind, ...fields}`, validated per kind with size limits (e.g. at most
  500 names or labels), drawn in `app/create_pdf.py`, returned like any result.
