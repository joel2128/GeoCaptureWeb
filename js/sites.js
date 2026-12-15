// Saved sites: a place whose name goes on the stamp when you take a photo within its radius.
import { metres } from './geo.js';

const KEY = 'geocapture.sites';
let sites = [];
try { sites = JSON.parse(localStorage.getItem(KEY)) || []; } catch { sites = []; }
const listeners = new Set();
const save = () => { localStorage.setItem(KEY, JSON.stringify(sites)); listeners.forEach((fn) => fn()); };

export const RADII = [50, 150, 300, 500];
export const list = () => sites;
export const onSitesChange = (fn) => listeners.add(fn);
export function add(name, lat, lon, radius) {
  sites.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim(), lat, lon, radius });
  save();
}
export function remove(id) { sites = sites.filter((s) => s.id !== id); save(); }

/** The closest site whose circle contains the position, or null. */
export function at(lat, lon) {
  if (lat == null || lon == null) return null;
  let best = null, bestD = Infinity;
  for (const s of sites) {
    const d = metres({ lat, lon }, s);
    if (d <= s.radius && d < bestD) { best = s; bestD = d; }
  }
  return best;
}
