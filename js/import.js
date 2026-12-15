// Import a photo and put the stamp on it. Takes the position and date from the photo itself when it has them.
import { settings as S, onChange } from './settings.js';
import { buildModel } from './model.js';
import { drawStamp, wantsWideMap } from './stamp.js';
import { readExif, addExif } from './exif.js';
import { mapPicture, lookupAddress } from './geo.js';
import * as Sites from './sites.js';
import { current } from './source.js';

const $ = (id) => document.getElementById(id);
const MAX_PIXELS = 16_000_000;   // Safari cannot draw bigger pictures than this
let imp = null;

export function initImport({ showReview, fileName, toast, keep }) {
  $('importBtn').onclick = () => $('importFile').click();
  $('importFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await open(file, toast);
  };
  $('importCancel').onclick = close;
  $('importSave').onclick = () => save(showReview, fileName, toast, keep);
  document.querySelectorAll('#importSrc button').forEach((b) => {
    b.onclick = () => { if (imp) { imp.source = b.dataset.s; prepare(); } };
  });
  onChange(() => { if (imp) render(); });
}

function close() { $('import').hidden = true; imp?.bmp.close?.(); imp = null; }

async function open(file, toast) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { return toast('Could not open that photo'); }
  const meta = readExif(new Uint8Array(await file.arrayBuffer()));
  const k = Math.min(1, Math.sqrt(MAX_PIXELS / (bmp.width * bmp.height)));
  imp = {
    bmp, W: Math.round(bmp.width * k), H: Math.round(bmp.height * k), meta, file, gen: 0,
    source: meta.lat != null ? 'photo' : 'current', ctx: null, date: new Date(),
  };
  $('import').hidden = false;
  prepare();
}

/** Decides where the position and time come from and loads the address and map for them. */
function prepare() {
  const gen = ++imp.gen;
  if (imp.source === 'photo') {
    const m = imp.meta, date = m.date || new Date(imp.file.lastModified || Date.now());
    const fix = m.lat != null ? { lat: m.lat, lon: m.lon, alt: m.alt ?? null, acc: null, time: date } : null;
    imp.ctx = { fix, address: null, map: null, mapWide: null, site: fix ? Sites.at(fix.lat, fix.lon)?.name ?? null : null };
    imp.date = date;
  } else {
    const c = current();
    imp.ctx = { ...c.ctx };
    imp.date = c.date;
  }
  document.querySelectorAll('#importSrc button').forEach((b) => b.classList.toggle('on', b.dataset.s === imp.source));
  const m = imp.meta;
  $('importInfo').textContent = imp.source === 'photo'
    ? (m.lat != null ? 'Position and date come from the photo.' : m.date ? 'This photo has a date but no GPS position.' : 'This photo has no GPS position or date.')
    : (imp.ctx.fix ? 'Using your current position and time.' : 'Waiting for GPS. Your current position is not known yet.');
  render();
  fetchData(gen);
}

async function fetchData(gen) {
  const c = imp.ctx, f = c.fix;
  if (!f || imp.source !== 'photo') { await fetchMaps(gen); return; }
  if (S.lookup && !c.address) { const a = await lookupAddress(f.lat, f.lon); if (gen === imp.gen && a) { c.address = a; render(); } }
  await fetchMaps(gen);
}

async function fetchMaps(gen) {
  const c = imp.ctx, f = c.fix;
  if (!f || !S.showMap) return;
  if (!c.map) { const p = await mapPicture(f.lat, f.lon); if (gen === imp.gen && p) { c.map = p; render(); } }
  if (gen === imp.gen && !c.mapWide && wantsWideMap(buildModel(S, c, imp.date))) {
    const p = await mapPicture(f.lat, f.lon, 1128, 240); if (gen === imp.gen && p) { c.mapWide = p; render(); }
  }
}

function paint(ctx, w, h) {
  ctx.drawImage(imp.bmp, 0, 0, w, h);
  drawStamp(ctx, buildModel(S, imp.ctx, imp.date), w, h);
}

function render() {
  if (!imp || $('import').hidden) return;
  const pw = Math.min(imp.W, 1000), ph = Math.round((pw * imp.H) / imp.W);
  const canvas = $('importCanvas');
  canvas.width = pw; canvas.height = ph;
  paint(canvas.getContext('2d'), pw, ph);
  // a template that needs the wide map may have just been chosen
  if (imp.ctx.fix && S.showMap && !imp.ctx.mapWide && wantsWideMap(buildModel(S, imp.ctx, imp.date))) fetchMaps(imp.gen);
}

async function save(showReview, fileName, toast, keep) {
  if (!imp) return;
  const canvas = document.createElement('canvas');
  canvas.width = imp.W; canvas.height = imp.H;
  paint(canvas.getContext('2d'), imp.W, imp.H);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) return toast('Could not make the picture');
  const f = imp.ctx.fix, date = imp.date;
  const bytes = addExif(new Uint8Array(await blob.arrayBuffer()), { date, lat: f?.lat, lon: f?.lon, alt: f?.alt, fix: date });
  const out = new Blob([bytes], { type: 'image/jpeg' });
  if (S.keepCopy) keep({ kind: 'photo', blob: out, name: fileName(date), date, canvas, w: imp.W, h: imp.H, c: { ctx: imp.ctx, date } });
  canvas.width = canvas.height = 0;     // the thumbnail is already taken; free the memory
  close();
  showReview(out, fileName(date));
}
