# Product page (`/about/`)

The page for people deciding whether to run FileMill, mostly IT. Staff use the app at `/`; this page explains it. Built 2026-10-27 from the **FileMill Product Landing D2** mock (Claude Design; the latest is in `FileMill landing prototype-handoff(3).zip`, whose redesign of two sections was applied the same day) and the October review guide.

## Files

| File | What it is |
| --- | --- |
| `web/about/index.html` | All content as static HTML: it reads fully without JavaScript |
| `web/about/landing.css` | Its own styles (`l-` classes); doesn't touch the app's styles or the company branding tokens |
| `web/about/landing.js` | The live demo, the route animation and the copy button |
| `e2e/landing.spec.ts` | Browser tests (see [testing.md](testing.md)) |

FastAPI's static mount serves it (`/about` redirects to `/about/`). On the public demo site (FM-119) it is the front page instead: `scripts/build_demo_site.py` puts it at the root and the app (browser mode) at `/app/`, rewriting `../` to `app/` and the app's About links to `../`; `.github/workflows/demo.yml` runs it, and `tests/test_demo_site.py` checks every link lands. Every link and asset path is relative, so it also works under a Pages subfolder such as `/filemill/about/`.

## Rules (different from the app's B5 rules)

- **Always FileMill's own Ink brand, in light colours.** Company branding is for the app staff use, not the product's own page.
- **One moving part:** the two trips in "Where does the file go?" (a free website and your FileMill, side by side) fill their timelines stop by stop, once, when the section comes into view. With reduced motion, or without JavaScript, both show in full. No reveal animations on every section (the mock had them; the review guide and Anti Slop both advise against). It's plain CSS transitions, so no animation library.
- **The demo is real.** "Try it on a real file" uses the app's own browser converter (`web/filemill-engine.js`), never uploads, and its results are real files.
- **Every claim must be true of the code.** When a feature ships, update "Not built yet", the FAQ's "What isn't ready yet?", the tool list and the formats line together. Things to keep in step: the four areas and the Check questions ("What people use it for" and the Check FAQ; links and files are never called safe), the formats line (`E.FMTS`, server inputs), sign-in modes (ADR 0005), retention (60 minutes by default), and that the image isn't published yet (`docs/install.md`).
- **Sizes:** desktop only. Headline `clamp(44px, 7.5vw, 112px)`; section titles up to 72 px; sections 80–128 px apart (the mock's 148 px headline and 180 px gaps were too much). Pill buttons, no shadows at rest, no hairline rules (Taste Skill house rules, as applied in the mock).
- **Copy:** no em dashes, no invented numbers, specific calls to action ("Set it up for your team", "Try the browser demo"), FAQ questions IT really asks (Anti Slop).

## Changes from the D2 mock

- "Coming next" listed PDF pages and redaction, which are built; replaced with what isn't built yet.
- Sign-in now describes the directory (LDAP) and trial modes; the mock assumed a sign-in proxy.
- The install block builds from the repository (no image is published yet) instead of `ghcr.io/your-org/filemill`, and links to the install guide.
- "No outbound calls" became "never sent to an outside conversion service" (FileMill does talk to the directory and ClamAV).
- "What people use it for" adds a **PDF tools** row to the mock's four picture rows (the mock still listed PDF tools as coming next), so its subtitle no longer says "Four tools"; the rest of the tools are in an "Also" line. The compress example says "Same photo, far smaller" rather than the mock's unmeasured "610 KB".
- The timelines wrap their lines outside the `<ol>` (the mock put them inside, which isn't valid HTML).
- The FAQ uses native `<details>`, so it works with the keyboard and without JavaScript; "Who sees what" is a real table.
- Header and footer use the 2e wordmark (lime-dot i's), as in the app.
- The mock's IBM Plex Mono is replaced by the system monospace font: no extra download for one code block.

## Changes for the redesign (2026-10-29)

- "What people use it for" follows the app's four areas: Convert, Edit pictures (was Crop and resize, Compress, Clean and trim), PDF tools, Check and Create (Create a password until 2026-11-04, when the Create tools grew to 16).
- "Who sees what" adds Report to IT and the admin's reports, password rules; the FAQ adds "Does the Check area look things up online?" and drops searchable PDFs from "What isn't ready yet?" (built in batch 6).
