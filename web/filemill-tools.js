import { serverPost, kb } from './filemill-engine.js';

// FileMill edit tools ("quick wins"). Browser fallback via <canvas>; server mode posts to /api/tools/{id}.
export const TOOLS = [
  { id: 'crop', label: 'Crop & rotate', verb: 'Crop', sub: 'Shape and frame', suffix: 'cropped', icon: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2' },
  { id: 'resize', label: 'Resize', verb: 'Resize', sub: 'Longest side', suffix: 'resized', icon: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7' },
  { id: 'compress', label: 'Compress', verb: 'Compress', sub: 'Same format, smaller', suffix: 'compressed', icon: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7' },
  { id: 'clean', label: 'Remove location', verb: 'Clean', sub: 'Strip GPS & camera data', suffix: 'clean', icon: 'M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0ZM2 2l20 20' },
  { id: 'trim', label: 'Trim borders', verb: 'Trim', sub: 'Transparent edges', suffix: 'trimmed', icon: 'M5 3a2 2 0 0 0-2 2M19 3a2 2 0 0 1 2 2M21 19a2 2 0 0 1-2 2M5 21a2 2 0 0 1-2-2M9 3h1M14 3h1M9 21h1M14 21h1M3 9v1M21 9v1M3 14v1M21 14v1' },
  { id: 'cutout', label: 'Cut out', verb: 'Cut out', sub: 'Lasso around it', suffix: 'cutout', icon: 'M7 22a5 5 0 0 1-2-4M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z' },
  // Server only: tracing needs vtracer.
  { id: 'trace', server: true, label: 'Trace to SVG', lower: 'trace to SVG', verb: 'Trace', sub: 'Logos and signatures', suffix: 'traced', icon: 'M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.586 7.586M11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
  { id: 'blur', label: 'Blur or pixelate', lower: 'blur or pixelate', verb: 'Blur', sub: 'Faces, plates, details', suffix: 'blurred', icon: 'M3 3h7v7H3zM14 14h7v7h-7zM14 3h3v3h-3zM18 7h3v3h-3zM3 14h3v3H3zM7 18h3v3H7z' },
  { id: 'adjust', label: 'Adjust photo', verb: 'Adjust', sub: 'Light and colour', suffix: 'adjusted', icon: 'M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4' },
  // Works on every added file and never uploads anything (mock 6d).
  { id: 'rename', any: true, label: 'Rename files', verb: 'Rename', sub: 'Many at once', suffix: 'renamed', icon: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' },
  // PDF tools (server only). `want` finishes "Add the PDFs you want to …".
  { id: 'pages', pdf: true, label: 'PDF pages', verb: 'Save', sub: 'Reorder, rotate, delete', want: 'rearrange', suffix: 'organized', icon: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  { id: 'split', pdf: true, label: 'Split PDF', verb: 'Split', sub: 'Pull out pages', want: 'split', suffix: 'split', icon: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12' },
  { id: 'protect', pdf: true, label: 'Protect PDF', verb: 'Protect', sub: 'Watermark, numbers, password', want: 'protect', suffix: 'protected', icon: 'M5 11h14v10H5zM7 11V7a5 5 0 0 1 10 0v4' },
  { id: 'redact', pdf: true, label: 'Redact PDF', verb: 'Redact', sub: 'Remove names and numbers', want: 'redact', suffix: 'redacted', icon: 'M3 5h18v4H3zM3 13h10v4H3zM17 13h4v4h-4z' },
  { id: 'pdfcompress', pdf: true, label: 'Compress PDF', verb: 'Compress', sub: 'Smaller for email', want: 'compress', suffix: 'compressed', icon: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7' },
  // Text recognition (FM-059, FM-112): PDFs and pictures alike, on the server, when it has the OCR engine.
  { id: 'ocr', both: true, server: true, engine: 'ocr', label: 'Searchable PDF', lower: 'make searchable', verb: 'Make searchable', sub: 'Text recognition for scans', suffix: 'searchable', icon: 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8h10M7 12h10M7 16h6' },
  { id: 'text', both: true, server: true, engine: 'ocr', label: 'Copy text', lower: 'copy the text from', verb: 'Copy text from', sub: 'From a picture or scan', suffix: 'text', icon: 'M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M8 9h8M8 13h8M8 17h5' },
  { id: 'sign', pdf: true, label: 'Sign a PDF', verb: 'Sign', sub: 'Draw, type or upload', want: 'sign', suffix: 'signed', icon: 'M3 17c3-3 4-9 6-9s1 7 3 7 2-4 4-4 1 3 3 3M3 21h18' },
];

// Sign a PDF (FM-117, mock "FileMill Sign a PDF"). Signatures and initials become PNGs here, in the handwriting fonts
// shipped in web/fonts, so the server only places pictures; dates and notes go in as real text.
export const SIGN_INK = '#1B1F5E';
export const SIGN_FONTS = [
  { ff: "'Caveat', cursive", weight: 500, panel: 40 },
  { ff: "'Dancing Script', cursive", weight: 600, panel: 34 },
  { ff: "'Homemade Apple', cursive", weight: 400, panel: 24 },
];
// Size (width and height, % of the page) and where each kind goes when added.
export const SIGN_SIZES = { signature: [34, 7.5], initials: [12, 5.5], date: [22, 4.5], text: [28, 4.5] };
export const SIGN_LABEL = { signature: 'Signature', initials: 'Initials', date: 'Date', text: 'Text' };
export const initialsOf = name => name.trim().split(/\s+/).map(w => w[0] || '').join('').toUpperCase().slice(0, 3);
export const today = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// The drawn or found ink, cropped to its edges with a little room; null if there's none.
export function trimCanvas(c, pad = 10) {
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const o = canvasOf(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}
// A typed name (or initials) as a picture in one of the handwriting fonts.
export async function textSignature(text, font) {
  const f = SIGN_FONTS[font] || SIGN_FONTS[0], size = 120, spec = `${f.weight} ${size}px ${f.ff}`;
  try { await document.fonts.load(spec, text); } catch (e) { /* falls back to the browser's cursive */ }
  const m = canvasOf(1, 1).getContext('2d'); m.font = spec;
  const c = canvasOf(Math.min(m.measureText(text).width + size, 2200), size * 2), x = c.getContext('2d');
  x.font = spec; x.fillStyle = SIGN_INK; x.textBaseline = 'middle'; x.fillText(text, size / 2, size);
  return trimCanvas(c, 6);
}
// A photo of a signature on paper: light paper becomes see-through, the ink stays (the mock's threshold).
export function cleanSignature(img) {
  const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = canvasOf(img.width * k, img.height * k), x = c.getContext('2d');
  x.drawImage(img, 0, 0, c.width, c.height);
  const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
    d[i + 3] = Math.min(d[i + 3], l >= 170 ? 0 : l > 115 ? Math.round((170 - l) / 55 * 255) : 255);
  }
  x.putImageData(id, 0, 0);
  return trimCanvas(c);
}
// What the server needs: each picture once, and every placed item as fractions of the page.
export function signParams(items, sigUrl) {
  const images = [], at = url => { let i = images.indexOf(url); if (i < 0) { images.push(url); i = images.length - 1; } return i; };
  return { images, items: items.map(it => {
    const box = { page: it.page, x0: +(it.x / 100).toFixed(5), y0: +(it.y / 100).toFixed(5), x1: +((it.x + it.w) / 100).toFixed(5), y1: +((it.y + it.h) / 100).toFixed(5) };
    return it.type === 'signature' ? { ...box, image: at(sigUrl) } : it.type === 'initials' ? { ...box, image: at(it.url) } : { ...box, text: it.text };
  }) };
}
export const isPdf = f => f.cat === 'pdf';
// Which added files a tool works on: PDF tools take PDFs, picture tools everything else, "any" tools all of them.
export const fitsTool = (t, f) => !!t.any || !!t.both || !!t.pdf === isPdf(f);
// Shrink to a target size (FM-116). Targets are decimal (2 MB = 2,000,000 bytes), like app/imaging.py size_label.
export const SIZE_PRESETS = [500, 1000, 2000, 5000, 10000];
export const sizeLabel = n => n < 1000 ? `${n} KB` : `${n / 1000} MB`;
export const cantShrink = (target, best, pdf = false) => `This can't get under ${target}. The smallest FileMill could make was ${best}. ${pdf ? "Most of it is probably text and fonts, which don't shrink. Try splitting it into parts." : 'Any smaller and the picture would be too small to use.'}`;
const SHRINK_Q = [40, 92], SHRINK_MIN_SIDE = 320;
// Mirrors shrink() in app/tools.py: the highest quality that fits, and only then smaller dimensions.
async function shrinkTo(bmp, W, H, type, target) {
  const lossy = type === 'jpg' || type === 'webp', longest = Math.max(W, H);
  let scale = 1, smallest = Infinity;
  for (;;) {
    const c = canvasOf(W * scale, H * scale), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
    let [lo, hi] = SHRINK_Q, b = await encode(c, type, lo / 100);
    if (b.size <= target) {
      if (!lossy) return { blob: b, q: null, w: c.width, h: c.height };
      let best = { blob: b, q: lo };
      lo += 1;
      while (lo <= hi) { const mid = (lo + hi) >> 1, t = await encode(c, type, mid / 100); if (t.size <= target) { best = { blob: t, q: mid }; lo = mid + 1; } else hi = mid - 1; }
      return { ...best, w: c.width, h: c.height };
    }
    smallest = Math.min(smallest, b.size);
    if (longest * scale <= SHRINK_MIN_SIDE) return { smallest };
    scale = Math.max(scale * Math.min(0.9, Math.max(0.5, Math.sqrt(target / b.size) * 0.95)), SHRINK_MIN_SIDE / longest);
  }
}
// Before/after preview for Compress and Resize (FM-111): the middle of the picture at full size, as it is and as the
// tool would save it (made in this browser), plus both file sizes. Null when this browser can't read the file.
const PREVIEW_W = 560, PREVIEW_H = 320;
export async function previewTool(file, tool, params) {
  let before, after;
  try { before = await createImageBitmap(file); } catch (e) { return null; }
  try {
    const r = await runTool(file, tool, params, 'browser', '');
    after = await createImageBitmap(r.blob);
    const W = before.width, H = before.height, w = Math.min(W, PREVIEW_W), h = Math.min(H, PREVIEW_H), x = (W - w) / 2, y = (H - h) / 2;
    const kx = after.width / W, ky = after.height / H, shot = (img, sx, sy, sw, sh) => {
      const c = canvasOf(w, h), cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h); return c.toDataURL('image/png'); };
    return { before: shot(before, x, y, w, h), after: shot(after, x * kx, y * ky, w * kx, h * ky), w, h, inBytes: file.size, outBytes: r.blob.size, note: r.note, same: r.blob === file };
  } catch (e) { return { err: e.message }; }
  finally { before.close(); if (after) after.close(); }
}
export const RATIOS = { orig: null, free: null, sq: 1, '32': 3 / 2, '43': 4 / 3, '169': 16 / 9 };
// Common exact sizes (mock "FileMill Edit v2"): [label, width, height].
export const CROP_SIZES = [['Email signature', 600, 200], ['LinkedIn banner', 1584, 396], ['Slide 16:9', 1920, 1080], ['Profile photo', 400, 400], ['Open Graph', 1200, 630]];
export const DEFAULTS = { crop: { ratio: 'orig', scale: .9, fw: .9, fh: .9, cx: .5, cy: .5, rot: 0, flipH: false, flipV: false, gray: false }, resize: { max: 1920 }, compress: { quality: 75 }, split: { mode: 'each', ranges: '' }, pdfcompress: { level: 'balanced' }, shrink: { kb: 2000 },
  adjust: { b: 0, c: 0, s: 0, w: 0 },
  rename: { pat: '{name}_{n}', lower: false, dash: false },
  protect: { wm: true, text: 'DRAFT', num: true, pos: 'center', pw: false, pass: '' },
  redact: { phone: true, email: true, account: false, name: false, address: false, date: false },
  trace: { colors: 'color', detail: 'balanced' },
  cutout: { mode: 'free', keep: 'in', feather: 2, background: 'transparent', tolerance: 32 }, blur: { style: 'blur' } };
export const BLUR_STYLES = [['blur', 'Blur'], ['pixelate', 'Pixelate'], ['box', 'Black box']];
// Blur or pixelate part of a picture (FM-106); mirrors blur_areas() in app/tools.py. Strong on purpose.
function blurAreas(full, W, H, p) {
  const x = full.getContext('2d');
  for (const b of p.boxes) {
    const x0 = Math.round(Math.min(b.x0, b.x1) * W), y0 = Math.round(Math.min(b.y0, b.y1) * H), w = Math.round(Math.max(b.x0, b.x1) * W) - x0, h = Math.round(Math.max(b.y0, b.y1) * H) - y0;
    if (w < 1 || h < 1) continue;
    const side = Math.max(1, Math.min(w, h));
    if (p.style === 'box') { x.fillStyle = '#000'; x.fillRect(x0, y0, w, h); continue; }
    if (p.style === 'blur' && 'filter' in x) {
      // Blur a margin around the box too, so its edges don't fade to see-through, then copy back only the box.
      const r = Math.max(8, Math.floor(side / 6)), m = r * 2, t = canvasOf(w + m * 2, h + m * 2), tx = t.getContext('2d');
      tx.filter = `blur(${r}px)`; tx.drawImage(full, x0 - m, y0 - m, w + m * 2, h + m * 2, 0, 0, t.width, t.height);
      x.clearRect(x0, y0, w, h); x.drawImage(t, m, m, w, h, x0, y0, w, h);
      continue;
    }
    const block = Math.max(6, Math.floor(side / 8), Math.floor(Math.max(W, H) / 120)), s = canvasOf(Math.max(1, Math.floor(w / block)), Math.max(1, Math.floor(h / block)));
    s.getContext('2d').drawImage(full, x0, y0, w, h, 0, 0, s.width, s.height);
    x.imageSmoothingEnabled = false; x.clearRect(x0, y0, w, h); x.drawImage(s, 0, 0, s.width, s.height, x0, y0, w, h); x.imageSmoothingEnabled = true;
  }
}
// What "Find and mark" can look for (mock 3d). Typed names or words come back as kind 'term'.
export const REDACT_KINDS = [['phone', 'Phone numbers'], ['email', 'Email addresses'], ['account', 'Account and ID numbers'], ['name', 'Names'], ['address', 'Postal addresses'], ['date', 'Dates']];
// Kinds that are only suggestions (FM-143 G): found marks start skipped, to confirm one by one or all at once.
export const REDACT_SUGGEST = ['name', 'address', 'date'];
export const markKey = m => `${m.page}:${m.kind}:${m.rect.join(',')}`;

export function cropRect(W, H, p) {
  const rot = ((p.rot % 360) + 360) % 360, side = rot % 180 !== 0, Wr = side ? H : W, Hr = side ? W : H;
  const a = p.ratio === 'size' && p.ow && p.oh ? p.ow / p.oh : RATIOS[p.ratio] || Wr / Hr;
  let w = p.scale * Wr, h = w / a; if (h > p.scale * Hr) { h = p.scale * Hr; w = h * a; }
  if (p.ratio === 'free') { w = p.fw * Wr; h = p.fh * Hr; }
  const x = Math.min(Math.max(p.cx * Wr - w / 2, 0), Wr - w), y = Math.min(Math.max(p.cy * Hr - h / 2, 0), Hr - h);
  return { Wr, Hr, x, y, w, h, rot, side };
}
// Mock 4a presets: [brightness, contrast, saturation, warmth].
export const ADJUST_PRESETS = { none: [0, 0, 0, 0], bright: [18, 6, 4, 0], vivid: [4, 14, 30, 6], warm: [6, 4, 8, 28], bw: [0, 12, -50, 0] };
// One 3x4 colour matrix on 0–1 RGB, rows [r, g, b, offset]: brightness, contrast, saturation (CSS saturate()), then warmth.
// adjust_matrix() in app/tools.py must stay identical (see tests/test_tools.py).
export function adjustMatrix(p) {
  const mul = (a, b) => a.map((row, i) => row.map((_, j) => a[i].reduce((t, _, k) => t + a[i][k] * b[k][j], 0)));
  const diag = (r, g, b, off = 0) => [[r, 0, 0, off], [0, g, 0, off], [0, 0, b, off], [0, 0, 0, 1]];
  const kb = 1 + p.b / 100, kc = 1 + p.c / 100, ks = Math.max(0, 1 + p.s / 50), kw = p.w / 200, lr = .2126, lg = .7152, lb = .0722;
  const sat = [[lr + (1 - lr) * ks, lg - lg * ks, lb - lb * ks, 0], [lr - lr * ks, lg + (1 - lg) * ks, lb - lb * ks, 0], [lr - lr * ks, lg - lg * ks, lb + (1 - lb) * ks, 0], [0, 0, 0, 1]];
  let m = diag(kb, kb, kb);
  m = mul(diag(kc, kc, kc, .5 * (1 - kc)), m); m = mul(sat, m); m = mul(diag(1 + kw, 1, 1 - kw), m);
  return m.slice(0, 3).flat();
}
// The same matrix as SVG feColorMatrix values (4x5, alpha row unchanged), for the live preview.
export const adjustSvgValues = p => { const m = adjustMatrix(p); return [0, 1, 2].map(i => `${m[i * 4]} ${m[i * 4 + 1]} ${m[i * 4 + 2]} 0 ${m[i * 4 + 3]}`).join(' ') + ' 0 0 0 1 0'; };
function applyAdjust(ctx, w, h, p) {
  const m = adjustMatrix(p), img = ctx.getImageData(0, 0, w, h), d = img.data, c = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    d[i] = c(m[0] * r + m[1] * g + m[2] * b + m[3] * 255); d[i + 1] = c(m[4] * r + m[5] * g + m[6] * b + m[7] * 255); d[i + 2] = c(m[8] * r + m[9] * g + m[10] * b + m[11] * 255);
  }
  ctx.putImageData(img, 0, 0);
}
// Lasso cut-out (FM-051, mock 5a). Points are fractions 0–1 of the upright picture.
// What's kept: the outline's bounding box plus room for the soft edge. cutout_box() in app/tools.py is the same (parity test).
export function cutoutBox(W, H, p) {
  if (p.keep === 'out' || (p.wand && p.wand.length) || (p.extra && p.extra.length)) return [0, 0, W, H];
  const xs = p.points.map(q => q[0] * W), ys = p.points.map(q => q[1] * H), pad = 2 * (p.feather || 0);
  return [Math.max(0, Math.floor(Math.min(...xs)) - pad), Math.max(0, Math.floor(Math.min(...ys)) - pad),
    Math.min(W, Math.ceil(Math.max(...xs)) + pad), Math.min(H, Math.ceil(Math.max(...ys)) + pad)];
}
// Magic wand (FM-080), the same steps as wand_mask() in app/tools.py. `img` is { data, width, height } (ImageData).
// wandMask: for each click, the 4-connected area whose every channel (RGBA) is within the tolerance of the clicked colour.
export const wandLimit = tol => Math.floor(tol * 2.55 + .5);
const near = (d, j, c, lim) => Math.abs(d[j] - c[0]) <= lim && Math.abs(d[j + 1] - c[1]) <= lim && Math.abs(d[j + 2] - c[2]) <= lim && Math.abs(d[j + 3] - c[3]) <= lim;
const seedColour = (img, [x, y]) => { const i = (Math.min(Math.floor(y * img.height), img.height - 1) * img.width + Math.min(Math.floor(x * img.width), img.width - 1)) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]; };
export function wandMask(img, seeds, tol, everywhere = false) {
  const { data, width: w, height: h } = img, lim = wandLimit(tol), out = new Uint8Array(w * h);
  if (everywhere) {   // "Remove a plain background": that colour anywhere, connected or not (tools.py wand_mask)
    const cs = seeds.map(sd => seedColour(img, sd));
    for (let i = 0; i < w * h; i++) if (cs.some(c => near(data, i * 4, c, lim))) out[i] = 255;
    return out;
  }
  for (const seed of seeds) {
    const c = seedColour(img, seed), start = Math.min(Math.floor(seed[1] * h), h - 1) * w + Math.min(Math.floor(seed[0] * w), w - 1);
    const seen = new Uint8Array(w * h), stack = [start]; seen[start] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w; out[i] = 255;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j]) { seen[j] = 1; if (near(data, j * 4, c, lim)) stack.push(j); }
    }
  }
  return out;
}
// Full resolution: the connected area found on `small`, grown by one pixel and scaled up, keeping only full-size pixels
// near one of the clicked colours. The edges are as sharp as the picture.
export function wandFull(full, small, seeds, tol) {
  const region = wandMask(small, seeds, tol), w = small.width, h = small.height, W = full.width, H = full.height, lim = wandLimit(tol);
  const grown = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0; for (let dy = -1; dy <= 1 && !v; dy++) for (let dx = -1; dx <= 1 && !v; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) v = region[yy * w + xx]; }
    grown[y * w + x] = v;
  }
  const colours = seeds.map(sd => seedColour(small, sd)), out = new Uint8Array(W * H);
  for (let Y = 0; Y < H; Y++) { const sy = Math.min(Math.floor((Y + .5) * h / H), h - 1);
    for (let X = 0; X < W; X++) { const i = Y * W + X; if (grown[sy * w + Math.min(Math.floor((X + .5) * w / W), w - 1)] && colours.some(c => near(full.data, i * 4, c, lim))) out[i] = 255; } }
  return out;
}
export const WAND_PX = 1000;
// Freehand drawing jitters: average each point with its neighbours (the outline is closed, so it wraps), then keep
// at most 800 points. The smoothed outline is what's previewed and what's sent, so they always match.
export function smoothOutline(pts) {
  const n = pts.length, k = n > 12 ? 2 : 0, out = [];
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0; for (let j = -k; j <= k; j++) { const q = pts[(i + j + n) % n]; x += q[0]; y += q[1]; }
    out.push([+(x / (2 * k + 1)).toFixed(5), +(y / (2 * k + 1)).toFixed(5)]);
  }
  const step = Math.ceil(out.length / 800);
  return step > 1 ? out.filter((_, i) => i % step === 0) : out;
}
export function resizeDims(W, H, max) { const s = Math.min(1, max / Math.max(W, H)); return { w: Math.round(W * s), h: Math.round(H * s), s }; }

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp' };
const srcExt = f => (f.name.split('.').pop() || '').toLowerCase();
const outType = f => { const e = srcExt(f); return e === 'jpeg' || e === 'jpg' ? 'jpg' : ['png', 'webp', 'bmp'].includes(e) ? e : 'png'; };
export function outName(file, tool, type) {
  const t = TOOLS.find(x => x.id === tool), e = srcExt(file), base = file.name.replace(/\.[^.]+$/, '');
  return `${base}_${t.suffix}.${type === outType(file) && e !== 'jpeg' && MIME[e] ? e : type}`;
}
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));
function bmp24(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h;
  const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x42; u8[1] = 0x4D; dv.setUint32(2, size, true); dv.setUint32(10, 54, true); dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true); dv.setInt32(22, h, true); dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++) { const o = 54 + (h - 1 - y) * row; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, p = o + x * 3; u8[p] = d[i + 2]; u8[p + 1] = d[i + 1]; u8[p + 2] = d[i]; } }
  return new Blob([buf], { type: 'image/bmp' });
}
async function encode(c, type, q) {
  if (type === 'jpg' || type === 'bmp') { const f = document.createElement('canvas'); f.width = c.width; f.height = c.height; const x = f.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0); c = f; }
  if (type === 'bmp') return bmp24(c);
  const b = await toBlob(c, MIME[type], type === 'png' ? undefined : q);
  if (!b) throw new Error(`This browser can't write ${type.toUpperCase()}.`);
  return b;
}
// Rec. 709 luma, the weights CSS grayscale() and tools.py use. Done by hand because not every browser has ctx.filter.
function grayscale(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const g = Math.round(.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]); d[i] = d[i + 1] = d[i + 2] = g; }
  ctx.putImageData(img, 0, 0);
}
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// Bulk renamer (FM-061). Tokens: {name} original name, {n} 01, 02… (wider for 100+ files), {date} the file's own date.
// The extension is always kept. Returns [{ name, problem }] in file order; problem is '' when the name is fine.
const BAD_CHARS = /[\\/:*?"<>|]/;
export const RENAME_TOKENS = [['{name}', 'original name'], ['{n}', '01, 02…'], ['{date}', "file's date"]];
export function renameAll(files, o) {
  const width = Math.max(2, String(files.length).length), pad = n => String(n).padStart(width, '0');
  const day = t => { const d = new Date(t || Date.now()), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const names = files.map((f, i) => {
    const dot = f.name.lastIndexOf('.'), base = dot > 0 ? f.name.slice(0, dot) : f.name, ext = dot > 0 ? f.name.slice(dot) : '';
    let out = o.pat.split('{name}').join(base).split('{n}').join(pad(i + 1)).split('{date}').join(day(f.lastModified));
    if (o.dash) out = out.trim().replace(/\s+/g, '-');
    if (o.lower) out = out.toLowerCase();
    return out + (o.lower ? ext.toLowerCase() : ext);
  });
  // Windows treats names that differ only in case as the same file.
  const seen = {}; for (const n of names) seen[n.toLowerCase()] = (seen[n.toLowerCase()] || 0) + 1;
  return names.map(name => {
    const stem = name.replace(/\.[^.]*$/, '');
    const problem = !o.pat.trim() ? 'empty' : BAD_CHARS.test(stem) ? 'chars' : /[ .]$/.test(stem) || !stem ? 'ends' : name.length > 200 ? 'long' : seen[name.toLowerCase()] > 1 ? 'same' : '';
    return { name, problem };
  });
}
export const RENAME_PROBLEMS = {
  empty: 'Enter a pattern.',
  chars: 'Names can\'t contain \\ / : * ? " < > |',
  ends: "Names can't end with a space or a dot.",
  long: 'Some names are over 200 characters.',
  same: 'Some files would get the same name. Add {n} or {name}.',
};

export async function runTool(file, tool, params, mode, base) {
  if (tool === 'rename') return { blob: file, name: params.name, note: '' }; // a renamed copy; nothing leaves the browser
  if (TOOLS.find(t => t.id === tool).pdf && mode !== 'server') throw new Error("PDF tools need the FileMill server, which isn't connected here.");
  const tl = TOOLS.find(t => t.id === tool);
  if (tl.server && mode !== 'server') throw new Error(`${tl.label} needs the FileMill server, which isn't connected here.`);
  if (mode === 'server') {
    const fd = new FormData(); fd.append('file', file, file.name); fd.append('params', JSON.stringify(params || {}));
    const { blob, name, note, meta } = await serverPost(`${base}/api/tools/${tool}`, fd), ext = blob.type === 'image/svg+xml' ? 'svg' : Object.keys(MIME).find(k => MIME[k] === blob.type) || srcExt(file);
    return { blob, name: name || outName(file, tool, ext), note, meta };
  }
  const bmp = await createImageBitmap(file), W = bmp.width, H = bmp.height, type = outType(file);
  try { return await browserTool(file, tool, params, bmp, W, H, type); } finally { bmp.close(); }
}
async function browserTool(file, tool, params, bmp, W, H, type) {
  const asPng = type === 'png' && srcExt(file) !== 'png' ? `Saved as PNG; this browser can't write ${srcExt(file).toUpperCase()}.` : '';
  const done = (blob, note = '') => ({ blob, name: outName(file, tool, type), note: [note, asPng].filter(Boolean).join(' ') });
  const keep = note => ({ blob: file, name: outName(file, tool, srcExt(file) === 'jpeg' ? 'jpg' : srcExt(file)), note });
  if (tool === 'crop') {
    const p = { ...DEFAULTS.crop, ...params }, r = cropRect(W, H, p), full = canvasOf(r.Wr, r.Hr), x = full.getContext('2d');
    // Flips are in screen space (after rotation), matching tools.py.
    x.translate(r.Wr / 2, r.Hr / 2); x.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1); x.rotate(r.rot * Math.PI / 180); x.drawImage(bmp, -W / 2, -H / 2);
    const exact = p.ratio === 'size' && p.ow && p.oh, out = exact ? canvasOf(p.ow, p.oh) : canvasOf(r.w, r.h), ox = out.getContext('2d');
    ox.imageSmoothingQuality = 'high'; ox.drawImage(full, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h), 0, 0, out.width, out.height);
    if (p.gray) grayscale(ox, out.width, out.height);
    return done(await encode(out, type, .92));
  }
  if (tool === 'resize') {
    const d = resizeDims(W, H, (params && params.max) || DEFAULTS.resize.max);
    if (d.s >= 1) return keep(`Already ${Math.max(W, H)} px or smaller. You get the original.`);
    const out = canvasOf(d.w, d.h), x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, d.w, d.h);
    return done(await encode(out, type, .9));
  }
  if (tool === 'compress' && params && params.target_kb) {
    const target = params.target_kb * 1000, label = sizeLabel(params.target_kb);
    if (file.size <= target) return keep(`Already under ${label}. You get the original.`);
    const r = await shrinkTo(bmp, W, H, type, target);
    if (!r.blob) throw new Error(cantShrink(label, kb(r.smallest)));
    const how = [r.q != null && `quality ${r.q}`, (r.w !== W || r.h !== H) && `made smaller, ${r.w} x ${r.h} px`].filter(Boolean);
    return done(r.blob, `Now ${kb(r.blob.size)}${how.length ? `: ${how.join(' and ')}.` : '.'}`);
  }
  const full = canvasOf(W, H); full.getContext('2d').drawImage(bmp, 0, 0);
  if (tool === 'compress') {
    const q = ((params && params.quality) || DEFAULTS.compress.quality) / 100, b = await encode(full, type, q);
    return b.size >= file.size ? keep('Already as small as it gets. You get the original.') : done(b);
  }
  if (tool === 'blur') {
    const p = { ...DEFAULTS.blur, boxes: [], ...params }, n = p.boxes.length;
    blurAreas(full, W, H, p);
    return done(await encode(full, type, .92), `${n} area${n === 1 ? '' : 's'} ${p.style === 'box' ? 'covered' : p.style === 'blur' ? 'blurred' : 'pixelated'} for good. Camera and location details removed too.`);
  }
  if (tool === 'adjust') {
    const p = { ...DEFAULTS.adjust, ...params };
    if (!p.b && !p.c && !p.s && !p.w) return keep('No changes made. You get the original.');
    applyAdjust(full.getContext('2d'), W, H, p);
    return done(await encode(full, type, .92));
  }
  if (tool === 'cutout') {
    const p = { ...DEFAULTS.cutout, points: [], wand: [], extra: [], ...params }, empty = 'Nothing is left inside the selection. Draw it again around the part to keep.';
    let b = cutoutBox(W, H, p);
    const m = canvasOf(W, H), mx = m.getContext('2d');
    const area = Math.abs(p.points.reduce((a, [x, y], i) => { const [u, v] = p.points[(i + 1) % p.points.length]; return a + (x * v - u * y) * W * H; }, 0)) / 2;
    if (p.points.length && area < 4 && !p.wand.length) throw new Error(empty);
    mx.fillStyle = '#000';
    if (p.points.length) { mx.beginPath(); p.points.forEach(([x, y], i) => i ? mx.lineTo(x * W, y * H) : mx.moveTo(x * W, y * H)); mx.closePath(); mx.fill(); }
    if (p.wand.length) {
      const fd = full.getContext('2d').getImageData(0, 0, W, H), s = Math.min(1, WAND_PX / Math.max(W, H)), sm = canvasOf(W * s, H * s);
      sm.getContext('2d').drawImage(full, 0, 0, sm.width, sm.height);
      const sel = wandFull(fd, sm.getContext('2d').getImageData(0, 0, sm.width, sm.height), p.wand, p.tolerance), md = mx.getImageData(0, 0, W, H);
      for (let i = 0; i < sel.length; i++) if (sel[i]) md.data[i * 4 + 3] = 255;
      mx.putImageData(md, 0, 0);
    }
    // More outlines (FM-084), in order: added, taken out, or kept only where they overlap. Same as cutout_mask().
    for (const s of p.extra) {
      mx.globalCompositeOperation = s.op === 'add' ? 'source-over' : s.op === 'subtract' ? 'destination-out' : 'destination-in';
      mx.beginPath(); s.points.forEach(([x, y], i) => i ? mx.lineTo(x * W, y * H) : mx.moveTo(x * W, y * H)); mx.closePath(); mx.fill();
    }
    mx.globalCompositeOperation = 'source-over';
    // A soft edge needs ctx.filter; browsers without it get a hard edge (the server always does it).
    let mask = m;
    if (p.feather && 'filter' in mx) { mask = canvasOf(W, H); const bx = mask.getContext('2d'); bx.filter = `blur(${p.feather}px)`; bx.drawImage(m, 0, 0); }
    const fx = full.getContext('2d'); fx.globalCompositeOperation = p.keep === 'out' ? 'destination-out' : 'destination-in'; fx.drawImage(mask, 0, 0);
    if ((p.wand.length || p.extra.length) && p.keep === 'in') {
      const a = fx.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) throw new Error(empty);
      b = [x0, y0, x1 + 1, y1 + 1];
    }
    const out = canvasOf(b[2] - b[0], b[3] - b[1]), ox = out.getContext('2d');
    if (p.background === 'white') { ox.fillStyle = '#fff'; ox.fillRect(0, 0, out.width, out.height); }
    ox.drawImage(full, b[0], b[1], out.width, out.height, 0, 0, out.width, out.height);
    const as = p.background === 'white' ? 'jpg' : 'png';
    return { blob: await encode(out, as, .92), name: outName(file, tool, as), note: '' };
  }
  if (tool === 'clean') return done(await encode(full, type, .95), 'Location, camera and date data removed.');
  if (tool === 'trim') {
    const d = full.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error('The picture is fully transparent.');
    if (x0 === 0 && y0 === 0 && x1 === W - 1 && y1 === H - 1) return keep('No transparent edges found. You get the original.');
    const out = canvasOf(x1 - x0 + 1, y1 - y0 + 1); out.getContext('2d').drawImage(full, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return done(await encode(out, type === 'jpg' || type === 'bmp' ? 'png' : type, .92), type === 'jpg' || type === 'bmp' ? 'Saved as PNG to keep transparency.' : '');
  }
  throw new Error('Unknown tool.');
}
