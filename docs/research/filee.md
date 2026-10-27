# Research: Filee (filee.sh)

Researched 2026-10-26. Filee is the local desktop tool that inspired FileMill. These notes record what it does, what FileMill should borrow, and where a hosted intranet tool is the better fit.

Sources: [filee.sh](https://filee.sh), [GitHub: KnifeLemon/Filee](https://github.com/KnifeLemon/Filee), [SourceForge](https://sourceforge.net/projects/filee/), [AlternativeTo](https://alternativeto.net/software/filee-1/about/). Figures differ between sources (filee.sh says 255 formats; SourceForge says about 180), so treat counts as approximate.

## What Filee is

A free, open-source (MIT) desktop converter: "Drag. Drop. Converted." It's fully released on Windows 10/11 and Linux, with macOS in preview, plus a `filee` command-line tool. It runs locally and works offline, with no accounts, ads or limits.

| Area | What it offers |
| --- | --- |
| Formats | Images (HEIC, WebP, AVIF, RAW, PSD…), PDF, Word/Excel/PowerPoint, HWP, e-books, video, audio, subtitles, archives, CAD, 3D, fonts. Plans multi-step routes, e.g. HWPX → PDF → PNG |
| Engines | Built-in for most formats; optional FFmpeg, LibreOffice, Calibre, Ghostscript and Pandoc, downloaded on demand |
| Image tools | Crop (1:1, 4:3, 3:2, 16:9, original) with "Crop & Next" / "Crop & Save", rotate, flip, grayscale, remove background, trace to SVG |
| PDF tools | Merge many files into one PDF, split by page range, compress |
| Batch | Converts in parallel; one failure doesn't stop the rest; pack results into one ZIP |
| Presets | Quality, resize, DPI, TIFF compression, ICO sizes, output folder, file names, keep original dates; per file type |
| Entry points | Ctrl-drag opens a "donut" of formats at the cursor; right-click "Convert with Filee"; Send To; watch folders; drag images straight from web pages |

## How it's built (from the GitHub README)

- C# on .NET 10 with Avalonia (cross-platform UI), and an Inno Setup installer for Windows. MIT, © 2026 Myeonggu Kim (KnifeLemon) and contributors.
- Engines: SkiaSharp and ImageMagick for images; Ghostscript, LibreOffice, Pandoc, calibre and FFmpeg downloaded on demand; 7-Zip for archives; rhwp for HWP; OCR language data for some presets.
- Multi-step routes are found automatically (e.g. HWP → HWPX → DOCX). The repo has `docs/ADDING-A-CONVERTER.md`, a good model for our own "add a tool" checklist.
- Very popular: about 13.4k stars and 860 forks when checked.

It's a desktop app, so none of its code drops into FileMill, but its engine choices back up ours: LibreOffice for Office, FFmpeg for media, and Ghostscript as a PDF compression option for FM-064.

## What FileMill already matches

Drag and drop anywhere, a suggested format, batch with per-file results (one failure doesn't stop the rest), crop with ratios, rotate, resize, compress, location clean-up, trim, HEIC/TIFF/ICO/PDF input, and save-all to one folder or one ZIP.

## Where a hosted intranet tool wins

- **Nothing to install or update** on each PC, and it works on locked-down machines where users can't install software.
- **One place for IT** to control engines, versions, limits and malware scanning (FM-049b), with central logs.
- **Heavy engines installed once** on the server (LibreOffice, FFmpeg, Ghostscript, OCR) instead of on every desktop.
- **Same tools on any device** with a browser, including Macs, Chromebooks and phones.

## Where Filee wins (and what a web page can't do)

- Works offline and has no upload size limit. FileMill needs the network and caps uploads (50 MB by default).
- OS integration: right-click menus, Send To, watch folders and the Ctrl-drag donut. A web page can't do these; the nearest equivalent is installing FileMill as an app (PWA) with a share target (FM-069).
- Keeping original file dates: browsers can't set a downloaded file's date.

## Ideas taken into the backlog

| Idea from Filee | Backlog |
| --- | --- |
| Merge many files into one PDF | FM-053 (already planned) |
| Split PDF by page ranges | FM-055 (already planned) |
| Remove background | FM-052 (already planned) |
| Flip and grayscale | FM-062 |
| 3:2 crop ratio, and per-file framing ("Crop & Next") | FM-063 |
| Compress a PDF | FM-064 |
| Output options: quality, DPI, ICO sizes, TIFF compression | FM-065 |
| Multi-step routes (e.g. DOCX → PDF → PNG) | FM-066 |
| Trace to SVG | FM-067 |
| Drag images straight from another web page | FM-068 |
| Send To / share menu | FM-069 |
| File-name presets | FM-061 (bulk renamer) |
