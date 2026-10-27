# Research: ArtCraft apps (getartcraft.com)

Researched 2026-10-26 as inspiration for future editing tools, especially lasso cut-outs.

Sources: [Apps](https://getartcraft.com/apps), [PhotoCraft](https://getartcraft.com/apps/photocraft), [PdfCraft](https://getartcraft.com/apps/pdfcraft), [GitHub: storytold](https://github.com/storytold), [GitHub: storytold/photocraft](https://github.com/storytold/photocraft).

## What it is

An open-source take on the Adobe suite (PhotoCraft ≈ Photoshop, PdfCraft ≈ Acrobat, VectorCraft ≈ Illustrator, and so on): 13 free "Craft" apps written in Rust: PhotoCraft (image editor), PdfCraft (PDF workbench), VectorCraft, LightCraft, FilmCraft and more. Most are early alpha or in development. They run locally as native apps, and 12 of them also compile to WebAssembly "web builds" you can host yourself. Each app can be driven from a CLI, a JSON control channel or an MCP server. **Licences (checked 2026-10-26 on GitHub):** PhotoCraft is dual-licensed MIT or Apache-2.0 ("at your option"; `LICENSE-MIT` says "Copyright (c) 2026 ArtCraft Team and the PhotoCraft contributors"). The GitHub org listing shows Apache-2.0 for the other repos, so check each repo's own licence files before borrowing. The ArtCraft name and logos are trademarks and aren't covered by the licence.

## Relevant to FileMill

| App | What they show | What FileMill takes from it |
| --- | --- | --- |
| PhotoCraft | Selections, including "select subjects and objects" with masks refined on your machine; 16 adjustment layers (Levels, Curves, Hue/Saturation); 70+ filters; PSD round-trip | Cut-out tools (FM-051, FM-052, FM-080, FM-081). Keep Adjust photo (FM-050) to simple sliders, not Levels/Curves: FileMill is for quick jobs, not a Photoshop replacement |
| PdfCraft | "Rotate, delete, insert and reorder pages, with deep undo behind every change"; combine, extract and split keeping links, form fields, layers and bookmarks intact; opens encrypted PDFs and honours author permissions | Page organizer (FM-054): an undo history for every page change. Combine/split (FM-055): keep links, forms and bookmarks (pikepdf can) |

## The lasso we want: Photoshop-style, as in PhotoCraft

"Lasso crop" here means Photoshop's lasso family. PhotoCraft's README lists the same tools: **Lasso** (freehand), **Polygonal Lasso**, **Magnetic Lasso**, plus Magic Wand, Quick Selection, Object Selection, Select Subject, Feather (with expand, contract, smooth, grow) and Select and Mask for hair-fine edges.

Where the code is (useful to read or port with attribution under the MIT option):

| What | File | Notes |
| --- | --- | --- |
| Magnetic Lasso | `crates/algo/src/magnetic.rs` (~600 lines, depends only on `std` plus a `Rect` type) | "Live wire" (Mortensen & Barrett, SIGGRAPH 1995). Sobel edge strength, non-maximum suppression with sub-pixel edge centres, node cost (centre 0.43, strength 0.43, length 0.02, guide pull 0.4) plus a direction cost (0.14). Dijkstra over 8-connected pixels inside a corridor around the pointer's path. `snap()` moves fastening points onto the strongest nearby edge. Settings: `width` 1–256 px (default 10), `contrast` 0.01–1 (default 0.1). Includes Ramer–Douglas–Peucker `simplify()` |
| Lasso / polygon selection | `crates/algo/src/selection/lasso.rs` (~290 lines) | Freehand and polygonal are both just a point list, filled with the even-odd rule. Anti-aliased by analytic horizontal coverage over 4 sub-rows per pixel, giving an 8-bit mask; only tiles the edge crosses are rasterised. No feathering or add/subtract here; those live elsewhere. For FileMill, Pillow's `ImageDraw.polygon` on a 4× mask then downscale gives the same result |
| Marquee | `crates/algo/src/selection/marquee.rs` | Not read yet |
| Selection distance / feather | `crates/algo/src/selection/distance.rs`, `selection_blur.rs` | Not read yet |
| Matting, segmentation | `crates/algo/src/matting.rs`, `segment.rs` | Possible reference for Select Subject / refine edge |

**Porting note:** FileMill is Python + JavaScript, so this is a port, not a drop-in. Magnetic tracing has to feel live, so it would run in the browser (JS, on the preview image), with the final polygon sent to the server for the full-resolution mask. If we port code, keep PhotoCraft's MIT copyright notice in the ported file and in a `THIRD_PARTY_NOTICES.md`.

**Interaction spec for the first version** comes from FileMill's own mock 5a in `design/FileMill Tools Research.dc.html`: freehand or point lasso, keep inside or outside, preview on a checkerboard, and download a full-resolution transparent PNG. That mock also lists "Magic wand" (Next) and "Refine edge brush" (Later).

## Possible shortcut (not decided)

PdfCraft and PhotoCraft ship self-hostable WebAssembly builds. An "Advanced editor" link on FileMill's intranet to a self-hosted PdfCraft could cover power users without FileMill growing into a full editor. Before considering it, check each app's licence (PhotoCraft is MIT/Apache-2.0; others show Apache-2.0), maturity (early alpha) and whether it really makes no network calls. Tracked as FM-082.
