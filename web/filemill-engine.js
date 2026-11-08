export const FMTS = [
  { id: 'webp', label: 'WEBP', ext: 'webp', mime: 'image/webp', hint: 'Smallest for web' },
  { id: 'jpg', label: 'JPG', ext: 'jpg', mime: 'image/jpeg', hint: 'Photos, opens anywhere' },
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', hint: 'Logos, screenshots' },
  { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', hint: 'Send as a document' },
  { id: 'tiff', label: 'TIFF', ext: 'tiff', mime: 'image/tiff', hint: 'Print and archive' },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', hint: 'Simple graphics' },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', hint: 'Legacy software' },
  { id: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon', hint: 'Icons for Windows and websites' },
];
export const BROWSER_OK = ['webp', 'jpg', 'png', 'bmp'];
export const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'ico', 'heic', 'heif'];
export const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));

function encodeBMP(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h;
  const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x42; u8[1] = 0x4D; dv.setUint32(2, size, true); dv.setUint32(10, 54, true); dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true); dv.setInt32(22, h, true); dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++) { const o = 54 + (h - 1 - y) * row; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, p = o + x * 3; u8[p] = d[i + 2]; u8[p + 1] = d[i + 1]; u8[p + 2] = d[i]; } }
  return new Blob([buf], { type: 'image/bmp' });
}

export const CATALOG = [
  { id: 'images', name: 'Images & scans', built: true, live: true, ins: ['HEIC', 'PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'TIFF', 'ICO'], outs: ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'TIFF', 'PDF'], engine: 'Pillow + pillow-heif', exts: IMG_EXT },
  { id: 'pdf', name: 'PDF', built: true, live: false, ins: ['PDF'], outs: ['PNG', 'JPG', 'TIFF'], engine: 'PyMuPDF', exts: ['pdf'] },
  { id: 'office', name: 'Word, Excel, PowerPoint', live: false, ins: ['DOCX', 'DOC', 'XLSX', 'XLS', 'CSV', 'PPTX', 'PPT', 'ODT', 'RTF'], outs: ['PDF'], engine: 'LibreOffice (headless)', exts: ['docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf'] },
  { id: 'video', name: 'Video', live: false, ins: ['MP4', 'MOV', 'AVI', 'MKV', 'WEBM'], outs: ['MP4', 'WEBM', 'GIF', 'MP3'], engine: 'FFmpeg', exts: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', 'wmv'] },
  { id: 'audio', name: 'Audio', live: false, ins: ['MP3', 'WAV', 'M4A', 'FLAC', 'AAC'], outs: ['MP3', 'M4A', 'WAV'], engine: 'FFmpeg', exts: ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg', 'wma'] },
];

export function kindOfFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const cat = (file.type.startsWith('image/') && CATALOG[0]) || CATALOG.find(c => c.exts.includes(ext));
  if (cat && cat.live) return { ext, ok: true, cat: cat.id };
  if (cat) return { ext, ok: false, cat: cat.id, reason: `${cat.name} files aren't supported on this server yet. Images work today.` };
  return { ext, ok: false, reason: `FileMill doesn't recognise .${ext || 'this'} files.` };
}

export async function analyze(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = 48; c.height = 48; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, 48, 48);
  const w = bmp.width, h = bmp.height; bmp.close();
  const d = x.getImageData(0, 0, 48, 48).data; let alpha = false; const set = new Set();
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 250) alpha = true; set.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3)); }
  return { w, h, alpha, kind: alpha ? 'graphic' : set.size > 700 ? 'photo' : 'graphic' };
}

export function recommend(files) {
  if (!files.length || !files.every(f => f.kind)) return null;
  if (files.some(f => f.alpha)) return { fmt: 'png', why: 'At least one file has a transparent background. PNG keeps it and stays sharp.' };
  if (files.every(f => f.kind === 'photo')) return { fmt: 'webp', why: 'These look like photos. WEBP usually makes them smaller than JPG at similar quality.' };
  return { fmt: 'png', why: 'Text and flat colors stay crisp in PNG. JPG can blur the edges.' };
}

