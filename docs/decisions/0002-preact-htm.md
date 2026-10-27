# 0002: Preact + htm (vendored) for the page

- **Status:** accepted
- **Date:** 2026-10-26

## Context

ADR 0001 said "no framework required". Porting B5 showed that a hand-rolled `innerHTML` render loses the things that make the design feel right: CSS transitions on the sliding thumbs, step bars and nav underline restart on every render, and a range slider loses focus while it's being dragged. B5 itself is a React-style class with `renderVals()`.

## Decision

Use Preact with htm through the single-file `htm/preact/standalone.module.js` bundle (htm 3.1.1, about 13 KB), vendored as `web/vendor/htm-preact-standalone.js`. `web/app.js` is one class component with one state object; `render()` holds the ported `renderVals()` logic.

- No build step and no npm at runtime. The file is committed.
- No CDN, so the page makes no external network calls.

## Consequences

- Keyed diffing keeps DOM nodes, so transitions and focus behave as in the prototype.
- To upgrade: `npm pack htm@<version>` and copy `preact/standalone.module.js` over the vendored file.
- If the page outgrows a single component, split it into function components in the same file before reaching for a bundler.
