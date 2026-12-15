// The app's gallery: photos and videos you took or imported here, by day, with search, a viewer, sharing and delete.
import * as Store from './store.js';
import { settings as S } from './settings.js';
import { coordinateText } from './mgrs.js';
import { formatDate } from './templates.js';

const $ = (id) => document.getElementById(id);
const g = { items: [], filter: 'all', q: '', select: false, selected: new Set(), urls: new Map(), open: false };
const v = { list: [], i: 0, url: null };
let hooks = {};

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const dayKey = (ms) => formatDate('yyyyMMdd', new Date(ms));
function dayLabel(ms) {
  const d = new Date(ms), today = new Date(), yest = new Date(Date.now() - 86400000);
  if (dayKey(ms) === formatDate('yyyyMMdd', today)) return 'Today';
  if (dayKey(ms) === formatDate('yyyyMMdd', yest)) return 'Yesterday';
  return formatDate('EEEE, MMM d, yyyy', d);
}
const searchText = (i) => [i.name, i.address, i.site, formatDate('EEEE MMMM d yyyy', new Date(i.date)), formatDate('MMM d yyyy yyyy-MM-dd yyyy/MM/dd', new Date(i.date))].filter(Boolean).join(' ').toLowerCase();
const sizeText = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

/** Shares files through the phone's share sheet (Save Image / Save Video), or downloads them where that is not possible. */
export async function shareItems(items, toast) {
  const files = items.map((i) => new File([i.blob], i.name, { type: i.blob.type }));
  try {
    if (navigator.canShare && navigator.canShare({ files })) await navigator.share({ files });
    else {
      files.forEach((f, n) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }, n * 300));
      toast?.('Saved to your downloads');
    }
  } catch (err) { if (err.name !== 'AbortError') toast?.('Could not share'); }
}

// ---- the grid -----------------------------------------------------------------------------

const visible = () => g.items.filter((i) => (g.filter === 'all' || i.kind === g.filter) && (!g.q || searchText(i).includes(g.q)));

function revokeUrls() { g.urls.forEach((u) => URL.revokeObjectURL(u)); g.urls.clear(); }
function thumbUrl(i) {
  if (!g.urls.has(i.id)) g.urls.set(i.id, URL.createObjectURL(i.thumb || i.blob));
  return g.urls.get(i.id);
}

function render() {
  revokeUrls();
  const list = visible(), body = $('galBody');
  body.classList.toggle('selecting', g.select);
  body.replaceChildren();
  $('galTitle').textContent = g.items.length ? `Gallery · ${g.items.length}` : 'Gallery';
  if (!list.length) {
    const e = document.createElement('p'); e.className = 'empty';
    e.textContent = g.items.length ? 'Nothing matches.' : 'Photos and videos you take or import here show up in this gallery.';
    body.append(e);
  }
  let day = null, grid = null;
  for (const item of list) {
    const k = dayKey(item.date);
    if (k !== day) {
      day = k;
      const h = document.createElement('div'); h.className = 'galDay'; h.textContent = dayLabel(item.date);
      grid = document.createElement('div'); grid.className = 'galGrid';
      body.append(h, grid);
    }
    const b = document.createElement('button');
    b.className = 'galItem' + (g.selected.has(item.id) ? ' sel' : '');
    b.innerHTML = `<img alt=""><span class="tick"></span>${item.kind === 'video' ? `<span class="dur">▶ ${mmss(item.duration || 0)}</span>` : ''}`;
    b.querySelector('img').src = thumbUrl(item);
    b.onclick = () => (g.select ? toggle(item.id) : openViewer(list, list.indexOf(item)));
    grid.append(b);
  }
  updateBar();
}

function toggle(id) {
  if (g.selected.has(id)) g.selected.delete(id); else g.selected.add(id);
  render();
}
function updateBar() {
  $('galBar').hidden = !g.select;
  $('galCount').textContent = `${g.selected.size} selected`;
  $('galShare').disabled = $('galDelete').disabled = !g.selected.size;
  $('galSelect').textContent = g.select ? 'Cancel' : 'Select';
}
function setSelect(on) { g.select = on; g.selected.clear(); render(); }