export function warning(files, fmt, mode) {
  if (!fmt || !files.length) return '';
  let w = '';
  const alpha = files.some(f => f.alpha), photos = files.some(f => f.kind === 'photo');
  if (alpha && ['jpg', 'bmp', 'pdf'].includes(fmt.id)) w = `${fmt.label} can't store transparency. Transparent areas will turn white.`;
  else if (photos && fmt.id === 'png') w = 'PNG keeps every pixel, so photos usually get bigger, not smaller.';
  else if (photos && fmt.id === 'gif') w = 'GIF is limited to 256 colors. Photos will look banded.';
  if (mode === 'browser' && !BROWSER_OK.includes(fmt.id)) w = (w ? w + ' ' : '') + `${fmt.label} needs the FileMill server, which isn't connected here.`;
  return w;
}

// Server or browser mode. Only a real FileMill health answer counts: a sign-in proxy's HTML page or any other 200
// isn't a server. `reason` says why it's browser mode: 'none' (nothing answered), 'invalid' (something else answered)
// or 'timeout'. Returns { mode, reason, engines, deployed, editor, auth, brand, limits }.
const HEALTH_TIMEOUT_MS = 5000;
const NO_SERVER = { mode: 'browser', engines: {}, deployed: false, editor: null, auth: 'off', brand: null, limits: null };
export function parseHealth(h) {
  const ok = h && h.ok === true && h.engines && typeof h.engines === 'object' && h.limits && typeof h.limits.ttl_min === 'number';
  if (!ok) return null;
  return { mode: 'server', reason: '', engines: h.engines, deployed: !!h.deployed, editor: h.editor || null, auth: h.auth || 'off', brand: h.brand || null,
    limits: { ttl_min: h.limits.ttl_min, max_mb: h.limits.max_mb, max_pixels: h.limits.max_pixels, session_hours: h.limits.session_hours || null },
    disabled: { tools: (h.disabled && h.disabled.tools) || [], formats: (h.disabled && h.disabled.formats) || [] },
    retention: { none: !!(h.retention && h.retention.none), recent: !h.retention || h.retention.recent_in_browser !== false }, assistants: !!h.assistants, ocrLangs: h.ocr_langs || [], notice: typeof h.notice === 'string' ? h.notice.slice(0, 200) : null, scan: h.scan && typeof h.scan === 'object' ? { enabled: !!h.scan.enabled, ok: h.scan.ok === true } : null,
    passwordRules: h.password_rules && typeof h.password_rules === 'object' ? h.password_rules : null,
    offices: Array.isArray(h.offices) ? h.offices : [], holidays: Array.isArray(h.holidays) ? h.holidays : [], currency: typeof h.currency === 'string' && h.currency ? h.currency : '$',
    polls: h.polls && typeof h.polls === 'object' ? { keepMax: h.polls.keep_max || 365, guests: !!h.polls.guests } : { keepMax: 365, guests: false },
    secretDaysMax: typeof h.secret_days_max === 'number' ? h.secret_days_max : 90,
    update: h.update && typeof h.update === 'object' && h.update.from && h.update.until ? { from: h.update.from, until: h.update.until, by: h.update.by || '' } : null };
}
export async function detectServer(base) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), HEALTH_TIMEOUT_MS);
  try {
    const r = await fetch(base + '/api/health', { headers: { Accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) return { ...NO_SERVER, reason: 'none' };
    let h = null; try { h = await r.json(); } catch (e) {}
    return parseHealth(h) || { ...NO_SERVER, reason: 'invalid' };
  } catch (e) { return { ...NO_SERVER, reason: e.name === 'AbortError' ? 'timeout' : 'none' }; }
  finally { clearTimeout(timer); }
}

// Switch catalog categories on or off from the server's /api/health engines map.
export function applyEngines(engines) {
  const on = { pdf: !!engines.pdf, office: !!engines.office, video: !!engines.media, audio: !!engines.media };
  for (const c of CATALOG) if (c.id in on) c.live = on[c.id];
}

const fileNameFrom = cd => {
  if (!cd) return '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd); if (star) { try { return decodeURIComponent(star[1]); } catch (e) {} }
  const plain = /filename="([^"]+)"/i.exec(cd); return plain ? plain[1] : '';
};

