// The photo map: where your pictures were taken, on OpenStreetMap, with a date filter and sharing.
import * as Store from './store.js';
import { openViewer, shareItems } from './gallery.js';
import { formatDate } from './templates.js';
import { settings as S, set } from './settings.js';
import { styleOf } from './tiles.js';
import { openStyleMenu } from './stylemenu.js';
import { locate } from './search.js';

const $ = (id) => document.getElementById(id);
const TILE = 256, MIN_Z = 2, MAX_Z = 19, CELL = 64;
const view = { lat: 14.5826, lon: 120.97675, z: 3 };
const m = { items: [], shown: [], open: false, from: null, to: null, selected: null, clusters: [], bmp: new Map(), tiles: new Map(), toast: null };
let canvas, ctx, W = 0, H = 0, dpr = 1, raf = 0;

// ---- map maths ----------------------------------------------------------------------------
const worldSize = (z) => TILE * 2 ** z;
const toWorld = (lat, lon, z) => {
  const n = worldSize(z);
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n];
};
const fromWorld = (x, y, z) => {
  const n = worldSize(z);
  return [(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, (x / n) * 360 - 180];
};
function toScreen(lat, lon) {
  const [cx, cy] = toWorld(view.lat, view.lon, view.z), [x, y] = toWorld(lat, lon, view.z);
  return [W / 2 + x - cx, H / 2 + y - cy];
}
function zoomAt(newZ, sx, sy) {
  newZ = Math.min(Math.max(newZ, MIN_Z), MAX_Z);
  const [cx, cy] = toWorld(view.lat, view.lon, view.z);
  const [lat, lon] = fromWorld(cx + sx - W / 2, cy + sy - H / 2, view.z);   // the spot under the finger
  const [px, py] = toWorld(lat, lon, newZ);
  [view.lat, view.lon] = fromWorld(px - (sx - W / 2), py - (sy - H / 2), newZ);
  view.z = newZ;
  schedule();
}
function panBy(dx, dy) {
  const [cx, cy] = toWorld(view.lat, view.lon, view.z);
  [view.lat, view.lon] = fromWorld(cx - dx, cy - dy, view.z);
  view.lat = Math.max(-84, Math.min(84, view.lat));
  schedule();
}

// ---- tiles --------------------------------------------------------------------------------
function tile(z, x, y) {
  const sty = styleOf();
  return sty.layers.map((_, i) => tileLayer(sty, i, z, x, y)).filter(Boolean);
}
function tileLayer(sty, layer, z, x, y) {
  const n = 2 ** z;
  if (y < 0 || y >= n) return null;
  x = ((x % n) + n) % n;
  const key = `${sty.key}/${layer}/${z}/${x}/${y}`;
  let t = m.tiles.get(key);
  if (!t) {
    t = { img: new Image(), ok: false };
    t.img.crossOrigin = 'anonymous';
    t.img.onload = () => { t.ok = true; schedule(); };
    t.img.onerror = () => m.tiles.delete(key);
    t.img.src = sty.layers[layer](z, x, y);
    m.tiles.set(key, t);
    if (m.tiles.size > 400) m.tiles.delete(m.tiles.keys().next().value);
  }
  return t.ok ? t.img : null;
}

// ---- drawing ------------------------------------------------------------------------------
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

function draw() {
  if (!m.open || !W) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1b1f1e'; ctx.fillRect(0, 0, W, H);
  const tz = Math.min(Math.floor(view.z), styleOf().max), scale = 2 ** (view.z - tz), size = TILE * scale;
  const [cx, cy] = toWorld(view.lat, view.lon, view.z);
  const x0 = Math.floor((cx - W / 2) / size), x1 = Math.floor((cx + W / 2) / size);
  const y0 = Math.floor((cy - H / 2) / size), y1 = Math.floor((cy + H / 2) / size);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const dx = W / 2 + x * size - cx, dy = H / 2 + y * size - cy;
    for (const img of tile(tz, x, y)) ctx.drawImage(img, dx, dy, size + 0.5, size + 0.5);
  }
  drawPins();
  drawFound();
  ctx.font = '600 11px -apple-system, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  const attr = styleOf().attr, aw = Math.ceil(ctx.measureText(attr).width) + 8;
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(W - aw, H - 18, aw, 18);
  ctx.fillStyle = '#333'; ctx.fillText(attr, W - 4, H - 5);
}

/** Groups nearby photos into one pin per screen cell. */
function cluster() {
  const cells = new Map();
  for (const it of m.shown) {
    const [x, y] = toScreen(it.lat, it.lon);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    let c = cells.get(key);
    if (!c) { c = { sx: 0, sy: 0, items: [] }; cells.set(key, c); }
    c.sx += x; c.sy += y; c.items.push(it);
  }
  m.clusters = [...cells.values()].map((c) => ({ x: c.sx / c.items.length, y: c.sy / c.items.length, items: c.items.sort((a, b) => b.date - a.date) }));
}

