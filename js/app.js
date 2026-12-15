import { timestampText } from './mgrs.js';
import { addExif } from './exif.js';
import { drawStamp, drawLive, stampHeight, wantsWideMap, toUpright } from './stamp.js';
import { mapPicture, lookupAddress, metres } from './geo.js';
import { settings as S, set, onChange } from './settings.js';
import { buildModel } from './model.js';
import { st, VERSION } from './state.js';
import { TEMPLATES, templateSettings } from './templates.js';
import { templateThumb } from './thumbs.js';
import { openPanel, repaintPanel } from './panel.js';
import * as Sites from './sites.js';
import { initImport } from './import.js';
import { Recorder, cropFor, extensionFor, isLandscape } from './record.js';
import * as Store from './store.js';
import { makeThumb } from './store.js';
import { initGallery } from './gallery.js';
import { getTilt, onTilt, startMotion } from './orient.js';
import { compassHeading, compassText } from './model.js';
import { initPicker } from './picker.js';
import { initPhotoMap, openPhotoMap } from './photomap.js';
import { current, manualFix, effectiveFix } from './source.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), viewport = $('viewport'), stampCanvas = $('stamp');
const cam = { stream: null, facing: 'environment', lens: 'main', ultraId: null, hwMin: null, zoom: 1, blob: null, name: '', mode: 'photo' };

// For testing in a desktop browser: ?demo=14.5826,120.97675 pretends to be at that place.
const demo = new URLSearchParams(location.search).get('demo');

const model = (now) => { const c = current(now); return buildModel(S, c.ctx, c.date); };

// ---------- location, map and address ----------
let mapFix = null, mapBusy = false, addrFix = null, addrTime = 0, addrBusy = false;
let geoGen = 0;   // bumped when the position source changes, so answers for the old position are dropped

function updateChip() {
  if (manualFix()) { $('gpsDot').className = 'ok'; $('gpsText').textContent = 'Manual location'; return; }
  const f = st.fix;
  if (!f) return;
  const ok = f.acc <= 50;
  $('gpsDot').className = ok ? 'ok' : 'weak';
  $('gpsText').textContent = `${ok ? 'GPS locked' : 'GPS weak'} · ±${Math.round(f.acc)} m`;
}
function updateSite() { const f = st.fix; st.site = f ? Sites.at(f.lat, f.lon)?.name ?? null : null; }

function onFix(lat, lon, acc, alt) {
  st.fix = { lat, lon, acc, alt: Number.isFinite(alt) ? alt : null, time: new Date() };
  updateChip(); updateSite(); ensureMaps(); ensureAddress(); redraw();
}

async function ensureMaps() {
  const f = effectiveFix();
  if (!f || !S.showMap || mapBusy) return;
  const moved = !mapFix || metres(mapFix, f) > 25;
  const wide = wantsWideMap(model());
  const needSquare = moved || !st.map, needWide = wide && (moved || !st.mapWide);
  if (!needSquare && !needWide) return;
  mapBusy = true;
  const gen = geoGen;
  let ok = true;
  try {
    let square = st.map, wideMap = st.mapWide;
    if (needSquare) { const p = await mapPicture(f.lat, f.lon); if (p) square = p; else ok = false; }
    if (needWide) { const p = await mapPicture(f.lat, f.lon, 1128, 240); if (p) wideMap = p; else ok = false; }
    else if (moved) wideMap = null;
    if (gen === geoGen) { st.map = square; st.mapWide = wideMap; if (ok) mapFix = f; }
  } finally {
    mapBusy = false; redraw(); repaintPanel(); refreshStrip();
    if (gen !== geoGen) ensureMaps();
  }
}

async function ensureAddress() {
  const f = effectiveFix();
  if (!f || addrBusy || !S.lookup) return;
  if (addrFix && metres(addrFix, f) <= 30 && Date.now() - addrTime < 60000) return;
  addrBusy = true; addrFix = f; addrTime = Date.now();
  const gen = geoGen;
  try { const a = await lookupAddress(f.lat, f.lon); if (a && gen === geoGen) st.address = a; }
  finally {
    addrBusy = false; redraw(); repaintPanel();
    if (gen !== geoGen) { addrFix = null; ensureAddress(); }
  }
}