// Upload a form, waiting out fair-use limits (FM-115): on 429 the server says how long to wait (Retry-After), and the
// page waits and tries again, up to about a minute in all, so a big batch slows down rather than failing.
export async function postForm(url, fd, { maxWaitS = 75 } = {}) {
  let waited = 0;
  for (;;) {
    let r; try { r = await fetch(url, { method: 'POST', body: fd }); } catch (e) { throw new Error("Couldn't reach the FileMill server."); }
    const wait = r.status === 429 ? Math.min(Math.max(+(r.headers.get('Retry-After') || 2), 1), 30) : 0;
    if (!wait || waited + wait > maxWaitS) return r;
    window.dispatchEvent(new CustomEvent('filemill-waiting', { detail: { seconds: wait } }));
    await new Promise(res => setTimeout(res, wait * 1000));
    waited += wait;
  }
}

// POST a form to the FileMill server. Errors carry the server's `detail` text word for word.
// A locked PDF's password, typed after its job failed (mock "FileMill App Moments v2"): sent with that file's next job
// only, then forgotten. Keyed by name, size and date (FormData hands back a copy of the File, with those kept).
const PDF_PW = new Map();
const fileKey = f => `${f.name}|${f.size}|${f.lastModified}`;
export const usePdfPassword = (file, pw) => PDF_PW.set(fileKey(file), pw);
export async function serverPost(url, fd) {
  const up = fd.get('file');
  if (up && typeof up === 'object' && PDF_PW.has(fileKey(up))) { fd.append('pdf_password', PDF_PW.get(fileKey(up))); PDF_PW.delete(fileKey(up)); }
  const r = await postForm(url, fd);
  if (r.status === 401) signedOut();
  if (!r.ok) { let m = ''; try { m = (await r.json()).detail || ''; } catch (e) {} const e = new Error(m || `The server couldn't do this (error ${r.status}).`); e.status = r.status; e.locked = r.headers.get('X-FileMill-Locked') || ''; throw e; }
  let meta = null; try { meta = JSON.parse(r.headers.get('X-FileMill-Meta') || 'null'); } catch (e) {}
  return { blob: await r.blob(), name: fileNameFrom(r.headers.get('Content-Disposition')), note: r.headers.get('X-FileMill-Note') || '', meta };
}

// For files the browser can't decode (HEIC, most TIFFs, PDF): the server measures them the way analyze()
// does and sends a small upright thumbnail. Returns { w, h, alpha, kind, thumb (data URL), pages? }.
export async function preview(file, base) {
  const fd = new FormData(); fd.append('file', file, file.name);
  const r = await postForm(base + '/api/preview', fd);
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (r.status === 401) signedOut();
  if (!r.ok) throw new Error(body.detail || `The server couldn't read this file (error ${r.status}).`);
  return body;
}

// Several pictures and PDFs, in this order, into one PDF (server only). Returns { blob, name, note }.
export async function combine(files, mode, base) {
  if (mode !== 'server') throw new Error("Combining into one PDF needs the FileMill server, which isn't connected here.");
  const fd = new FormData(); for (const f of files) fd.append('files', f, f.name);
  const r = await serverPost(base + '/api/combine', fd);
  return { ...r, name: r.name || files[0].name.replace(/\.[^.]+$/, '') + '_combined.pdf' };
}

