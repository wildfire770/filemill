# FileMill documentation

Start here. Each document has one job; if two disagree, the order below decides which wins.

| Document | Purpose | Update when |
| --- | --- | --- |
| [backlog.md](backlog.md) | What to build, in what order, and how we know it's done | An item starts, finishes, or a new idea comes up |
| [ideas.md](ideas.md) | Idea kit: things we *might* build, with a fit test for deciding | Any new idea; promote to the backlog when chosen |
| [architecture.md](architecture.md) | How the pieces fit: stack, layout, request flow, modes | A module, engine or data flow changes |
| [api.md](api.md) | HTTP contract between the page and the server | Any route, field, header or error text changes |
| [configuration.md](configuration.md) | Environment variables and limits | A setting is added or a default changes |
| [testing.md](testing.md) | Fixtures, test layers, commands | Tests or fixtures are added |
| [design.md](design.md) | Brand, tokens, motion and accessibility rules | The visual spec changes |
| [accessibility.md](accessibility.md) | WCAG 2.2 AA statement: what was checked, keyboard routes, known gaps | Anything changes how people use the page |
| [landing.md](landing.md) | The product page at `/about/`: files, rules, and what must stay true | A feature ships or the page changes |
| [proposals/](proposals/) | Longer plans for ideas that need more than a line ([suspicious file or link check](proposals/suspicious-check.md)) | A proposal is written, approved or dropped |
| [plans/](plans/) | Build plans for bigger pieces, with the maintainer's decisions ([Check area](plans/check-area.md), [new Create tools](plans/create-ideas.md)) | A plan is agreed or a batch finishes |
| [research/](research/) | Notes on tools and approaches we looked at ([Filee](research/filee.md), [ArtCraft](research/artcraft.md)) | New research informs the backlog |
| [development.md](development.md) | Running from a checkout, the tests, Docker on your own PC, routes, limits and layout today | A route, limit or module changes |
| [launch.md](launch.md) | Going public: the maintainer's decisions, the switch-day checklist, and how to tell people | Before the repository goes public |
| [install.md](install.md) | Installing on a company server: compose with ClamAV and HTTPS, proxy settings, sizing, go-live checklist | Deployment steps, defaults or the image change |
| [rollout/](rollout/) | Getting staff to use it: one-page staff guide, announcement email and intranet post, browser favourites policy, sites to block | The tools, sign-in or the launch plan change |
| [operations.md](operations.md) | Audit log and metrics: fields, privacy rule, Prometheus setup | An audit field or metric changes |
| [comparison.md](comparison.md) | FileMill next to Stirling-PDF, ConvertX, Transmute, VERT and Filee | Before quoting it; re-check the other projects |
| [decisions/](decisions/) | Architecture decision records (ADRs) | A choice is made that someone might later question |
| [../CHANGELOG.md](../CHANGELOG.md) | What shipped, per version | Every merged change that users or operators notice |

## Source material

The original handoff lives in [`../design/`](../design/) and is **read-only reference**:

- `BUILD-PLAN.md`: the original phased plan. [backlog.md](backlog.md) is the working copy, so track progress there, not in the plan.
- `FileMill B5.dc.html`: the visual and interaction spec.
- `FileMill Logo.dc.html`: the logo (variant `word`).
- `TOOLS-API.md`: the original tools contract, now folded into [api.md](api.md).
- The 2026-10 redesign (maintainer's Claude Design mocks, all built): `FileMill Convert`, `Edit`, `Check and Fix`, `Create`, `Admin`, `App Moments` and `Create Ideas` (`.dc.html`). The prompts that produced them, and the follow-up prompts A–G, are in `MOCK-PROMPTS.md`. Newer files (the v2 mocks and "New Ideas") live in the Claude Design project until they're built.
- `FileMill Tools Research.dc.html`: mocks for Phase 5+ tools. Turn 6 (2026-10-27) adds 6a–6h for the v1.5 and v2 backlog; each backlog row names its mock.

To read a `.dc.html` file: the markup between `<x-dc>` and `</x-dc>` is the template, and `{{ name }}` holes are filled by `renderVals()` in the `<script data-dc-script>` block.

## Conventions

- Write for people: short sentences, and user-facing error text exactly as the page will show it.
- Dates are absolute (`2026-10-26`), never "last week".
- Backlog IDs (`FM-012`) are permanent. Don't reuse or renumber them.
- A change to the API, configuration or behaviour updates its doc in the same commit.