function startLocation() {
  if (demo) { const [lat, lon] = demo.split(',').map(Number); onFix(lat, lon, 5, 12); return; }
  if (!('geolocation' in navigator)) { $('gpsText').textContent = 'No GPS on this device'; return; }
  navigator.geolocation.watchPosition(
    (p) => onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.altitude),
    (e) => { $('gpsDot').className = ''; $('gpsText').textContent = e.code === 1 ? 'Location is off' : 'Finding GPS…'; },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}

// ---------- the live stamp ----------
const tiltNow = () => (S.autoRotate ? getTilt() : 0);
function redraw() { drawLive(stampCanvas, model(), viewport.clientWidth, viewport.clientHeight, tiltNow()); }
onTilt(() => { redraw(); rec.invalidate(); });
// iPhone only allows the motion sensor after a tap
let motionAsked = false;
const askMotion = async () => {
  if (!S.autoRotate) return;
  const r = await startMotion();     // called straight from the tap, as iPhone requires
  if (r === 'working') { document.removeEventListener('click', askMotion, true); return; }
  if (!motionAsked) { motionAsked = true; toast(r === 'denied' ? 'Motion is off. Settings → Stamp → Turn the stamp with the phone' : 'This browser gives no motion data. Try Safari.'); }
};
document.addEventListener('click', askMotion, true);
setInterval(() => { redraw(); if (!$('strip').hidden) refreshStrip(); }, 1000);
addEventListener('resize', redraw);
onChange((patch) => {
  if (['manual', 'mLat', 'mLon'].some((k) => k in patch)) {
    geoGen++; mapFix = null; addrFix = null; st.address = null; st.map = null; st.mapWide = null; updateChip();
  }
  if ('mapStyle' in patch || 'mapScale' in patch) { mapFix = null; st.map = null; st.mapWide = null; }
  if ('lookup' in patch && !S.lookup) st.address = null;
  ensureAddress(); ensureMaps(); redraw(); refreshStrip();
});
Sites.onSitesChange(() => { updateSite(); redraw(); refreshStrip(); });

// ---------- quick templates ----------
const stripButtons = [];
TEMPLATES.forEach((t) => {
  const b = document.createElement('button');
  b.className = 'tpl';
  b.innerHTML = `<span>${t.label}</span>`;
  b.onclick = () => set(templateSettings(t));
  $('stripList').appendChild(b); stripButtons.push([t, b]);
});
function refreshStrip() {
  if ($('strip').hidden) return;
  const c = current();
  stripButtons.forEach(([t, b]) => {
    b.classList.toggle('on', S.template === t.key);
    b.querySelector('canvas')?.remove();
    b.prepend(templateThumb(t, S, c.ctx, 160, 92, c.date, true));
  });
}
function showStrip(show) {
  $('strip').hidden = !show; $('zoomRow').hidden = show;
  if (show) { refreshStrip(); stripButtons.find(([, b]) => b.classList.contains('on'))?.[1].scrollIntoView({ inline: 'center', block: 'nearest' }); }
}
$('tplBtn').onclick = () => showStrip($('strip').hidden);
$('stripDone').onclick = () => showStrip(false);
$('settingsBtn').onclick = () => { showStrip(false); openPanel(); };
// Tapping the stamp opens the quick templates, like on Android
viewport.addEventListener('click', (e) => {
  const r = viewport.getBoundingClientRect();
  const p = toUpright(e.clientX - r.left, e.clientY - r.top, r.width, r.height, tiltNow());
  const h = stampHeight(model(), p.fw, p.fh);
  if (S.stampTop ? p.y <= h : p.y >= p.fh - h) showStrip(true);
});