function thumbOf(it) {
  if (!m.bmp.has(it.id)) {
    m.bmp.set(it.id, null);
    createImageBitmap(it.thumb || it.blob).then((b) => { m.bmp.set(it.id, b); schedule(); }).catch(() => {});
  }
  return m.bmp.get(it.id);
}

/** The placemark left by a search, with the name in a bubble. It stays until the user clears the search. */
function drawFound() {
  const f = m.found; if (!f) return;
  const [x, y] = toScreen(f.lat, f.lon);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#E5484D';
  ctx.beginPath(); ctx.arc(x, y - 30, 13, Math.PI * 0.8, Math.PI * 0.2); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 30, 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '600 12px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let t = f.label; const max = Math.min(W - 24, 260);
  while (t.length > 4 && ctx.measureText(t).width > max - 16) t = t.slice(0, -2);
  if (t !== f.label) t = t.trimEnd() + '…';
  const bw = Math.ceil(ctx.measureText(t).width) + 16;
  const bx = Math.max(8, Math.min(W - bw - 8, x - bw / 2)), by = y - 76;
  ctx.fillStyle = 'rgba(28,28,30,.92)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, 24, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(t, bx + bw / 2, by + 12.5);
}

function drawPins() {
  cluster();
  for (const c of m.clusters) {
    const sel = m.selected && c.items.some((i) => m.selected.includes(i));
    const r = 24;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.fillStyle = sel ? '#22D39F' : '#fff';
    ctx.beginPath(); ctx.arc(c.x, c.y, r + 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.clip();
    const b = thumbOf(c.items[0]);
    if (b) {
      const s = Math.max((2 * r) / b.width, (2 * r) / b.height);
      ctx.drawImage(b, c.x - (b.width * s) / 2, c.y - (b.height * s) / 2, b.width * s, b.height * s);
    } else { ctx.fillStyle = '#555'; ctx.fillRect(c.x - r, c.y - r, 2 * r, 2 * r); }
    ctx.restore();
    if (c.items.length > 1) {
      ctx.fillStyle = '#22D39F'; ctx.beginPath(); ctx.arc(c.x + 17, c.y - 17, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#000'; ctx.font = '700 12px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(c.items.length), c.x + 17, c.y - 16.5);
    }
  }
}

// ---- data, filter, fitting ----------------------------------------------------------------
const dayStart = (s) => (s ? new Date(s + 'T00:00:00').getTime() : null);
function applyFilter() {
  const from = dayStart(m.from), to = m.to ? dayStart(m.to) + 86400000 - 1 : null;
  m.shown = m.items.filter((i) => i.lat != null && (from == null || i.date >= from) && (to == null || i.date <= to));
  const withPos = m.items.filter((i) => i.lat != null).length;
  $('pmInfo').textContent = m.shown.length ? `${m.shown.length} ${m.shown.length === 1 ? 'photo' : 'photos'} on the map` :
    withPos ? 'No photos in these dates' : 'No photos with a position yet';
  $('pmSharePhotos').disabled = !m.shown.length;
  m.selected = null; showStrip(null);
  schedule();
}

function fit() {
  if (!m.shown.length) return;
  const lats = m.shown.map((i) => i.lat), lons = m.shown.map((i) => i.lon);
  const [minLat, maxLat, minLon, maxLon] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  view.lat = (minLat + maxLat) / 2; view.lon = (minLon + maxLon) / 2;
  const [x0, y1] = toWorld(minLat, minLon, 0), [x1, y0] = toWorld(maxLat, maxLon, 0);
  const dx = Math.max(x1 - x0, 1e-6), dy = Math.max(y1 - y0, 1e-6);
  const z = Math.log2(Math.min((W * 0.7) / dx, (H * 0.7) / dy) * 1);
  view.z = Math.max(MIN_Z, Math.min(16, Number.isFinite(z) ? z : 16));
  schedule();
}

function showStrip(items) {
  const strip = $('pmStrip');
  strip.hidden = !items;
  strip.replaceChildren();
  if (!items) return;
  for (const it of items) {
    const b = document.createElement('button'), img = document.createElement('img');
    img.src = URL.createObjectURL(it.thumb || it.blob); img.onload = () => URL.revokeObjectURL(img.src);
    b.append(img); b.onclick = () => openViewer(items, items.indexOf(it));
    strip.append(b);
  }
}

// ---- input --------------------------------------------------------------------------------
function bindInput() {
  const ptrs = new Map();
  let start = null, pinch = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    start = { x: e.offsetX, y: e.offsetY, t: performance.now(), moved: false };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.z }; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX; p.y = e.offsetY;
    if (start && Math.hypot(e.offsetX - start.x, e.offsetY - start.y) > 6) start.moved = true;
    if (ptrs.size === 2 && pinch) {
      const [a, b] = [...ptrs.values()];
      zoomAt(pinch.z + Math.log2(Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (ptrs.size === 1) panBy(dx, dy);
  });
  const up = (e) => {
    const wasTap = start && !start.moved && performance.now() - start.t < 500 && ptrs.size === 1;
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
    if (wasTap) tap(e.offsetX, e.offsetY);
    if (!ptrs.size) start = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(view.z - e.deltaY / 300, e.offsetX, e.offsetY); }, { passive: false });
}

function tap(x, y) {
  const hit = m.clusters.find((c) => Math.hypot(c.x - x, c.y - y) <= 28);
  if (!hit) { m.selected = null; showStrip(null); schedule(); return; }
  m.selected = hit.items; showStrip(hit.items); schedule();
}

function resize() {
  const r = canvas.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  W = Math.round(r.width); H = Math.round(r.height);
  canvas.width = W * dpr; canvas.height = H * dpr;
  schedule();
}

const iso = (d) => formatDate('yyyy-MM-dd', d);
function setRange(days) {
  document.querySelectorAll('#pmChips button').forEach((b) => b.classList.toggle('on', +b.dataset.d === days));
  if (days === 0) { m.from = m.to = null; }
  else { m.to = iso(new Date()); m.from = iso(new Date(Date.now() - (days === 1 ? 0 : days) * 86400000)); }
  $('pmFrom').value = m.from || ''; $('pmTo').value = m.to || '';
}

async function load(thenFit = true) {
  m.items = await Store.all();
  applyFilter();
  if (thenFit) fit();
}

export async function openPhotoMap(focus = null) {
  m.open = true; $('photoMap').hidden = false;
  setRange(0);
  await new Promise((r) => requestAnimationFrame(r));
  resize();
  await load(!focus);
  if (focus && focus.lat != null) {
    view.lat = focus.lat; view.lon = focus.lon; view.z = 17;
    const near = m.shown.filter((i) => Math.abs(i.lat - focus.lat) < 1e-4 && Math.abs(i.lon - focus.lon) < 1e-4);
    m.selected = near; showStrip(near.length ? near : null);
    schedule();
  }
}

export function initPhotoMap({ toast }) {
  m.toast = toast;
  canvas = $('pmCanvas'); ctx = canvas.getContext('2d');
  bindInput();
  addEventListener('resize', () => { if (m.open) resize(); });
  $('mapBtn').onclick = () => openPhotoMap();
  $('pmClose').onclick = () => { m.open = false; $('photoMap').hidden = true; showStrip(null); };
  const go = async () => {
    const q = $('pmQuery').value.trim(); if (!q) return;
    $('pmInfo').textContent = 'Searching…';
    const r = await locate(q);
    if (!r.ok) { $('pmInfo').textContent = r.error; return; }
    view.lat = r.lat; view.lon = r.lon; view.z = Math.max(view.z, r.zoom || 14); $('pmInfo').textContent = r.label;
    m.found = { lat: r.lat, lon: r.lon, label: r.label }; $('pmClear').hidden = false; schedule();
  };
  const clear = () => { m.found = null; $('pmQuery').value = ''; $('pmClear').hidden = true; applyFilter(); };
  $('pmClear').onclick = clear;
  $('pmGo').onclick = go; $('pmQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('pmStyle').onclick = (e) => { e.stopPropagation(); openStyleMenu($('pmStyle'), (s) => { applyFilter(); schedule(); $('pmInfo').textContent = 'Map: ' + s.label; }); };
  $('pmIn').onclick = () => zoomAt(view.z + 1, W / 2, H / 2);
  $('pmOut').onclick = () => zoomAt(view.z - 1, W / 2, H / 2);
  document.querySelectorAll('#pmChips button').forEach((b) => { b.onclick = () => { setRange(+b.dataset.d); applyFilter(); fit(); }; });
  const custom = () => {
    document.querySelectorAll('#pmChips button').forEach((b) => b.classList.remove('on'));
    m.from = $('pmFrom').value || null; m.to = $('pmTo').value || null; applyFilter(); fit();
  };
  $('pmFrom').onchange = custom; $('pmTo').onchange = custom;
  $('pmSharePhotos').onclick = () => shareItems(m.shown, toast);
  $('pmShareMap').onclick = async () => {
    draw();
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return toast('Could not share the map');
    shareItems([{ blob, name: 'GeoCapture_map.png' }], toast);
  };
  Store.onStoreChange(() => { if (m.open) load(false); });
}
