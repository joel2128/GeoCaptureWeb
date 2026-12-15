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
