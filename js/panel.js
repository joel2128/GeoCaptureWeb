// The Stamp panel: templates, customizing, colours, and what to show. The picture on top updates as you change things.
import { settings as S, set, onChange, reset, defaults } from './settings.js';
import { TEMPLATES, MAP_POSITIONS, DATE_FORMATS, templateSettings, templateByKey, formatDate } from './templates.js';
import { mix, split } from './colors.js';
import { buildModel } from './model.js';
import { drawStamp } from './stamp.js';
import { templateThumb } from './thumbs.js';
import { VERSION, st } from './state.js';
import { current, effectiveFix } from './source.js';
import * as Sites from './sites.js';
import * as Store from './store.js';
import { openPicker } from './picker.js';
import { startMotion } from './orient.js';
import { MAP_STYLES } from './tiles.js';
import { toMGRS, spaced, fromMGRS } from './mgrs.js';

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

function textField(key, placeholder, maxlength, event = 'input', type = 'text') {
  const el = h('input', { type, placeholder, maxlength });
  el.addEventListener(event, () => { active = el; set({ [key]: el.value }); active = null; });
  syncs.push(() => { if (active !== el && el.value !== S[key]) el.value = S[key]; });
  return el;
}

/** Type an MGRS grid (e.g. 51P TS 82029 13129): it fills the latitude and longitude, and follows them when they change. */
function mgrsField() {
  const el = h('input', { type: 'text', placeholder: 'e.g. 51P TS 82029 13129', maxlength: 24, autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' });
  const note = h('p', { class: 'warn' }); note.hidden = true;
  const fromFields = () => {
    const lat = parseFloat(S.mLat), lon = parseFloat(S.mLon);
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 84 ? spaced(toMGRS(lat, lon)) : '';
  };
  el.addEventListener('change', () => {
    const v = el.value.trim();
    if (!v) { note.hidden = true; return; }
    const p = fromMGRS(v);
    if (!p) { note.textContent = 'That is not a valid MGRS grid. Example: 51P TS 82029 13129'; note.hidden = false; return; }
    note.hidden = true; active = el;
    set({ mLat: p.lat.toFixed(6), mLon: p.lon.toFixed(6), mAddress: '' });
    active = null; el.value = spaced(toMGRS(p.lat, p.lon));
  });
  syncs.push(() => { if (active !== el && document.activeElement !== el) { el.value = fromFields(); if (el.value) note.hidden = true; } });
  return h('div', {}, el, note);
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


// ---- saved sites --------------------------------------------------------------------------
function siteCard() {
  let name = '', radius = 150;
  const listEl = h('div');
  const nameEl = h('input', { type: 'text', placeholder: 'Site name, e.g. Main gate', maxlength: 40 });
  nameEl.addEventListener('input', () => { name = nameEl.value; });
  const warn = h('p', { class: 'warn' }); warn.hidden = true;
  const drawList = () => {
    listEl.replaceChildren(...(Sites.list().length ? Sites.list().map((s) =>
      h('div', { class: 'siteRow' },
        h('span', {}, s.name, h('small', {}, `${s.radius} m · ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`)),
        h('button', { onclick: () => Sites.remove(s.id), 'aria-label': 'Delete ' + s.name }, '✕')))
      : [h('p', { class: 'sub' }, 'No sites yet.')]));
  };
  Sites.onSitesChange(drawList); drawList();
  return h('div', {},
    h('p', { class: 'sub' }, 'When you take a photo inside a site’s circle, its name goes on the stamp.'),
    listEl,
    label('Add a site at my position'),
    nameEl,
    label('Radius'),
    seg(Sites.RADII.map((r) => [r, r + ' m']), () => radius, (v) => { radius = v; syncs.forEach((f) => f()); }),
    h('button', { class: 'ghost', onclick: () => {
      const f = effectiveFix();
      if (!f) { warn.textContent = 'Waiting for a position.'; warn.hidden = false; return; }
      if (!name.trim()) { warn.textContent = 'Give the site a name.'; warn.hidden = false; return; }
      warn.hidden = true; Sites.add(name, f.lat, f.lon, radius); name = ''; nameEl.value = '';
    } }, 'Add site here'),
    warn);
}

// ---- building the panel -------------------------------------------------------------------

let thumbBox, built = false, tab = 'look';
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
      label('Stamp position'),
      seg([[false, 'Bottom'], [true, 'Top']], () => S.stampTop, (v) => set({ stampTop: v })),
      toggle('Turn the stamp with the phone', 'autoRotate', 'Uses the motion sensor, even when the screen is locked to portrait'),
      (() => {
        const msg = h('p', { class: 'sub' }, '');
        const b = h('button', { class: 'ghost', onclick: async () => {
          msg.textContent = 'Checking…';
          const r = await startMotion();
          msg.textContent = { working: 'Motion sensor is working. Turn the phone to try it.', denied: 'Motion was refused. In Safari, close this tab, open the page again and tap Allow. Or check Settings → Safari → Motion & Orientation Access.', silent: 'Allowed, but this browser sends no motion data. Safari does; some other iPhone browsers do not.', none: 'This browser has no motion sensor.' }[r];
        } }, 'Check the motion sensor');
        return h('div', {}, b, msg);
      })(),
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


    card('Location & time',
      seg([[false, 'Automatic (GPS)'], [true, 'Manual']], () => S.manual, (v) => set({ manual: v })),
      (() => {
        const box = h('div', {},
          h('button', { class: 'primary', onclick: () => {
            const lat = parseFloat(S.mLat), lon = parseFloat(S.mLon);
            const f = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : st.fix;
            openPicker(f, (la, lo) => set({ mLat: la.toFixed(6), mLon: lo.toFixed(6), mAddress: '' }));
          } }, 'Choose on the map'),
          label('MGRS grid'), mgrsField(),
          label('Latitude'), textField('mLat', 'e.g. 14.58260', 14, 'change'),
          label('Longitude'), textField('mLon', 'e.g. 120.97675', 14, 'change'),
          h('button', { class: 'ghost', onclick: () => {
            const f = st.fix; if (f) set({ mLat: f.lat.toFixed(6), mLon: f.lon.toFixed(6) });
          } }, 'Use my current position'),
          label('Address (optional)'), textField('mAddress', 'Looked up from the position if empty', 120, 'change'),
          label('Date'), textField('mDate', '', 10, 'change', 'date'),
          label('Time'), textField('mTime', '', 5, 'change', 'time'),
          h('button', { class: 'ghost', onclick: () => {
            const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
            set({ mDate: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, mTime: `${p2(d.getHours())}:${p2(d.getMinutes())}` });
          } }, 'Set date and time to now'),
          h('p', { class: 'sub' }, 'Leave the date empty to use the clock. A manual location has no GPS accuracy or saved site.'));
        const warn = h('p', { class: 'warn' }, 'Enter a latitude from -90 to 90 and a longitude from -180 to 180.');
        box.append(warn);
        syncs.push(() => {
          box.hidden = !S.manual;
          const bad = S.manual && !(S.mLat.trim() && S.mLon.trim() && Math.abs(parseFloat(S.mLat)) <= 90 && Math.abs(parseFloat(S.mLon)) <= 180);
          warn.hidden = !bad;
        });
        return box;
      })()),

    card('Map style',
      (() => {
        const sel = h('select'); MAP_STYLES.forEach((m) => sel.append(h('option', { value: m.key }, m.label)));
        sel.addEventListener('change', () => set({ mapStyle: sel.value }));
        syncs.push(() => { sel.value = S.mapStyle; });
        return sel;
      })(),
      h('p', { class: 'sub' }, 'Used for the mini map on the stamp, the place picker and the photo map. The ◧ button on the maps opens this list too. Satellite and terrain may look better outdoors; the stamp always shows the map credit.')),

    card('Mini map',
      toggle('Show the mini map', 'showMap', 'Map pictures come from the map style above, for your area'),
      label('Position'),
      seg(MAP_POSITIONS, () => S.mapPos, (v) => set({ mapPos: v })),
      label('Shape'),
      seg([[false, 'Square'], [true, 'Round']], () => S.roundMap, (v) => set({ roundMap: v })),
      label('Scale (distance across the map)'),
      seg([[0, 'Standard'], [250, '250 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km'], [4000, '4 km']], () => S.mapScale, (v) => set({ mapScale: v }))),

    card('Address & coordinates',
      toggle('Show the address', 'showAddress'),
      toggle('Look up the street address', 'lookup', 'Sends your position to OpenStreetMap (Nominatim) to get it'),
      toggle('Show the coordinates', 'showCoords'),
      label('Coordinate format'),
      seg([['mgrs', 'MGRS'], ['latlong', 'Lat / Long']], () => S.coordStyle, (v) => set({ coordStyle: v }))),

    card('Saved sites', siteCard()),

    card('Map data',
      h('p', { class: 'sub' }, 'What leaves this phone: map pictures (your area) are loaded from the map style you chose (OpenStreetMap, OpenTopoMap, CyclOSM or Esri), and the address lookup and place search go to Nominatim. Both are optional and can be turned off above. Your photos and settings stay on this phone.')),

    card('Show on stamp',
      toggle('Badge / label', 'showBadge'),
      textField('badgeText', 'Badge text', 24),
      toggle('Date & time', 'showTime'),
      toggle('Altitude and accuracy', 'showReadings'),
      toggle('Compass direction', 'showCompass', 'Which way the camera faces, e.g. 123° SE. Degrees from magnetic north. Needs the motion permission.'),
      toggle('Compass dial on the camera screen', 'showDial', 'A small dial that turns as you turn. Not saved in the picture.'),
      toggle('Saved site name', 'showSite'),
      label('Note'), textField('note', 'A line of your own text', 80)),

    card('Formats',
      label('Date format'),
      (() => {
        const sel = h('select'); DATE_FORMATS.forEach((f) => sel.append(h('option', { value: f }, formatDate(f, new Date()))));
        sel.addEventListener('change', () => set({ dateFormat: sel.value }));
        syncs.push(() => { sel.value = S.dateFormat; });
        return sel;
      })()),

    card('Gallery',
      toggle('Keep a copy in the app gallery', 'keepCopy', 'Stored only on this phone, so the gallery and the photo map can show your pictures.'),
      (() => {
        const info = h('p', { class: 'sub' }, 'Counting…');
        const count = async () => { const all = await Store.all(); const mb = all.reduce((t, i) => t + i.blob.size, 0) / 1048576; info.textContent = `${all.length} in the gallery, about ${mb.toFixed(1)} MB.`; };
        Store.onStoreChange(() => { if (panelOpen()) count(); });
        count();
        return h('div', {}, info, h('button', { class: 'ghost', onclick: async () => {
          if (confirm('Delete every photo and video from the app gallery? Copies you saved to Photos are not touched.')) { await Store.clear(); count(); }
        } }, 'Delete all gallery copies'));
      })()),

    card('About',
      h('div', { class: 'about' },
        h('b', {}, 'GeoCapture'),
        h('span', {}, 'Geotagged photos and video with a stamp of where and when they were taken. Web version ' + VERSION + '.'),
        h('hr'),
        h('span', {}, 'Developed by ', h('b', {}, 'Joel Marinay')),
        h('span', {}, '© 2026 Joel Marinay. All rights reserved.'),
        h('hr'),
        h('small', {}, 'Map data © OpenStreetMap contributors, OpenTopoMap, CyclOSM and Esri, as shown on each map. Addresses by Nominatim. Photos, videos and settings stay on this phone.'))),

    h('button', { class: 'ghost', onclick: () => { if (confirm('Put every setting back to how it started?')) reset(); } }, 'Reset all stamp settings'),
  );
  // Group the cards into tabs
  const TABS = [['look', 'Look'], ['content', 'Content'], ['map', 'Map'], ['gallery', 'Gallery'], ['about', 'About']];
  const OF = { Templates: 'look', Customize: 'look', Colors: 'look', 'Show on stamp': 'content', Formats: 'content',
    'Location & time': 'map', 'Map style': 'map', 'Mini map': 'map', 'Address & coordinates': 'map', 'Saved sites': 'map', 'Map data': 'map', Gallery: 'gallery', About: 'about' };
  const cards = [...body.querySelectorAll('.card')];
  cards.forEach((c) => { c.dataset.tab = OF[c.querySelector('h4').textContent] || 'look'; });
  const bar = h('div', { class: 'tabBar' });
  const btns = TABS.map(([k, text]) => { const b = h('button', { onclick: () => showTab(k) }, text); bar.append(b); return [k, b]; });
  function showTab(k) {
    tab = k; body.scrollTop = 0;
    cards.forEach((c) => { c.hidden = c.dataset.tab !== k; });
    btns.forEach(([key, b]) => b.classList.toggle('on', key === k));
  }
  body.prepend(bar); showTab(tab);
  built = true;
}

// ---- the preview and thumbnails -----------------------------------------------------------

function paintThumbs() {
  const c = current();
  thumbButtons.forEach(([t, b]) => { b.querySelector('canvas')?.remove(); b.prepend(templateThumb(t, S, c.ctx, 170, 104, c.date)); });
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
  const now = current();
  drawStamp(c, buildModel(S, now.ctx, now.date), r.width, r.height);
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
