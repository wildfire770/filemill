# Design prototypes

The clickable prototypes FileMill was built from. They are **reference only**: nothing here is served by the app or
copied into the Docker image, and the people, companies, addresses and figures in them are made up.

| File | What it shows |
| --- | --- |
| `FileMill B5.dc.html` | The original page design: converter, edit tools, light and dark |
| `FileMill Logo.dc.html` | The logo (variant `word` is the wordmark in use) |
| `FileMill Tools Research.dc.html` | Early mocks for the picture and PDF tools |
| `FileMill Convert`, `Edit`, `Check and Fix`, `Create`, `Admin`, `App Moments`, `Create Ideas` (`.dc.html`) | The 2026-10 redesign, all built |
| `BUILD-PLAN.md` | The original phased plan (the working copy is [docs/backlog.md](../docs/backlog.md)) |
| `MOCK-PROMPTS.md` | The prompts that produced the redesign mocks |
| `TOOLS-API.md` | The first tools contract, now folded into [docs/api.md](../docs/api.md) |

Open a `.dc.html` file to read it: the markup between `<x-dc>` and `</x-dc>` is the template, and its `{{ name }}` holes
are filled by `renderVals()` in the `<script data-dc-script>` block. They need the design tool's runtime to run.
