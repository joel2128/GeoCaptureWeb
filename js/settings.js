// Everything the user can change. Kept on this phone only (localStorage).
import { TEMPLATES, templateSettings } from './templates.js';

export const defaults = {
  // look
  ...templateSettings(TEMPLATES[0]),
  textColor: '#FFFFFF', accent: '#22D39F', badgeColor: '#22D39F', textStrip: false,
  stampSize: 'small', spacing: 0,
  // what is shown
  showBadge: true, badgeText: 'GeoCapture', showMap: true, showTime: true, showAddress: true, showCoords: true,
  showReadings: false, showCompass: false, showDial: true, showSite: true, note: '',
  // formats and services
  dateFormat: 'yyyy/MM/dd HH:mm', coordStyle: 'mgrs', lookup: true, keepCopy: true, autoRotate: true, mapStyle: 'ghybrid', mapScale: 0,
  // manual position and time (instead of the GPS and the clock)
  manual: false, mLat: '', mLon: '', mAddress: '', mDate: '', mTime: '',
};

const KEY = 'geocapture.settings';
export const settings = { ...defaults, ...safeParse(localStorage.getItem(KEY)) };
const listeners = new Set();

function safeParse(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }

/** Changes one or more settings, saves them and tells everyone who is listening. */
export function set(patch) {
  Object.assign(settings, patch);
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((fn) => fn(patch));
}
export const onChange = (fn) => listeners.add(fn);
export function reset() { set({ ...defaults }); }
