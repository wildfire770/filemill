# Architecture decision records

One file per decision: `NNNN-short-title.md`, numbered in order and never renumbered. If a decision is replaced, mark it `superseded by NNNN` rather than deleting it.

Template:

```
# NNNN: Title

- **Status:** proposed | accepted | superseded by NNNN
- **Date:** YYYY-MM-DD

## Context
## Decision
## Consequences
```

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-stack.md) | FastAPI backend with a framework-free front end | accepted (front end refined by 0002) |
| [0002](0002-preact-htm.md) | Preact + htm (vendored) for the page | accepted |

Pending decisions (open an ADR when work starts): multi-file endpoint shape for FM-053; job queue for long-running engines (FM-070).