// ---------- camera ----------
async function startCamera() {
  stopCamera();
  const size = { width: { ideal: 4032 }, height: { ideal: 3024 } };
  const wantUltra = cam.lens === 'ultra' && cam.ultraId && cam.facing === 'environment';
  try {
    try {
      cam.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: wantUltra ? { deviceId: { exact: cam.ultraId }, ...size } : { facingMode: { ideal: cam.facing }, ...size },
      });
    } catch (e) {
      if (!wantUltra) throw e;
      cam.lens = 'main';    // the wide lens would not open: use the normal one
      cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: cam.facing }, ...size } });
    }
  } catch (err) { showGate(err); return; }
  $('gate').hidden = true;
  st.facing = cam.facing;
  video.srcObject = cam.stream;
  await video.play().catch(() => {});
  await findLenses();
  applyZoom(cam.lens === 'ultra' ? 0.5 : cam.zoom);
}

/** Looks for a 0.5x lens. Labels are only available once the camera is allowed. */
async function findLenses() {
  cam.hwMin = null;
  if (cam.facing !== 'environment') { cam.ultraId = null; buildZoomRow(); return; }
  try {
    const track = cam.stream.getVideoTracks()[0];
    const z = track.getCapabilities?.().zoom;                     // Android: one camera that can zoom out
    if (z && z.min < 0.99) cam.hwMin = z.min;
    if (cam.lens !== 'ultra') {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      cam.ultraId = devs.find((d) => /ultra/i.test(d.label) && !/front|user/i.test(d.label))?.deviceId || null;
    }
  } catch { /* no extra lens */ }
  buildZoomRow();
}
const hasUltra = () => cam.facing === 'environment' && (!!cam.ultraId || cam.hwMin != null);
async function useLens(lens) {
  if (rec.active) { toast('Stop recording to change the lens'); return false; }
  cam.lens = lens; await startCamera(); return true;
}
function stopCamera() { cam.stream?.getTracks().forEach((t) => t.stop()); cam.stream = null; }

function showGate(err) {
  const blocked = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
  const none = err && err.name === 'NotFoundError';
  $('gateTitle').textContent = blocked ? 'Camera access is off' : none ? 'No camera found' : 'Camera is not available';
  $('gateText').textContent = blocked
    ? 'Allow the camera for this site in your browser settings, then tap the button.'
    : none ? 'This device has no camera.' : 'Close other apps that use the camera, then try again.';
  $('gate').hidden = false;
}
$('gateBtn').onclick = startCamera;
$('flip').onclick = () => { cam.facing = cam.facing === 'environment' ? 'user' : 'environment'; cam.lens = 'main'; cam.zoom = 1; startCamera(); };

// Zoom is digital: the picture is cropped, because Safari gives websites no real zoom control.
let shownZoom = 1;
function applyZoom(z) {
  if (z < 1 && hasUltra()) {
    // 0.5x: the ultra-wide lens (iPhone) or the camera's own zoom-out (Android)
    if (cam.ultraId && cam.lens !== 'ultra') { useLens('ultra'); return; }
    cam.zoom = 1; shownZoom = 0.5;
    if (cam.hwMin != null) cam.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: Math.max(cam.hwMin, 0.5) }] }).catch(() => {});
  } else {
    z = Math.min(Math.max(z, 1), 8);
    if (cam.lens === 'ultra') { useLens('main').then((ok) => ok && applyZoom(z)); return; }
    if (cam.hwMin != null) cam.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: 1 }] }).catch(() => {});
    cam.zoom = z; shownZoom = z;
  }
  video.style.transform = `scale(${cam.zoom * (cam.facing === 'user' ? -1 : 1)}, ${cam.zoom})`;
  document.querySelectorAll('#zoomRow button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.z - shownZoom) < 0.05));
}
function buildZoomRow() {
  $('zoomRow').replaceChildren();
  [...(hasUltra() ? [0.5] : []), 1, 2, 5].forEach((z) => {
    const b = document.createElement('button');
    b.dataset.z = z; b.textContent = z + 'x'; b.onclick = () => applyZoom(z);
    $('zoomRow').appendChild(b);
  });
  document.querySelectorAll('#zoomRow button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.z - shownZoom) < 0.05));
}
buildZoomRow();
let pinch = null, hintTimer;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
viewport.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: cam.zoom }; }, { passive: true });
viewport.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2) {
    applyZoom(Math.max(1, pinch.z * (dist(e.touches) / pinch.d)));
    const hint = $('zoomHint'); hint.textContent = cam.zoom.toFixed(1) + 'x'; hint.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.remove('show'), 700);
  }
}, { passive: true });
viewport.addEventListener('touchend', () => { pinch = null; }, { passive: true });

