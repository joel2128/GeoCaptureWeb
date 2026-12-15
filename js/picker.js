// A map to choose the manual location on: move the map so the pin is over the place, then tap "Use this place".
const $ = (id) => document.getElementById(id);
const TILE = 256, MIN_Z = 2, MAX_Z = 19;
const view = { lat: 14.5826, lon: 120.97675, z: 15 };
const tiles = new Map();
let canvas, ctx, W = 0, H = 0, dpr = 1, raf = 0, done = null, open = false;

const world = (z) => TILE * 2 ** z;
const toWorld = (lat, lon, z) => [((lon + 180) / 360) * world(z), ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * world(z)];
const fromWorld = (x, y, z) => [(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world(z)))) * 180) / Math.PI, (x / world(z)) * 360 - 180];
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

function tile(z, x, y) {
  const n = 2 ** z;
  if (y < 0 || y >= n) return null;
  x = ((x % n) + n) % n;
  const key = `${z}/${x}/${y}`;
  let t = tiles.get(key);
  if (!t) {
    t = { img: new Image(), ok: false };
    t.img.onload = () => { t.ok = true; schedule(); };
    t.img.onerror = () => tiles.delete(key);
    t.img.src = `https://tile.openstreetmap.org/${key}.png`;
    tiles.set(key, t);
    if (tiles.size > 300) tiles.delete(tiles.keys().next().value);
  }
  return t.ok ? t.img : null;
}

function draw() {
  if (!open || !W) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1b1f1e'; ctx.fillRect(0, 0, W, H);
  const tz = Math.min(Math.floor(view.z), 18), size = TILE * 2 ** (view.z - tz);
  const [cx, cy] = toWorld(view.lat, view.lon, view.z);
  for (let x = Math.floor((cx - W / 2) / size); x <= Math.floor((cx + W / 2) / size); x++)
    for (let y = Math.floor((cy - H / 2) / size); y <= Math.floor((cy + H / 2) / size); y++) {
      const img = tile(tz, x, y);
      if (img) ctx.drawImage(img, W / 2 + x * size - cx, H / 2 + y * size - cy, size + 0.5, size + 0.5);
    }
  // the pin: its tip is the chosen place (the middle of the map)
  const px = W / 2, py = H / 2;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#e53935'; ctx.beginPath();
  ctx.arc(px, py - 30, 14, Math.PI * 0.8, Math.PI * 0.2); ctx.lineTo(px, py); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py - 30, 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '600 11px -apple-system, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(W - 128, H - 18, 128, 18);
  ctx.fillStyle = '#333'; ctx.fillText('© OpenStreetMap contributors', W - 4, H - 5);
  $('pkText').textContent = `${view.lat.toFixed(6)}, ${view.lon.toFixed(6)}`;
}

function resize() {
  const r = canvas.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1; W = r.width; H = r.height;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  schedule();
}
function panBy(dx, dy) {
  const [cx, cy] = toWorld(view.lat, view.lon, view.z);
  [view.lat, view.lon] = fromWorld(cx - dx, cy - dy, view.z);
  view.lat = Math.max(-84, Math.min(84, view.lat)); schedule();
}
function zoomTo(z) { view.z = Math.min(Math.max(z, MIN_Z), MAX_Z); schedule(); }

function bind() {
  const pts = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) panBy(e.clientX - p[0], e.clientY - p[1]);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomTo(view.z + Math.log2(d / pinch)); pinch = d;
    }
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(view.z - Math.sign(e.deltaY) * 0.5); }, { passive: false });
}

async function search() {
  const q = $('pkQuery').value.trim(); if (!q) return;
  $('pkInfo').textContent = 'Searching…';
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q));
    const j = await r.json();
    if (!j.length) { $('pkInfo').textContent = 'Nothing found'; return; }
    view.lat = +j[0].lat; view.lon = +j[0].lon; view.z = Math.max(view.z, 15); $('pkInfo').textContent = j[0].display_name; schedule();
  } catch { $('pkInfo').textContent = 'Search needs the internet'; }
}

/** start: {lat, lon} or null. onPick(lat, lon, address|null) is called when the user confirms. */
export async function openPicker(start, onPick) {
  done = onPick; open = true; $('picker').hidden = false;
  if (start) { view.lat = start.lat; view.lon = start.lon; view.z = 16; }
  $('pkInfo').textContent = 'Move the map so the pin is on the place';
  await new Promise((r) => requestAnimationFrame(r));
  resize();
}

export function initPicker({ getFix }) {
  canvas = $('pkCanvas'); ctx = canvas.getContext('2d');
  bind();
  addEventListener('resize', () => { if (open) resize(); });
  const close = () => { open = false; $('picker').hidden = true; };
  $('pkClose').onclick = close;
  $('pkIn').onclick = () => zoomTo(Math.round(view.z) + 1);
  $('pkOut').onclick = () => zoomTo(Math.round(view.z) - 1);
  $('pkSearch').onclick = search;
  $('pkQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
  $('pkHere').onclick = () => { const f = getFix(); if (f) { view.lat = f.lat; view.lon = f.lon; view.z = 17; schedule(); } else $('pkInfo').textContent = 'No GPS position yet'; };
  $('pkUse').onclick = () => { const cb = done; close(); cb && cb(view.lat, view.lon); };
}
