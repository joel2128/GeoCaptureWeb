// Turns the settings and the current position into what the stamp draws.
import { coordinateText } from './mgrs.js';
import { formatDate, splitClock, STAMP_SIZES } from './templates.js';
import { wantsWideMap } from './stamp.js';
import { getHeading } from './orient.js';
import { st as live } from './state.js';

/** Where the camera in use points. The front camera looks the other way. */
export function compassHeading() {
  const h = getHeading();
  return h == null ? null : live.facing === 'user' ? (h + 180) % 360 : h;
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compassText = (h) => { const d = ((Math.round(h) % 360) + 360) % 360; return `${d}° ${POINTS[Math.floor((d + 22) / 45) % 8]}`; };

/** The "Alt 12 m GPS · ±5 m · 123° NE" line. Altitude/accuracy and the compass are separate switches. */
export function readingsLine(fix, showAlt = true, heading = null) {
  const parts = [
    showAlt && fix?.alt != null ? `Alt ${Math.round(fix.alt)} m GPS` : null,
    showAlt && fix?.acc != null ? `±${Math.max(1, Math.round(fix.acc))} m` : null,
    heading != null ? compassText(heading) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** st: {fix, address, map, mapWide, site}. Overrides let the template thumbnails try other looks. */
export function buildModel(S, st, date, overrides = {}) {
  const f = st.fix;
  const [, timePat] = splitClock(S.dateFormat);
  const m = {
    layout: S.layout, mapPos: S.mapPos, roundMap: S.roundMap, stampTop: S.stampTop, panel: S.panel,
    textColor: S.textColor, accentColor: S.accent, badgeColor: S.badgeColor, textStrip: S.textStrip,
    showBadge: S.showBadge, badgeText: S.badgeText || 'GeoCapture',
    showMap: S.showMap,
    timestamp: S.showTime ? formatDate(S.dateFormat, date) : null,
    clockTime: S.showTime ? formatDate(timePat, date) : null,
    clockDate: S.showTime ? formatDate(splitClock(S.dateFormat)[0], date) : null,
    address: S.showAddress ? st.address || (S.lookup ? 'Fetching location...' : null) : null,
    coordinates: S.showCoords && f ? coordinateText(f.lat, f.lon, S.coordStyle) : null,
    readings: readingsLine(f, S.showReadings, S.showCompass ? compassHeading() : null),
    site: S.showSite && st.site ? st.site : null,
    note: S.note.trim() || null,
    timestampSize: 16, addressSize: 12, coordinatesSize: 12, elementSpacing: S.spacing,
    stampScale: STAMP_SIZES[S.stampSize] ?? 0.6,
    map: null,
    ...overrides,
  };
  m.map = wantsWideMap(m) ? st.mapWide : st.map;
  return m;
}
