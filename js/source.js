// Where the stamp's position and time come from: the GPS and the clock, or what the user typed in.
import { settings as S } from './settings.js';
import { st } from './state.js';

export function manualDate() {
  if (!S.mDate) return null;
  const [y, m, d] = S.mDate.split('-').map(Number), [hh, mm] = (S.mTime || '00:00').split(':').map(Number);
  const date = new Date(y, m - 1, d, hh || 0, mm || 0, 0);
  return isNaN(date) ? null : date;
}
export function manualFix() {
  if (!S.manual || S.mLat.trim() === '' || S.mLon.trim() === '') return null;
  const lat = parseFloat(S.mLat), lon = parseFloat(S.mLon);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return { lat, lon, acc: null, alt: null, time: manualDate() || new Date() };
}
export const effectiveFix = () => manualFix() || st.fix;

/** The position, address, maps and time the stamp is built from right now: manual if switched on, else GPS. */
export function current(now = new Date()) {
  const mf = manualFix();
  if (mf) {
    return { ctx: { fix: mf, address: S.mAddress.trim() || st.address, map: st.map, mapWide: st.mapWide, site: null }, date: manualDate() || now };
  }
  return { ctx: st, date: now };
}