// ---------- keeping copies in the app ----------
/** Puts a copy of a finished photo or video in the app's own gallery. canvas is anything drawable, for the thumbnail. */
export async function keep({ kind, blob, name, date, canvas, w, h, c, duration = 0 }) {
  const f = c.ctx.fix;
  const thumb = await makeThumb(canvas, w, h);
  return Store.add({
    kind, blob, thumb, name, date: date.getTime(), w, h, duration,
    lat: f?.lat ?? null, lon: f?.lon ?? null, alt: f?.alt ?? null, address: c.ctx.address || null, site: c.ctx.site || null,
  });
}

// ---------- taking the photo ----------
/** Shows the finished picture or video with the Save button. */
export function showReview(blob, name) {
  cam.blob = blob; cam.name = name;
  const video = blob.type.startsWith('video');
  const url = URL.createObjectURL(blob);
  $('reviewImg').hidden = video; $('reviewVideo').hidden = !video;
  if (video) $('reviewVideo').src = url; else $('reviewImg').src = url;
  $('reviewHint').textContent = video ? 'Tap Save, then choose “Save Video”.' : 'Tap Save, then choose “Save Image”.';
  $('review').hidden = false;
}
export const fileName = (d) => 'GeoCapture_' + timestampText(d).replace(/\D/g, '').replace(/^(\d{8})/, '$1_') + '.jpg';

async function stamped(canvas, c, w, h) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) return null;
  const f = c.ctx.fix;
  const info = { date: c.date, lat: f?.lat, lon: f?.lon, alt: f?.alt, fix: f?.time };
  return new Blob([addExif(new Uint8Array(await blob.arrayBuffer()), info)], { type: 'image/jpeg' });
}

async function takePhoto() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return toast('Camera is not ready');
  flashScreen();
  // The same crop the preview shows: centre of the picture, 3:4, then zoomed in.
  const { sx, sy, cw, ch } = cropFor(vw, vh, cam.zoom, isLandscape());
  const bw = Math.round(cw), bh = Math.round(ch), t = tiltNow();
  const W = t % 180 ? bh : bw, H = t % 180 ? bw : bh;     // turned a quarter: the picture is on its side
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.translate(W / 2, H / 2); ctx.rotate((t * Math.PI) / 180);
  ctx.drawImage(video, sx, sy, cw, ch, -bw / 2, -bh / 2, bw, bh);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const c = current(new Date());
  drawStamp(ctx, buildModel(S, c.ctx, c.date), W, H);
  const blob = await stamped(canvas, c);
  if (!blob) return toast('Could not take the photo');
  if (S.keepCopy) keep({ kind: 'photo', blob, name: fileName(c.date), date: c.date, canvas, w: W, h: H, c });
  canvas.width = canvas.height = 0;     // the thumbnail is already taken; give the camera-sized picture back to the phone
  showReview(blob, fileName(c.date));
}

function flashScreen() {
  const flash = document.createElement('div'); flash.className = 'flash'; viewport.appendChild(flash);
  setTimeout(() => flash.remove(), 300);
}

// ---------- video ----------
const rec = new Recorder({
  video, getZoom: () => cam.zoom, getTilt: tiltNow,
  getModel: (d) => { const c = current(d); return buildModel(S, c.ctx, c.date); },
});
onChange(() => rec.invalidate());
let recTimer = null, recStart = null;
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function setMode(mode) {
  cam.mode = mode;
  document.querySelectorAll('#modeRow button').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
  $('shutter').classList.toggle('video', mode === 'video');
}
document.querySelectorAll('#modeRow button').forEach((b) => { b.onclick = () => setMode(b.dataset.m); });

