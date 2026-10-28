// Recent results in this browser (FM-107): re-download anything from the last hour after closing the tab by mistake.
// Results stay in this browser's own storage (IndexedDB), never on the server, and are cleared after an hour, on
// sign-out, and when IT switches the feature off. Every call fails quietly: private windows may have no storage.

const DB = 'filemill', STORE = 'recent', KEEP_MS = 60 * 60 * 1000, MAX_ITEMS = 30, MAX_BYTES = 50 * 1024 * 1024;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode), out = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
    });
  } finally { db.close(); }
}

// Keep one result. Skips big files (over 50 MB) and keeps only the newest 30.
export async function keep(blob, name, user) {
  try {
    if (!blob || blob.size > MAX_BYTES) return;
    await tx('readwrite', s => s.add({ name, type: blob.type, size: blob.size, blob, at: Date.now(), user: user || '' }));
    const all = await list(user, { raw: true });
    for (const r of all.slice(MAX_ITEMS)) await tx('readwrite', s => s.delete(r.id));
  } catch (e) { /* no storage here: the feature just doesn't work */ }
}

// This person's results from the last hour, newest first. Anything older is deleted on the way.
export async function list(user, { raw = false } = {}) {
  try {
    const rows = await tx('readonly', s => s.getAll());
    const cutoff = Date.now() - KEEP_MS, fresh = [];
    for (const r of rows) {
      if (r.at < cutoff) await tx('readwrite', s => s.delete(r.id));
      else if (raw || r.user === (user || '')) fresh.push(r);
    }
    return fresh.sort((a, b) => b.at - a.at);
  } catch (e) { return []; }
}

export async function clear() {
  try { await tx('readwrite', s => s.clear()); } catch (e) { /* nothing to clear */ }
}
