# Research: ArtCraft apps (getartcraft.com)

Researched 2026-10-26 as inspiration for future editing tools, especially lasso cut-outs.

Sources: [Apps](https://getartcraft.com/apps), [PhotoCraft](https://getartcraft.com/apps/photocraft), [PdfCraft](https://getartcraft.com/apps/pdfcraft).

## What it is

A suite of 13 free, open-source "Craft" apps written in Rust: PhotoCraft (image editor), PdfCraft (PDF workbench), VectorCraft, LightCraft, FilmCraft and more. Most are early alpha or in development. They run locally as native apps, and 12 of them also compile to WebAssembly "web builds" you can host yourself. Each app can be driven from a CLI, a JSON control channel or an MCP server. The pages say "free" and "open source" but don't name a licence.

## Relevant to FileMill

| App | What they show | What FileMill takes from it |
| --- | --- | --- |
| PhotoCraft | Selections, including "select subjects and objects" with masks refined on your machine; 16 adjustment layers (Levels, Curves, Hue/Saturation); 70+ filters; PSD round-trip | Cut-out tools (FM-051, FM-052, FM-080, FM-081). Keep Adjust photo (FM-050) to simple sliders, not Levels/Curves: FileMill is for quick jobs, not a Photoshop replacement |
| PdfCraft | "Rotate, delete, insert and reorder pages, with deep undo behind every change"; combine, extract and split keeping links, form fields, layers and bookmarks intact; opens encrypted PDFs and honours author permissions | Page organizer (FM-054): an undo history for every page change. Combine/split (FM-055): keep links, forms and bookmarks (pikepdf can) |

**Lasso detail:** the public pages don't describe ArtCraft's lasso behaviour (freehand vs polygon, magnetic edges, feathering). The interaction spec comes from FileMill's own mock 5a in `design/FileMill Tools Research.dc.html`: freehand or point lasso, keep inside or outside, preview on a checkerboard, and download a full-resolution transparent PNG. That mock also lists "Magic wand" (Next) and "Refine edge brush" (Later).

## Possible shortcut (not decided)

PdfCraft and PhotoCraft ship self-hostable WebAssembly builds. An "Advanced editor" link on FileMill's intranet to a self-hosted PdfCraft could cover power users without FileMill growing into a full editor. Before considering it, check the licence (not named on the site), maturity (early alpha) and whether it really makes no network calls. Tracked as FM-082.