function recordingUi(on) {
  $('shutter').classList.toggle('recording', on);
  $('modeRow').hidden = on; $('tplBtn').hidden = on; $('stillBtn').hidden = !on; $('recTimer').hidden = !on;
  ['flip', 'importBtn', 'settingsBtn', 'galBtn', 'mapBtn'].forEach((id) => { $(id).disabled = on; });
}

async function toggleRecording() {
  if (rec.active) return stopRecording();
  const c = current(new Date());
  try { await rec.start(); } catch (e) { return toast(e.message || 'Could not start recording'); }
  recStart = c;
  recordingUi(true);
  $('recTime').textContent = '00:00';
  recTimer = setInterval(() => { $('recTime').textContent = mmss(rec.elapsed); }, 250);
  if (rec.noAudio) toast('No microphone access, so this video has no sound');
}

async function stopRecording() {
  clearInterval(recTimer);
  const r = await rec.stop();
  recordingUi(false);
  const c = recStart, name = fileName(c.date).replace(/\.jpg$/, '.' + extensionFor(r.mime));
  if (!r.blob.size) { r.cleanup(); return toast('Nothing was recorded'); }
  if (S.keepCopy) await keep({ kind: 'video', blob: r.blob, name, date: c.date, canvas: r.frame, w: r.w, h: r.h, c, duration: r.duration });
  r.cleanup();
  showReview(r.blob, name);
}

/** A photo from the recording itself, with the stamp, saved to the app gallery while the video keeps going. */
$('stillBtn').onclick = async () => {
  if (!rec.active) return;
  const c = current(new Date());
  const canvas = rec.canvas;
  const blob = await stamped(canvas, c);
  if (!blob) return toast('Could not take the photo');
  flashScreen();
  const id = await keep({ kind: 'photo', blob, name: fileName(c.date), date: c.date, canvas, w: rec.W, h: rec.H, c });
  toast(id ? 'Photo saved in the app gallery' : 'Not enough space to keep the photo');
};

$('shutter').onclick = () => (cam.mode === 'video' ? toggleRecording() : takePhoto());
$('reviewClose').onclick = () => {
  $('review').hidden = true;
  const v = $('reviewVideo'); v.pause(); v.removeAttribute('src'); v.load();
  URL.revokeObjectURL($('reviewImg').src);
};
$('reviewSave').onclick = async () => {
  const file = new File([cam.blob], cam.name, { type: cam.blob.type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      toast('Saved to your downloads');
    }
  } catch (err) { if (err.name !== 'AbortError') toast('Could not save'); }
};

export function toast(text) {
  const t = $('toast'); t.textContent = text; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- go ----------
initImport({ showReview, fileName, toast, keep });
initGallery({ toast, showOnMap: (item) => openPhotoMap(item) });
initPhotoMap({ toast });
initPicker({ getFix: () => st.fix });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (!navigator.mediaDevices?.getUserMedia) showGate({ name: 'SecurityError' });
else startCamera();
startLocation();
updateChip(); updateSite();
redraw();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !cam.stream) startCamera(); });
window.__geocapture = { version: VERSION, current, rec };

// ---------- compass dial ----------
// North on the dial follows the real north. The angle is kept running (not wrapped) so it never spins the long way round.
{
  const dial = $('dial'), rose = $('dialRose'), text = $('dialText');
  let shown = null, last = null;
  const tick = () => {
    const h = S.showCompass && S.showDial ? compassHeading() : null;
    if (h == null) { dial.hidden = true; shown = null; }
    else {
      dial.hidden = false;
      if (shown == null) shown = -h;
      let target = -h, d = (target - shown) % 360;
      if (d > 180) d -= 360; if (d < -180) d += 360;
      shown += d * 0.35;
      rose.style.transform = `rotate(${shown}deg)`;
      const t = compassText(h); if (t !== last) { text.textContent = t; last = t; }
    }
    requestAnimationFrame(tick);
  };
  tick();
}
