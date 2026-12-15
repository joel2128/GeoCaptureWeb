// Map tiles kept on the phone. A tile is fetched once, saved in the browser's Cache Storage and read from there
// the next time, so reopening a map does not download the same pictures again (and it works with no signal for
// places already seen). The newest MAX tiles are kept; older ones are dropped.
const NAME = 'geocapture-tiles', MAX = 4000;
let saved = 0;

async function prune(cache) {
  const keys = await cache.keys();                       // oldest first
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) await cache.delete(k);
}

/** The tile as a picture, from the cache if it is there, otherwise from the network (and then saved). Null on failure. */
export async function getTile(url) {
  try {
    const cache = 'caches' in self ? await caches.open(NAME) : null;
    let res = cache ? await cache.match(url) : null;
    if (!res) {
      res = await fetch(url, { mode: 'cors' });
      if (!res.ok) return null;
      if (cache) { cache.put(url, res.clone()).catch(() => {}); if (++saved % 200 === 0) prune(cache).catch(() => {}); }
    }
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

export const clearTiles = () => ('caches' in self ? caches.delete(NAME) : Promise.resolve(false));
