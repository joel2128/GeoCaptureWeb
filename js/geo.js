import { pickPlace } from './place.js';
// The mini map and the street address. Both ask OpenStreetMap services over the internet, so both are optional.

import { styleOf } from './tiles.js';
import { settings as S } from './settings.js';
import { getTile } from './tilecache.js';

const TILE = 256;
const tileCache = new Map();

function tileImage(style, layer, z, x, y) {
  const key = `${style.key}/${layer}/${z}/${x}/${y}`;
  if (!tileCache.has(key)) {
    tileCache.set(key, new Promise((resolve) => {
      getTile(style.layers[layer](z, x, y)).then((b) => { if (!b) tileCache.delete(key); resolve(b); });   // a miss is retried later
    }));
  }
  return tileCache.get(key);
}

/**
 * A picture of the map centred on the position, with a red marker in the middle, or null if offline.
 * Zoom 17 is about 1 m per pixel, so the 440 px square covers roughly 400 m. `w` x `h` are pixels.
 */
export async function mapPicture(lat, lon, w = 440, h = 440) {
  const style = styleOf();
  // The scale setting is the distance across a 440 px square map; the wide map keeps the same metres per pixel.
  const z = S.mapScale > 0
    ? Math.min(style.max, Math.max(3, Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180) * 440) / S.mapScale)))
    : Math.min(17, style.max);
  const ZOOM = Math.min(Math.round(z), style.max), n = 2 ** ZOOM, S2 = TILE * 2 ** (z - ZOOM);   // S2: drawn size of one tile
  const fx = ((lon + 180) / 360) * n;
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const cx = fx * S2, cy = fy * S2;
  const left = cx - w / 2, top = cy - h / 2;
  const x0 = Math.floor(left / S2), x1 = Math.floor((left + w) / S2);
  const y0 = Math.floor(top / S2), y1 = Math.floor((top + h) / S2);
  const jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= n) continue;
    const tx = ((x % n) + n) % n;
    jobs.push(Promise.all(style.layers.map((_, i) => tileImage(style, i, ZOOM, tx, y))).then((imgs) => ({ imgs, x, y })));
  }
  const tiles = await Promise.all(jobs);
  if (!tiles.some((t) => t.imgs[0])) return null;      // the base layer must have loaded
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, w, h);
  for (const t of tiles) for (const img of t.imgs) if (img) ctx.drawImage(img, t.x * S2 - left, t.y * S2 - top, S2 + 0.5, S2 + 0.5);
  // marker
  ctx.fillStyle = '#e53935'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // credit, required by the map providers
  const credit = style.key === 'osm' ? '© OpenStreetMap' : style.attr.split(',')[0];
  ctx.font = '600 16px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  const cw = Math.ceil(ctx.measureText(credit).width) + 12;
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(w - cw, h - 24, cw, 24);
  ctx.fillStyle = '#333'; ctx.fillText(credit, w - 6, h - 6);
  return canvas;
}

/** "5000, Ukiah, Mendocino County" then "California, United States 95482", or null. */
export async function lookupAddress(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lon}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const a = (await res.json()).address;
    if (!a) return null;
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    const place = pickPlace(a);
    const city = a.city || a.town || a.municipality || a.county;
    const first = [street, place, city].filter(Boolean).join(', ');
    let second = [a.state || a.region, a.country].filter(Boolean).join(', ');
    if (a.postcode) second += ' ' + a.postcode;
    return [first, second].filter(Boolean).join('\n') || null;
  } catch {
    return null;
  }
}

/** Distance in metres between two positions. */
export function metres(a, b) {
  const r = (d) => (d * Math.PI) / 180, R = 6371000;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
