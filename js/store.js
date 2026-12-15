// The app's own copies of your photos and videos (IndexedDB, on this phone only). The gallery and the photo map read from here.
const DB = 'geocapture', STORE = 'media';
let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbPromise;
}
const run = async (mode, fn) => {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

const listeners = new Set();
export const onStoreChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

/** item: {kind 'photo'|'video', blob, thumb (Blob), name, date (ms), lat, lon, alt, address, site, w, h, duration} */
export async function add(item) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    await run('readwrite', (s) => s.put({ ...item, id }));
    navigator.storage?.persist?.().catch(() => {});
    changed();
    return id;
  } catch (e) {
    return null;   // storage full or blocked: the picture is still in the review screen
  }
}
export const all = async () => (await run('readonly', (s) => s.getAll())).sort((a, b) => b.date - a.date);
export const get = (id) => run('readonly', (s) => s.get(id));
export async function remove(id) { await run('readwrite', (s) => s.delete(id)); changed(); }
export async function clear() { await run('readwrite', (s) => s.clear()); changed(); }

/** A small JPEG of an image/canvas/video frame, for lists. */
export function makeThumb(source, w, h, max = 320) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.75));
}
