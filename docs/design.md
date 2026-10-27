# Design rules

The spec is `design/FileMill B5.dc.html` with brand **Ink**. This page condenses the rules that are easy to break.

## Brand

- Typeface **Sora** 400–800, self-hosted woff2.
- Logo: the 2e wordmark. "FileMill" in Sora 800, letter-spacing −0.03em, dotless `ı` with lime square dots (0.2em, radius 0.04em). The icon is an indigo rounded square (radius 9/32), a white "F" stroke and a lime square at the bottom right. The source is the `isWord` branch of `design/FileMill Logo.dc.html`.
- Lime (`--accent`) is decorative only. Never put text on lime, or lime text on white.

## Tokens

The light and dark values are in `design/BUILD-PLAN.md` §3.1 and the `[data-brand="ink"]` rules in B5. Names follow daisyUI (`--color-base-100`, `--color-primary`, …) so a later Tailwind/daisyUI move is a rename-free swap.

Radius: 12px for cards and buttons, 10px for small controls, 999px for pills. Use shaded backgrounds rather than thin outlines.

## Motion

- Every animation plays once, in response to something. No infinite loops.
- Easing `cubic-bezier(.3,.7,.2,1)`; 0.35–0.45 s for movement, 0.2 s for colour.
- Hero demo: 3.4 s after a 0.8 s delay, once.
- `prefers-reduced-motion: reduce`: all durations are 1 ms and the demo shows its end state.

## Accessibility

- Hit targets ≥ 44 px (40 px for secondary pills).
- Text contrast ≥ 4.5:1 in both themes (check `--muted` on `--color-base-300`).
- The stepper is an `<ol>` with `aria-current="step"`; toggles use `aria-pressed`; the file list and step 3 status are `aria-live="polite"`.
- A 3 px `--brand` `:focus-visible` ring.
- Crop stage: arrow keys move the frame 2%, Shift+arrow 10%.
- Icons: Lucide, inlined, 2px stroke, only those already used in B5.
