// "Download all" that asks where to save once, not once per file.
// Chrome/Edge: one folder picker, every file written into it. Elsewhere (or if the picker is unavailable):
// one ZIP download. `files` are { name, url } (object URLs); the picker opens before anything is read,
// because browsers only allow it right after the click. Returns { how: 'folder' | 'zip' | 'cancelled', folder?, count }.

export const ZIP_NAME = 'FileMill files.zip';

// "photo.jpg", 2 -> "photo (2).jpg"
function numbered(name, i) {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  return `${base} (${i})${ext}`;
}
// First free name among "photo.jpg", "photo (2).jpg", "photo (3).jpg", ...
async function unique(name, taken, isTaken = async () => false) {
  let n = name;
  for (let i = 2; taken.has(n) || await isTaken(n); i++) n = numbered(name, i);
  taken.add(n);
  return n;
}

const blobOf = async f => f.blob || (await fetch(f.url)).blob();

async function exists(dir, name) {
  try { await dir.getFileHandle(name); return true; } catch (e) { return false; }
}

async function toFolder(files) {
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'filemill-save', mode: 'readwrite', startIn: 'downloads' }); }
  catch (e) { if (e.name === 'AbortError') return { how: 'cancelled', count: 0 }; throw e; }
  const taken = new Set();
  for (const f of files) {
    const name = await unique(f.name, taken, n => exists(dir, n)); // never overwrite what's already there
    const blob = await blobOf(f), handle = await dir.getFileHandle(name, { create: true }), w = await handle.createWritable();
    await w.write(blob); await w.close();
  }
  return { how: 'folder', folder: dir.name, count: files.length };
}

// Minimal ZIP writer: stored (no compression; the files are already compressed images), UTF-8 names.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

export async function zip(files, now = new Date()) {
  const enc = new TextEncoder(), { time, date } = dosTime(now), taken = new Set(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(await unique(f.name, taken)), data = new Uint8Array(await (await blobOf(f)).arrayBuffer()), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, time, true); local.setUint16(12, date, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
    cen.setUint16(12, time, true); cen.setUint16(14, date, true); cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    parts.push(local, name, data); central.push(cen, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function saveAll(files) {
  if (typeof window.showDirectoryPicker === 'function') {
    try { return await toFolder(files); }
    catch (e) { /* blocked by policy or not allowed here: fall back to a ZIP */ }
  }
  download(await zip(files), ZIP_NAME);
  return { how: 'zip', count: files.length };
}
