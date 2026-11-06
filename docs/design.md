# Design rules

The spec is `design/FileMill B5.dc.html` with brand **Ink**. This page condenses the rules that are easy to break.

## Brand

- Typeface **Sora** 400–800, self-hosted woff2.
- Logo: the 2e wordmark. "FileMill" in Sora 800, letter-spacing −0.03em, dotless `ı` with lime square dots (0.2em, radius 0.04em). The icon is an indigo rounded square (radius 9/32), a white "F" stroke and a lime square at the bottom right. The source is the `isWord` branch of `design/FileMill Logo.dc.html`.
- Lime (`--accent`) is decorative only. Never put text on lime, or lime text on white.

## Tokens

The light and dark values are in `design/BUILD-PLAN.md` §3.1 and the `[data-brand="ink"]` rules in B5. Names follow daisyUI (`--color-base-100`, `--color-primary`, …) so a later Tailwind/daisyUI move is a rename-free swap.

Radius: 12px for cards and buttons, 10px for small controls, 999px for pills. Use shaded backgrounds rather than thin outlines.

## Assets

- Hero demo picture: `web/img/hero.svg`, an original illustration that replaces the watermarked `tractor.png`.
- Icons: `web/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, plus `logo.svg` (icon mark with theme tokens). Rebuild the PNGs from the SVG geometry if the mark changes.
- The header wordmark is live text (Sora 800), not an image, so it follows the theme.

## Motion

From the Claude Design "FileMill Motion Pass" (FM-120). Motion explains what changed; it's never decoration.

- Every animation plays once, in response to something. No infinite loops.
- Use the tokens only: `--dur-1` 120 ms for state and exits, `--dur-2` 200 ms for enters, `--dur-3` 300 ms for moves; `--ease-enter`, `--ease-exit`, `--ease-move`. A raw ms value or `cubic-bezier` in a review is a bug.
- Animate only `transform` and `opacity`; colour changes on small controls may use `--dur-1`. Never width, height, min-height, left/top or margin.
- Controls are usable from the first frame: no delay on buttons, nothing waits for an animation to end. Direct manipulation (drag, draw, lasso, crop handles, arrow keys) follows the input 1:1.
- No bounce or overshoot, no glow or blur-in, no hover lift, no shimmer or pulsing, no counting numbers, no stagger longer than ~300 ms (30 ms per item).
- The moments: the card grows into the workspace and back (View Transition `fm-surface`); steps slide 12 px the way you went; files and PDF pages move with FLIP (`web/filemill-motion.js`); found Redact marks appear in reading order; zoom eases from the old size; the job tick fades in without bounce and Download is usable at once; "Saving…" shows only after 400 ms; pictures fade in over still placeholders; the theme cross-fades the whole page.
- Hero demo: 3.4 s after a 0.8 s delay, once (the only exception).
- `prefers-reduced-motion: reduce` sets the tokens to 0, stops all animations, transitions and view transitions, and the demo shows its end state (`e2e/a11y.spec.ts` checks nothing is still running).

## Supported screens

**Desktop browsers only** (maintainer decision 2026-10-27, replacing B5's 375 px phone layout). Design and test for 1366×768, 1440×900 and 1920×1080; the page must also work in a 1024×768 window and at 200% zoom (a 1440×900 window then lays out like 720×450): no sideways scrolling, no clipped buttons, controls wrap rather than hide. Don't add phone or tablet layouts, device detection or a "use a desktop" screen. Pointer events and keyboard alternatives to dragging stay, because mice and keyboard users need them. B5's phone frames in `design/` are history, not spec.

## Accessibility

- Hit targets ≥ 44 px (40 px for secondary pills, chips and token buttons; 36 px only for the small pager arrows from B5).
- Text contrast ≥ 4.5:1 in both themes. Checked 2026-10-26: `--muted` on `--color-base-300` is 6.06 (light) and 6.52 (dark); every text/background token pair used is ≥ 5.6.
- The stepper is an `<ol>` with `aria-current="step"`; toggles use `aria-pressed`; the file list and step 3 status are `aria-live="polite"`.
- A 3 px `--brand` `:focus-visible` ring.
- Crop stage: arrow keys move the frame 2%, Shift+arrow 10%.
- Icons: Lucide, inlined, 2px stroke. Add a new one only for a new tool or control, and keep the set small (B5's, plus the tool icons, up/down, external link).
