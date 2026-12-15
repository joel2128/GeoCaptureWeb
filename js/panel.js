// The Stamp panel: templates, customizing, colours, and what to show. The picture on top updates as you change things.
import { settings as S, set, onChange, reset, defaults } from './settings.js';
import { TEMPLATES, MAP_POSITIONS, DATE_FORMATS, templateSettings, templateByKey, formatDate } from './templates.js';
import { mix, split } from './colors.js';
import { buildModel } from './model.js';
import { drawStamp } from './stamp.js';
import { templateThumb } from './thumbs.js';
import { st, VERSION } from './state.js';

const $ = (id) => document.getElementById(id);
const syncs = [];
let active = null;     // the control being dragged, so it does not fight the user

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach((c) => c != null && el.append(c.nodeType ? c : document.createTextNode(c)));
  return el;
}
const card = (title, ...kids) => h('div', { class: 'card' }, h('h4', {}, title), ...kids);
const label = (text, valueFn) => {
  const b = h('b'); const el = h('div', { class: 'lab' }, h('span', {}, text), b);
  if (valueFn) syncs.push(() => { b.textContent = valueFn(); });
  return el;
};

function seg(options, get, apply) {
  const el = h('div', { class: 'seg' });
  const buttons = options.map(([v, text]) => {
    const b = h('button', { onclick: () => apply(v) }, text); el.append(b); return [v, b];
  });
  syncs.push(() => buttons.forEach(([v, b]) => b.classList.toggle('on', get() === v)));
  return el;
}

function toggle(text, key, sub) {
  const box = h('input', { type: 'checkbox', class: 'switch' });
  box.addEventListener('change', () => set({ [key]: box.checked }));
  syncs.push(() => { box.checked = !!S[key]; });
  return h('label', { class: 'row2' }, h('span', {}, text, sub ? h('small', {}, sub) : null), box);
}

function textField(key, placeholder, maxlength) {
  const el = h('input', { type: 'text', placeholder, maxlength });
  el.addEventListener('input', () => { active = el; set({ [key]: el.value }); active = null; });
  syncs.push(() => { if (active !== el && el.value !== S[key]) el.value = S[key]; });
  return el;
}

function range(min, max, step, get, apply) {
  const el = h('input', { type: 'range', min, max, step });
  el.addEventListener('input', () => { active = el; apply(+el.value); active = null; });
  syncs.push(() => { if (active !== el) el.value = get(); });
  return el;
}

/** Two sliders: every hue, then from white through the colour to black. */
function spectrum(key) {
  const hue = h('input', { type: 'range', min: 0, max: 360, step: 1 });
  const shade = h('input', { type: 'range', min: 0, max: 1000, step: 1 });
  hue.style.setProperty('--track', 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)');
  const paint = () => {
    const pure = mix(+hue.value, 0.5), now = mix(+hue.value, shade.value / 1000);
    shade.style.setProperty('--track', `linear-gradient(90deg,#fff,${pure},#000)`);
    shade.style.setProperty('--thumb', now); hue.style.setProperty('--thumb', pure);
  };
  const apply = () => { active = hue; paint(); set({ [key]: mix(+hue.value, shade.value / 1000) }); active = null; };
  hue.addEventListener('input', apply); shade.addEventListener('input', apply);
  syncs.push(() => {
    if (active === hue) return;
    const [hh, ss] = split(S[key]); hue.value = hh; shade.value = Math.round(ss * 1000); paint();
  });
  return h('div', {}, hue, shade);
}

const swatchColors = ['#22D39F', '#FF6B6B', '#4ECDC4', '#FFD93D', '#A8E6CF', '#FF8E9E'];

function swatches(key) {
  const el = h('div', { class: 'swatches' });
  const items = swatchColors.map((c) => {
    const b = h('button', { onclick: () => set({ [key]: c }), 'aria-label': c }); b.style.background = c; el.append(b); return [c, b];
  });
  syncs.push(() => items.forEach(([c, b]) => b.classList.toggle('on', S[key].toLowerCase() === c.toLowerCase())));
  return el;
}

// ---- building the panel -------------------------------------------------------------------

let thumbBox, built = false;
const thumbButtons = [];