// Dragging a picture from another web page (FM-068). Prefer the <img src> in the dropped HTML (the uri-list may be the
// link around the picture), then the first address in the uri-list. Only web and data addresses.
export function droppedImageUrl(htmlText, uriList) {
  let url = '';
  if (htmlText) { const m = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(htmlText); if (m) url = m[1].replace(/&amp;/g, '&'); }
  if (!url && uriList) url = uriList.split(/\r?\n/).map(s => s.trim()).find(s => s && !s.startsWith('#')) || '';
  return /^(https?:|data:image\/)/i.test(url) ? url : '';
}
const EXT_OF = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/tiff': 'tiff', 'image/heic': 'heic', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'application/pdf': 'pdf' };
export function nameFromUrl(url) {
  if (url.startsWith('data:')) return 'Picture from a web page';
  try { const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); return last.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 150) || 'Picture from a web page'; }
  catch (e) { return 'Picture from a web page'; }
}
// Fetch in the browser, never on the server. Most sites only allow this for their own pages, so failure is normal.
export async function fileFromUrl(url) {
  const blocked = "That site doesn't let other pages copy its pictures. Save the picture to your computer first, then add it here.";
  let r; try { r = await fetch(url, { mode: 'cors', credentials: 'omit' }); } catch (e) { throw new Error(blocked); }
  if (!r.ok) throw new Error(blocked);
  const blob = await r.blob(), type = (blob.type || '').split(';')[0];
  if (!EXT_OF[type]) throw new Error("That link isn't a picture FileMill can read. Save the picture to your computer first, then add it here.");
  let name = nameFromUrl(url);
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += '.' + EXT_OF[type];
  return new File([blob], name, { type });
}

// Page pictures for Sign a PDF (FM-117): { pages: [{ w, h, image }] }.
export async function pdfSignPages(file, base) {
  const fd = new FormData(); fd.append('file', file, file.name);
  const r = await postForm(base + '/api/pdf/sign-pages', fd);
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (r.status === 401) signedOut();
  if (!r.ok) throw new Error(body.detail || `The server couldn't read this PDF (error ${r.status}).`);
  return body;
}

// Page thumbnails for the PDF page organizer: { pages: [{ w, h, thumb }] }.
export async function pdfThumbs(file, base) {
  const fd = new FormData(); fd.append('file', file, file.name);
  const r = await postForm(base + '/api/pdf/thumbs', fd);
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (r.status === 401) signedOut();
  if (!r.ok) throw new Error(body.detail || `The server couldn't read this PDF (error ${r.status}).`);
  return body;
}

// Options ("More options", FM-065): { quality: 40–100, dpi: 72|200|300, ico_sizes: [16, 32…] }; leave a key out for the default.
// Returns { blob, name, note }.
// Does a photo carry EXIF details, and a place (GPS)? Reads the start of the file only. Works for JPG, HEIC, WEBP, TIFF
// and PNG: it looks for the EXIF block ("Exif\0\0" + a TIFF header, or PNG's eXIf chunk) and, in it, the GPS directory.
export async function photoDetails(file) {
  const none = { exif: false, gps: false };
  if (!/\.(jpe?g|heic|heif|webp|tiff?|png)$/i.test(file.name || '') && !/^image\//.test(file.type || '')) return none;
  let b;
  try { b = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer()); } catch (e) { return none; }
  const tiffAt = start => {
    for (let i = start; i < b.length - 10; i++) {
      if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && b[i + 4] === 0 && b[i + 5] === 0) return i + 6; // "Exif\0\0"
      if (b[i] === 0x65 && b[i + 1] === 0x58 && b[i + 2] === 0x49 && b[i + 3] === 0x66) return i + 4; // PNG "eXIf"
    }
    return -1;
  };
  const t = tiffAt(0);
  if (t < 0 || t + 8 > b.length) return none;
  const le = b[t] === 0x49 && b[t + 1] === 0x49, be = b[t] === 0x4d && b[t + 1] === 0x4d;
  if (!le && !be) return none;
  const u16 = o => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = o => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  const ifd0 = t + u32(t + 4);
  if (ifd0 + 2 > b.length) return { exif: true, gps: false };
  const n = u16(ifd0);
  let gpsIfd = 0;
  for (let k = 0; k < n && ifd0 + 2 + k * 12 + 12 <= b.length; k++) {
    const e = ifd0 + 2 + k * 12;
    if (u16(e) === 0x8825) gpsIfd = t + u32(e + 8);
  }
  if (!gpsIfd || gpsIfd + 2 > b.length) return { exif: true, gps: false };
  // A GPS directory with a latitude in it (some cameras write an empty one).
  const m = u16(gpsIfd);
  for (let k = 0; k < m && gpsIfd + 2 + k * 12 + 12 <= b.length; k++) if (u16(gpsIfd + 2 + k * 12) === 2) return { exif: true, gps: true };
  return { exif: true, gps: false };
}

