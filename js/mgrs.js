// Latitude/longitude to MGRS. Same maths as the Android app's MGRSConverter.
const RADIUS = 6378137.0;
const FLATTENING = 1 / 298.257223563;
const E2 = 2 * FLATTENING - FLATTENING * FLATTENING;
const LETTERS_E = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LETTERS_N = 'ABCDEFGHJKLMNPQRSTUV';
const BANDS = 'CDEFGHJKLMNPQRSTUVWX';
const rad = (d) => (d * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function utm(lat, lon, zone) {
  const la = rad(lat), lo = rad(lon);
  const origin = rad((zone - 1) * 6 - 180 + 3);
  const k0 = 0.9996;
  const n = RADIUS / Math.sqrt(1 - E2 * Math.sin(la) ** 2);
  const t = Math.tan(la) ** 2;
  const c = (E2 * Math.cos(la) ** 2) / (1 - E2);
  const a = (lo - origin) * Math.cos(la);
  const m = RADIUS * (
    (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * la
    - ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * la)
    + ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * la)
    - ((35 * E2 ** 3) / 3072) * Math.sin(6 * la));
  const easting = k0 * n * (a + ((1 - t + c) * a ** 3) / 6
    + ((5 - 18 * t + t * t + 72 * c - (58 * E2) / (1 - E2)) * a ** 5) / 120) + 500000;
  let northing = k0 * (m + n * Math.tan(la) * (a ** 2 / 2
    + ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24
    + ((61 - 58 * t + t * t + 600 * c - (330 * E2) / (1 - E2)) * a ** 6) / 720));
  if (lat < 0) northing += 10000000;
  return [easting, northing];
}

/** e.g. "51PTS8202913129". precision is digits per axis, 0 to 5. */
export function toMGRS(lat, lon, precision = 5) {
  precision = clamp(precision, 0, 5);
  const zone = clamp(Math.floor((lon + 180) / 6) + 1, 1, 60);
  const band = BANDS[clamp(Math.floor((lat + 80) / 8), 0, BANDS.length - 1)];
  const [easting, northing] = utm(lat, lon, zone);
  const col = Math.floor(easting / 100000);
  const letterE = LETTERS_E[(((zone - 1) % 3) * 8 + col - 1 + 24) % 24];
  const row = Math.floor(northing / 100000) % 20;
  const letterN = LETTERS_N[(row + (zone % 2 === 0 ? 5 : 0)) % 20];
  const div = 10 ** (5 - precision);
  const pad = (v) => String(Math.floor((v % 100000) / div)).padStart(precision, '0');
  return `${zone}${band}${letterE}${letterN}${precision ? pad(easting) + pad(northing) : ''}`;
}

/** UTM -> latitude, longitude in degrees (the same Snyder series as utm() above, run backwards). */
function fromUtm(easting, northing, zone, south) {
  const k0 = 0.9996, ep2 = E2 / (1 - E2);
  const m = (south ? northing - 10000000 : northing) / k0;
  const mu = m / (RADIUS * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s1 = Math.sin(phi1), c1 = Math.cos(phi1), t1 = Math.tan(phi1) ** 2, cc = ep2 * c1 * c1;
  const n1 = RADIUS / Math.sqrt(1 - E2 * s1 * s1), r1 = (RADIUS * (1 - E2)) / (1 - E2 * s1 * s1) ** 1.5;
  const d = (easting - 500000) / (n1 * k0);
  const lat = phi1 - ((n1 * Math.tan(phi1)) / r1) * (d ** 2 / 2 - ((5 + 3 * t1 + 10 * cc - 4 * cc * cc - 9 * ep2) * d ** 4) / 24
    + ((61 + 90 * t1 + 298 * cc + 45 * t1 * t1 - 252 * ep2 - 3 * cc * cc) * d ** 6) / 720);
  const lon0 = rad((zone - 1) * 6 - 180 + 3);
  const lon = lon0 + (d - ((1 + 2 * t1 + cc) * d ** 3) / 6 + ((5 - 2 * cc + 28 * t1 - 3 * cc * cc + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) / c1;
  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI };
}

/** "51P TS 82029 13129" (spaces optional, 0 to 5 digits per axis) -> {lat, lon} at the middle of that square, or null. */
export function fromMGRS(text) {
  const m = /^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])((?:\d\d){0,5})$/.exec(String(text).replace(/[\s,.-]+/g, '').toUpperCase());
  if (!m) return null;
  const zone = +m[1], band = m[2], digits = m[5], half = digits.length / 2;
  if (zone < 1 || zone > 60) return null;
  const col = (((LETTERS_E.indexOf(m[3]) - ((zone - 1) % 3) * 8) % 24) + 24) % 24 + 1;
  if (col > 8) return null;
  const row = (((LETTERS_N.indexOf(m[4]) - (zone % 2 === 0 ? 5 : 0)) % 20) + 20) % 20;
  const unit = 10 ** (5 - half);
  const sub = (s) => (s ? +s * unit + unit / 2 : 50000);
  const easting = col * 100000 + sub(digits.slice(0, half)), northingInRow = row * 100000 + sub(digits.slice(half));
  // the northing repeats every 2,000 km: take the one inside this latitude band
  const minLat = BANDS.indexOf(band) * 8 - 80;
  const [, n0] = utm(minLat, (zone - 1) * 6 - 180 + 3, zone);
  let northing = northingInRow;
  while (northing < n0 - 150000) northing += 2000000;
  const p = fromUtm(easting, northing, zone, minLat < 0);
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 84.1 ? p : null;
}

/** What a person might type for a place: an MGRS grid, or "lat, lon". Returns {lat, lon, kind} or null. */
export function parseCoordinates(text) {
  const t = String(text).trim();
  const g = fromMGRS(t);
  if (g) return { ...g, kind: 'mgrs' };
  const n = t.match(/-?\d+(?:\.\d+)?/g);
  if (n && n.length === 2 && /^[\s\d.,;°NSEW+-]+$/i.test(t)) {
    let [lat, lon] = n.map(Number);
    if (/S/i.test(t)) lat = -Math.abs(lat);
    if (/W/i.test(t)) lon = -Math.abs(lon);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon, kind: 'latlon' };
  }
  return null;
}

/** "51PTS8202913129" -> "51P TS 82029 13129" */
export function spaced(m) {
  if (m.length < 5) return m;
  const d = m.slice(5), half = d.length / 2;
  return `${m.slice(0, 3)} ${m.slice(3, 5)} ${d.slice(0, half)} ${d.slice(half)}`;
}

export function coordinateText(lat, lon, style) {
  return style === 'latlong'
    ? `Lat ${lat.toFixed(6)} Long ${lon.toFixed(6)}`
    : 'MGRS: ' + spaced(toMGRS(lat, lon));
}

const p2 = (n) => String(n).padStart(2, '0');
/** "2026/12/15 13:19" */
export function timestampText(d) {
  return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