function build() {
  const body = $('panelBody');
  thumbBox = h('div', { class: 'grid2' });
  TEMPLATES.forEach((t) => {
    const b = h('button', { class: 'tpl', onclick: () => set(templateSettings(t)) }, h('span', {}, t.label));
    thumbButtons.push([t, b]);
    thumbBox.append(b);
  });
  syncs.push(() => thumbButtons.forEach(([t, b]) => b.classList.toggle('on', S.template === t.key)));

  body.append(
    card('Templates', h('p', { class: 'sub' }, 'Pick a look. You can change everything below afterwards.'), thumbBox),

    card('Customize',
      label('Mini map position'),
      seg(MAP_POSITIONS, () => S.mapPos, (v) => set({ mapPos: v })),
      label('Mini map shape'),
      seg([[false, 'Square'], [true, 'Round']], () => S.roundMap, (v) => set({ roundMap: v })),
      label('Stamp position'),
      seg([[false, 'Bottom'], [true, 'Top']], () => S.stampTop, (v) => set({ stampTop: v })),
      label('Stamp size'),
      seg([['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], () => S.stampSize, (v) => set({ stampSize: v })),
      label('Background darkness', () => (S.panel < 0 ? 'Auto' : S.panel + ' %')),
      range(0, 100, 1, () => (S.panel < 0 ? 0 : S.panel), (v) => set({ panel: v })),
      h('button', { class: 'ghost', onclick: () => set({ panel: -1 }) }, 'Use the template’s darkness'),
      toggle('Dark strip behind the green text', 'textStrip', 'Helps on bright backgrounds. Only without a background.')),

    card('Colors',
      label('Badge color'), swatches('badgeColor'), spectrum('badgeColor'),
      label('Text color'), spectrum('textColor'),
      label('Site name and coordinates color'), spectrum('accent'),
      h('button', { class: 'ghost', onclick: () => set({ textColor: defaults.textColor, accent: defaults.accent, badgeColor: defaults.badgeColor }) }, 'Default colors')),

    card('Show on stamp',
      toggle('Badge / label', 'showBadge'),
      textField('badgeText', 'Badge text', 24),
      toggle('Date & time', 'showTime'),
      toggle('Address', 'showAddress', 'Looked up from your position'),
      toggle('Coordinates', 'showCoords'),
      toggle('Mini map', 'showMap'),
      toggle('Altitude and accuracy', 'showReadings'),
      toggle('Saved site name', 'showSite'),
      label('Note'), textField('note', 'A line of your own text', 80)),

    card('Formats',
      label('Date format'),
      (() => {
        const sel = h('select'); DATE_FORMATS.forEach((f) => sel.append(h('option', { value: f }, formatDate(f, new Date()))));
        sel.addEventListener('change', () => set({ dateFormat: sel.value }));
        syncs.push(() => { sel.value = S.dateFormat; });
        return sel;
      })(),
      label('Coordinates'),
      seg([['mgrs', 'MGRS'], ['latlong', 'Lat / Long']], () => S.coordStyle, (v) => set({ coordStyle: v }))),

    card('Privacy',
      toggle('Look up the street address', 'lookup', 'Sends your position to OpenStreetMap to get the address.'),
      h('p', { class: 'sub' }, 'The mini map also loads map pictures from OpenStreetMap for your area. Turn off “Mini map” above to stop that.')),

    h('button', { class: 'ghost', onclick: () => { if (confirm('Put every setting back to how it started?')) reset(); } }, 'Reset all stamp settings'),
    h('p', { class: 'hint' }, 'GeoCapture web ' + VERSION),
  );
  built = true;
}

// ---- the preview and thumbnails -----------------------------------------------------------

function paintThumbs() {
  thumbButtons.forEach(([t, b]) => { b.querySelector('canvas')?.remove(); b.prepend(templateThumb(t, S, st, 170, 104)); });
}

function paintPreview() {
  const canvas = $('panelPreview');
  const r = canvas.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  const v = $('video');
  if (v.videoWidth) {
    const aspect = r.width / r.height;
    let cw = v.videoWidth / v.videoHeight > aspect ? v.videoHeight * aspect : v.videoWidth;
    let ch = v.videoWidth / v.videoHeight > aspect ? v.videoHeight : v.videoWidth / aspect;
    c.drawImage(v, (v.videoWidth - cw) / 2, (v.videoHeight - ch) / 2, cw, ch, 0, 0, r.width, r.height);
  } else {
    const bg = c.createLinearGradient(0, 0, 0, r.height);
    bg.addColorStop(0, '#6f8fb0'); bg.addColorStop(0.6, '#9a9272'); bg.addColorStop(1, '#4b4638');
    c.fillStyle = bg; c.fillRect(0, 0, r.width, r.height);
  }
  drawStamp(c, buildModel(S, st, new Date()), r.width, r.height);
}

let timer = null;
function refresh() {
  syncs.forEach((fn) => fn());
  paintPreview();
}
function refreshAll() { refresh(); paintThumbs(); }

export function openPanel() {
  if (!built) build();
  $('panel').hidden = false;
  refreshAll();
  timer = setInterval(() => { paintPreview(); }, 1000);
}
export function closePanel() { $('panel').hidden = true; clearInterval(timer); }
export const panelOpen = () => !$('panel').hidden;

let thumbTimer = null;
onChange(() => {
  if (!panelOpen()) return;
  refresh();
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(paintThumbs, 120);   // thumbnails after the user pauses
});
export function repaintPanel() { if (panelOpen()) refreshAll(); }

$('panelDone').onclick = closePanel;
