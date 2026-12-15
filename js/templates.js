// Stamp templates and date formats, the same as the Android app's StampLayout / StampTemplate / ClockFormat.

export const MAP_POSITIONS = [
  ['default', 'Auto'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom'],
];

/** How each arrangement places the map by itself, and how dark its background is (percent). */
export const LAYOUTS = {
  classic:   { map: 'left',  panel: 0 },
  card:      { map: 'right', panel: 70 },
  compact:   { map: 'left',  panel: 0 },
  big_clock: { map: 'right', panel: 0 },
  banner:    { map: 'left',  panel: 72 },
  date_bar:  { map: 'left',  panel: 75 },
  centered:  { map: 'top',   panel: 70 },
};

export const TEMPLATES = [
  { key: 'classic',   label: 'Classic',   layout: 'classic' },
  { key: 'card',      label: 'Card',      layout: 'card' },
  { key: 'compact',   label: 'Compact',   layout: 'compact' },
  { key: 'big_clock', label: 'Big clock', layout: 'big_clock' },
  { key: 'banner',    label: 'Banner',    layout: 'banner' },
  { key: 'date_bar',  label: 'Date bar',  layout: 'date_bar' },
  { key: 'centered',  label: 'Centered',  layout: 'centered', round: true },
  { key: 'wide_map',  label: 'Wide map',  layout: 'card', mapPos: 'bottom' },
  { key: 'round',     label: 'Round map', layout: 'card', mapPos: 'left', round: true },
  { key: 'top_card',  label: 'Top card',  layout: 'card', mapPos: 'left', top: true },
];

export const templateByKey = (k) => TEMPLATES.find((t) => t.key === k) || TEMPLATES[0];

/** The settings a template changes. Colours and what is shown stay as they are. */
export function templateSettings(t) {
  return { template: t.key, layout: t.layout, mapPos: t.mapPos || 'default', roundMap: !!t.round, stampTop: !!t.top, panel: -1 };
}

export const STAMP_SIZES = { small: 0.6, medium: 1.0, large: 1.3 };

export const DATE_FORMATS = [
  'yyyy/MM/dd HH:mm', 'yyyy/MM/dd HH:mm:ss', 'yyyy-MM-dd HH:mm:ss', 'dd/MM/yyyy HH:mm',
  'MM/dd/yyyy hh:mm a', 'dd MMM yyyy HH:mm', 'EEE, dd MMM yyyy HH:mm:ss', 'EEE, dd MMM yyyy HH:mm:ss Z',
];

/** Splits a date format so the big clock can show the time on its own line: [date pattern, time pattern]. */
export function splitClock(format) {
  const start = [...format].findIndex((c) => c === 'H' || c === 'h');
  if (start < 0) return [format, 'HH:mm'];
  let time = format.slice(start);
  const last = time.slice(-1);
  const zone = last === 'z' || last === 'Z' ? last : null;
  if (zone) time = time.slice(0, -1);
  const date = format.slice(0, start).trim().replace(/,$/, '');
  return [zone ? `${date} ${zone}` : date, time.trim()];
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const p2 = (n) => String(n).padStart(2, '0');

/** Formats a date with Android-style patterns (yyyy MM MMM dd d HH hh h mm ss a EEE Z z). */
export function formatDate(format, d) {
  return format.replace(/yyyy|MMMM|MMM|MM|EEEE|EEE|dd|d|HH|hh|h|mm|ss|a|Z|z/g, (t) => {
    const h12 = d.getHours() % 12 || 12;
    switch (t) {
      case 'yyyy': return String(d.getFullYear());
      case 'MMMM': return MONTHS[d.getMonth()];
      case 'MMM': return MONTHS[d.getMonth()].slice(0, 3);
      case 'MM': return p2(d.getMonth() + 1);
      case 'EEEE': return DAYS[d.getDay()];
      case 'EEE': return DAYS[d.getDay()].slice(0, 3);
      case 'dd': return p2(d.getDate());
      case 'd': return String(d.getDate());
      case 'HH': return p2(d.getHours());
      case 'hh': return p2(h12);
      case 'h': return String(h12);
      case 'mm': return p2(d.getMinutes());
      case 'ss': return p2(d.getSeconds());
      case 'a': return d.getHours() < 12 ? 'AM' : 'PM';
      case 'Z': { const o = -d.getTimezoneOffset(); return (o >= 0 ? '+' : '-') + p2(Math.floor(Math.abs(o) / 60)) + p2(Math.abs(o) % 60); }
      default: return new Intl.DateTimeFormat('en', { timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value || '';
    }
  });
}
