export const FMTS = [
  { id: 'webp', label: 'WEBP', ext: 'webp', mime: 'image/webp', hint: 'Smallest for web' },
  { id: 'jpg', label: 'JPG', ext: 'jpg', mime: 'image/jpeg', hint: 'Photos, opens anywhere' },
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', hint: 'Logos, screenshots' },
  { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', hint: 'Send as a document' },
  { id: 'tiff', label: 'TIFF', ext: 'tiff', mime: 'image/tiff', hint: 'Print and archive' },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', hint: 'Simple graphics' },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', hint: 'Legacy software' },
];
export const BROWSER_OK = ['webp', 'jpg', 'png', 'bmp'];
export const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'ico', 'heic', 'heif'];
export const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));
function rng(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function encodeBMP(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h;
  const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x42; u8[1] = 0x4D; dv.setUint32(2, size, true); dv.setUint32(10, 54, true); dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true); dv.setInt32(22, h, true); dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++) { const o = 54 + (h - 1 - y) * row; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, p = o + x * 3; u8[p] = d[i + 2]; u8[p + 1] = d[i + 1]; u8[p + 2] = d[i]; } }
  return new Blob([buf], { type: 'image/bmp' });
}

export const CATALOG = [
  { id: 'images', name: 'Images & scans', live: true, ins: ['HEIC', 'PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'TIFF', 'ICO'], outs: ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'TIFF', 'PDF'], engine: 'Pillow + pillow-heif', exts: IMG_EXT },
  { id: 'pdf', name: 'PDF', live: false, ins: ['PDF'], outs: ['PNG', 'JPG', 'TIFF'], engine: 'Ghostscript or PDFium', exts: ['pdf'] },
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
  const d = x.getImageData(0, 0, 48, 48).data; let alpha = false; const set = new Set();
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 250) alpha = true; set.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3)); }
  return { w: bmp.width, h: bmp.height, alpha, kind: alpha ? 'graphic' : set.size > 700 ? 'photo' : 'graphic' };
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
  if (mode === 'browser' && !BROWSER_OK.includes(fmt.id)) w = (w ? w + ' ' : '') + `${fmt.label} needs the FileMill server, which isn't connected in this preview.`;
  return w;
}

export async function detectServer(base) {
  try { const r = await fetch(base + '/api/demo/samples/field.jpg', { method: 'HEAD' });
    return r.ok && (r.headers.get('content-type') || '').startsWith('image') ? 'server' : 'browser'; }
  catch (e) { return 'browser'; }
}

export async function convert(file, fmt, mode, base) {
  if (mode === 'server') {
    const fd = new FormData(); fd.append('file', file, file.name); fd.append('format', fmt.id);
    let r; try { r = await fetch(base + '/api/convert', { method: 'POST', body: fd }); } catch (e) { throw new Error("Couldn't reach the FileMill server."); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).detail || ''; } catch (e) {} throw new Error(`Server said ${r.status}${m ? ': ' + m : ''}.`); }
    return r.blob();
  }
  if (!BROWSER_OK.includes(fmt.id)) throw new Error(`${fmt.label} needs the FileMill server, which isn't connected here.`);
  const bmp = await createImageBitmap(file), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d');
  if (fmt.id === 'jpg' || fmt.id === 'bmp') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(bmp, 0, 0);
  if (fmt.id === 'bmp') return encodeBMP(x, c.width, c.height);
  const b = await toBlob(c, fmt.mime, fmt.id === 'png' ? undefined : .82);
  if (!b || b.type !== fmt.mime) throw new Error(`This browser can't write ${fmt.label}.`);
  return b;
}

export async function makeSamples() {
  const field = async () => {
    const w = 1200, h = 800, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, h * .6); g.addColorStop(0, '#7aa6cf'); g.addColorStop(1, '#f1dcb0'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    [['#9aa556', 480], ['#7a8a3c', 570], ['#566628', 670]].forEach(([col, y0], k) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, h); x.lineTo(0, y0);
      for (let i = 0; i <= w; i += 40) x.lineTo(i, y0 + Math.sin(i / (180 + k * 60) + k) * 36); x.lineTo(w, h); x.fill(); });
    const id = x.getImageData(0, 0, w, h), d = id.data, r = rng(7); for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 24; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    x.putImageData(id, 0, 0); return new File([await toBlob(c, 'image/jpeg', .9)], 'harvest-field.jpg', { type: 'image/jpeg' });
  };
  const logo = async () => {
    const s = 600, c = document.createElement('canvas'); c.width = s; c.height = s; const x = c.getContext('2d');
    x.fillStyle = '#3A6A8B'; x.beginPath(); x.arc(300, 300, 260, 0, 7); x.fill();
    x.fillStyle = '#FFFFFF'; x.fillRect(150, 250, 300, 40); x.fillRect(150, 320, 300, 40); x.fillRect(150, 180, 200, 40); x.fillRect(250, 390, 200, 40);
    return new File([await toBlob(c, 'image/png')], 'team-badge.png', { type: 'image/png' });
  };
  const screen = async () => {
    const w = 1280, h = 800, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.fillStyle = '#10222F'; x.fillRect(0, 0, w, 64);
    x.fillStyle = '#ffffff'; x.font = '600 22px sans-serif'; x.fillText('Inventory report', 24, 40); x.font = '16px sans-serif';
    for (let i = 0; i < 13; i++) { const y = 100 + i * 52; x.fillStyle = i % 2 ? '#ffffff' : '#F2F5F7'; x.fillRect(24, y, w - 48, 48); x.fillStyle = '#10222F';
      x.fillText(`Unit ${1040 + i * 3}`, 44, y + 30); x.fillText(['Tractor', 'Truck', 'Crane', 'Trailer'][i % 4], 300, y + 30); x.fillText(`${(i * 37) % 90 + 10} days`, 640, y + 30); x.fillText(i % 3 ? 'Listed' : 'Pending', 960, y + 30); }
    return new File([await toBlob(c, 'image/png')], 'report-screenshot.png', { type: 'image/png' });
  };
  return Promise.all([field(), logo(), screen()]);
}
