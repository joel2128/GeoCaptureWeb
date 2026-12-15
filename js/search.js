// Finds a place from what the user typed: an MGRS grid or "lat, lon" works offline; anything else asks Nominatim.
import { parseCoordinates, spaced, toMGRS } from './mgrs.js';

/** -> { ok: true, lat, lon, label, zoom } or { ok: false, error } */
export async function locate(text) {
  const c = parseCoordinates(text);
  if (c) {
    // an MGRS square is bigger or smaller depending on the digits typed: zoom to fit it
    const per = c.kind === 'mgrs' ? (/^\d{1,2}[A-Z]{3}(\d*)$/.exec(String(text).replace(/[\s,.-]+/g, '').toUpperCase())?.[1].length || 0) / 2 : 5;
    const zoom = [8, 10, 13, 15, 17, 18][Math.min(5, per)];
    return { ok: true, lat: c.lat, lon: c.lon, zoom, label: c.kind === 'mgrs' ? 'MGRS ' + spaced(toMGRS(c.lat, c.lon)) : `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}` };
  }
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&q=' + encodeURIComponent(text));
    const j = await r.json();
    if (!j.length) return { ok: false, error: 'Nothing found. Try a place name, an MGRS grid or "lat, lon".' };
    return { ok: true, lat: +j[0].lat, lon: +j[0].lon, zoom: 16, label: j[0].display_name };
  } catch { return { ok: false, error: 'Place search needs the internet. MGRS and lat, lon still work.' }; }
}