export async function convert(file, fmt, mode, base, opts = {}) {
  const name = file.name.replace(/\.[^.]+$/, '') + '.' + fmt.ext;
  if (mode === 'server') {
    const fd = new FormData(); fd.append('file', file, file.name); fd.append('to', fmt.id);
    if (opts.quality) fd.append('quality', String(opts.quality));
    if (opts.dpi) fd.append('dpi', String(opts.dpi));
    if (opts.ico_sizes) fd.append('ico_sizes', opts.ico_sizes.join(','));
    if (opts.strip) fd.append('strip', '1');
    const r = await serverPost(base + '/api/convert', fd);
    return { ...r, name: r.name || name };
  }
  if (!BROWSER_OK.includes(fmt.id)) throw new Error(`${fmt.label} needs the FileMill server, which isn't connected here.`);
  const bmp = await createImageBitmap(file), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d');
  if (fmt.id === 'jpg' || fmt.id === 'bmp') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(bmp, 0, 0); bmp.close();
  if (fmt.id === 'bmp') return { blob: encodeBMP(x, c.width, c.height), name, note: '' };
  const b = await toBlob(c, fmt.mime, fmt.id === 'png' ? undefined : (opts.quality || (fmt.id === 'jpg' ? 90 : 85)) / 100);
  if (!b || b.type !== fmt.mime) throw new Error(`This browser can't write ${fmt.label}.`);
  return { blob: b, name, note: '' };
}

// Redact a PDF (FM-056): page pictures and suggested marks. { pages: [{ w, h, image, text }], marks: [{ page, kind, text, rect: [x0, y0, x1, y1] }] }.
// Rects are fractions 0–1 of the page as shown. With images: false only the marks come back (for a new word search).
export async function pdfFind(file, params, base) {
  const fd = new FormData(); fd.append('file', file, file.name); fd.append('params', JSON.stringify(params || {}));
  const r = await postForm(base + '/api/pdf/find', fd);
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (r.status === 401) signedOut();
  if (!r.ok) throw new Error(body.detail || `The server couldn't read this PDF (error ${r.status}).`);
  return body;
}

// Sign-in (FM-073). A 401 from any call means the session ended: the page goes back to the sign-in screen.
export const signedOut = () => window.dispatchEvent(new Event('filemill-signed-out'));
export async function getJSON(url) {
  let r; try { r = await fetch(url, { headers: { Accept: 'application/json' } }); } catch (e) { throw new Error("Couldn't reach the FileMill server."); }
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (r.status === 401) signedOut();
  if (!r.ok) throw new Error(body.detail || `The server couldn't do this (error ${r.status}).`);
  return body;
}
export async function postJSON(url, data) {
  let r; try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) }); } catch (e) { throw new Error("Couldn't reach the FileMill server."); }
  let body = {}; try { body = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(body.detail || `The server couldn't do this (error ${r.status}).`);
  return body;
}