async function load() { g.items = await Store.all(); if (g.open) render(); }

export function openGallery() { g.open = true; $('gallery').hidden = false; load(); }
function closeGallery() { g.open = false; $('gallery').hidden = true; setSelect(false); revokeUrls(); }

// ---- the viewer ---------------------------------------------------------------------------

function details(i) {
  const lines = [`<b>${formatDate('EEE, MMM d yyyy HH:mm', new Date(i.date))}</b>`];
  if (i.site) lines.push(`Site: ${esc(i.site)}`);
  if (i.address) lines.push(esc(i.address).replace(/\n/g, '<br>'));
  if (i.lat != null) lines.push(esc(coordinateText(i.lat, i.lon, S.coordStyle)));
  if (i.alt != null) lines.push(`Altitude ${Math.round(i.alt)} m`);
  lines.push(`${i.kind === 'video' ? 'Video ' + mmss(i.duration || 0) + ' · ' : ''}${i.w}×${i.h} · ${sizeText(i.blob.size)}`);
  return lines.join('<br>');
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function showViewed() {
  const i = v.list[v.i];
  if (!i) return closeViewer();
  if (v.url) URL.revokeObjectURL(v.url);
  v.url = URL.createObjectURL(i.blob);
  const media = $('viewMedia');
  media.replaceChildren();
  const el = document.createElement(i.kind === 'video' ? 'video' : 'img');
  el.src = v.url;
  if (i.kind === 'video') { el.controls = true; el.playsInline = true; } else el.alt = i.name;
  media.append(el);
  $('viewIndex').textContent = `${v.i + 1} / ${v.list.length}`;
  $('viewInfo').innerHTML = details(i);
  $('viewPrev').disabled = v.i === 0; $('viewNext').disabled = v.i === v.list.length - 1;
  $('viewMapBtn').disabled = i.lat == null;
}
export function openViewer(list, index) { v.list = list; v.i = index; $('viewer').hidden = false; showViewed(); }
function closeViewer() {
  $('viewer').hidden = true;
  $('viewMedia').querySelector('video')?.pause();
  $('viewMedia').replaceChildren();
  if (v.url) { URL.revokeObjectURL(v.url); v.url = null; }
}

export function initGallery({ toast, showOnMap }) {
  hooks = { toast, showOnMap };
  $('galBtn').onclick = openGallery;
  $('galClose').onclick = closeGallery;
  $('galSelect').onclick = () => setSelect(!g.select);
  $('galSearch').oninput = (e) => { g.q = e.target.value.trim().toLowerCase(); render(); };
  document.querySelectorAll('#galFilter button').forEach((b) => {
    b.onclick = () => {
      g.filter = b.dataset.f;
      document.querySelectorAll('#galFilter button').forEach((x) => x.classList.toggle('on', x === b));
      render();
    };
  });
  $('galShare').onclick = () => shareItems(g.items.filter((i) => g.selected.has(i.id)), toast);
  $('galDelete').onclick = async () => {
    const n = g.selected.size;
    if (!n || !confirm(`Delete ${n} ${n === 1 ? 'item' : 'items'} from the app gallery? Copies you saved to Photos are not touched.`)) return;
    for (const id of g.selected) await Store.remove(id);
    setSelect(false);
  };
  $('viewClose').onclick = closeViewer;
  $('viewPrev').onclick = () => { if (v.i > 0) { v.i--; showViewed(); } };
  $('viewNext').onclick = () => { if (v.i < v.list.length - 1) { v.i++; showViewed(); } };
  $('viewShare').onclick = () => shareItems([v.list[v.i]], toast);
  $('viewMapBtn').onclick = () => { const i = v.list[v.i]; closeViewer(); closeGallery(); showOnMap(i); };
  $('viewDelete').onclick = async () => {
    const i = v.list[v.i];
    if (!confirm('Delete this from the app gallery? A copy you saved to Photos is not touched.')) return;
    await Store.remove(i.id);
    v.list.splice(v.i, 1);
    if (v.i >= v.list.length) v.i = v.list.length - 1;
    showViewed();
  };
  Store.onStoreChange(() => { if (g.open) load(); });
}
