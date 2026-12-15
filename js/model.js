// Turns the settings and the current position into what the stamp draws.
import { coordinateText } from './mgrs.js';
import { formatDate, splitClock, STAMP_SIZES } from './templates.js';
import { wantsWideMap } from './stamp.js';

export const readingsLine = (fix) => fix
  ? [fix.alt != null ? `Alt ${Math.round(fix.alt)} m GPS` : null, `±${Math.max(1, Math.round(fix.acc))} m`].filter(Boolean).join(' · ')
  : null;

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
    address: S.showAddress && S.lookup ? st.address || 'Fetching location...' : null,
    coordinates: S.showCoords && f ? coordinateText(f.lat, f.lon, S.coordStyle) : null,
    readings: S.showReadings ? readingsLine(f) : null,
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
