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
| [0003](0003-pdf-engine.md) | Build the PDF tools on PyMuPDF, not Stirling-PDF | accepted |
| [0004](0004-licence.md) | License FileMill under AGPL-3.0 | accepted |
| [0005](0005-sign-in.md) | FileMill signs people in itself (LDAP or trial), before SSO | accepted |
| [0006](0006-mcp.md) | AI assistants reach FileMill over MCP with personal keys, off until an admin turns it on | accepted |

Pending decisions (open an ADR when work starts): job queue for long-running engines (FM-070).
