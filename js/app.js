import { timestampText } from './mgrs.js';
import { addExif } from './exif.js';
import { drawStamp, drawLive, stampHeight, wantsWideMap } from './stamp.js';
import { mapPicture, lookupAddress, metres } from './geo.js';
import { settings as S, set, onChange } from './settings.js';
import { buildModel } from './model.js';
import { st, VERSION } from './state.js';
import { TEMPLATES, templateSettings } from './templates.js';
import { templateThumb } from './thumbs.js';
import { openPanel, panelOpen, repaintPanel } from './panel.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), viewport = $('viewport'), stampCanvas = $('stamp');
const cam = { stream: null, facing: 'environment', zoom: 1, blob: null, name: '' };

// For testing in a desktop browser: ?demo=14.5826,120.97675 pretends to be at that place.
const demo = new URLSearchParams(location.search).get('demo');

// ---------- location, map and address ----------
let mapFix = null, mapBusy = false, addrFix = null, addrTime = 0, addrBusy = false;

function onFix(lat, lon, acc, alt) {
  st.fix = { lat, lon, acc, alt: Number.isFinite(alt) ? alt : null, time: new Date() };
  const ok = acc <= 50;
  $('gpsDot').className = ok ? 'ok' : 'weak';
  $('gpsText').textContent = `${ok ? 'GPS locked' : 'GPS weak'} · ±${Math.round(acc)} m`;
  ensureMaps(); ensureAddress(); redraw();
}

async function ensureMaps() {
  const f = st.fix;
  if (!f || !S.showMap || mapBusy) return;
  const moved = !mapFix || metres(mapFix, f) > 25;
  const wide = wantsWideMap(buildModel(S, st, new Date()));
  const needSquare = moved || !st.map, needWide = wide && (moved || !st.mapWide);
  if (!needSquare && !needWide) return;
  mapBusy = true;
  try {
    let ok = true;
    if (needSquare) { const p = await mapPicture(f.lat, f.lon); if (p) st.map = p; else ok = false; }
    if (needWide) { const p = await mapPicture(f.lat, f.lon, 1128, 240); if (p) st.mapWide = p; else ok = false; }
    else if (moved) st.mapWide = null;
    if (ok) mapFix = f;
  } finally { mapBusy = false; redraw(); repaintPanel(); refreshStrip(); }
}

async function ensureAddress() {
  const f = st.fix;
  if (!f || addrBusy || !S.lookup) return;
  if (addrFix && metres(addrFix, f) <= 30 && Date.now() - addrTime < 60000) return;
  addrBusy = true; addrFix = f; addrTime = Date.now();
  try { const a = await lookupAddress(f.lat, f.lon); if (a) st.address = a; }
  finally { addrBusy = false; redraw(); repaintPanel(); }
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
const model = (date = new Date()) => buildModel(S, st, date);
function redraw() { drawLive(stampCanvas, model(), viewport.clientWidth, viewport.clientHeight); }
setInterval(() => { redraw(); if (!$('strip').hidden) refreshStrip(); }, 1000);
addEventListener('resize', redraw);
onChange(() => { ensureAddress(); ensureMaps(); redraw(); refreshStrip(); });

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
  stripButtons.forEach(([t, b]) => {
    b.classList.toggle('on', S.template === t.key);
    b.querySelector('canvas')?.remove();
    b.prepend(templateThumb(t, S, st, 150, 92));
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
  const r = viewport.getBoundingClientRect(), y = e.clientY - r.top;
  const h = stampHeight(model(), r.width, r.height);
  const hit = S.stampTop ? y <= h : y >= r.height - h;
  if (hit) showStrip(true);
});

// ---------- camera ----------
async function startCamera() {
  stopCamera();
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: cam.facing }, width: { ideal: 4032 }, height: { ideal: 3024 } },
    });
  } catch (err) { showGate(err); return; }
  $('gate').hidden = true;
  video.srcObject = cam.stream;
  await video.play().catch(() => {});
  applyZoom(1);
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
$('flip').onclick = () => { cam.facing = cam.facing === 'environment' ? 'user' : 'environment'; startCamera(); };

// Zoom is digital: the picture is cropped, because Safari gives websites no real zoom control.
const STOPS = [1, 2, 5];
function applyZoom(z) {
  cam.zoom = Math.min(Math.max(z, 1), 8);
  video.style.transform = `scale(${cam.zoom * (cam.facing === 'user' ? -1 : 1)}, ${cam.zoom})`;
  document.querySelectorAll('#zoomRow button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.z - cam.zoom) < 0.05));
}
STOPS.forEach((z) => {
  const b = document.createElement('button');
  b.dataset.z = z; b.textContent = z + 'x'; b.onclick = () => applyZoom(z);
  $('zoomRow').appendChild(b);
});
let pinch = null, hintTimer;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
viewport.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: cam.zoom }; }, { passive: true });
viewport.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2) {
    applyZoom(pinch.z * (dist(e.touches) / pinch.d));
    const hint = $('zoomHint'); hint.textContent = cam.zoom.toFixed(1) + 'x'; hint.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.remove('show'), 700);
  }
}, { passive: true });
viewport.addEventListener('touchend', () => { pinch = null; }, { passive: true });

// ---------- taking the photo ----------
function takePhoto() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return toast('Camera is not ready');
  const flash = document.createElement('div'); flash.className = 'flash'; viewport.appendChild(flash);
  setTimeout(() => flash.remove(), 300);

  // The same crop the preview shows: centre of the picture, 3:4, then zoomed in.
  const aspect = 3 / 4;
  let cw = vw / vh > aspect ? vh * aspect : vw, ch = vw / vh > aspect ? vh : vw / aspect;
  cw /= cam.zoom; ch /= cam.zoom;
  const W = Math.round(cw), H = Math.round(ch);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, W, H);
  const now = new Date(), f = st.fix;
  drawStamp(ctx, model(now), W, H);

  canvas.toBlob(async (blob) => {
    if (!blob) return toast('Could not take the photo');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const info = { date: now, lat: f?.lat, lon: f?.lon, alt: f?.alt, fix: f?.time };
    cam.blob = new Blob([addExif(bytes, info)], { type: 'image/jpeg' });
    cam.name = 'GeoCapture_' + timestampText(now).replace(/\D/g, '').replace(/^(\d{8})/, '$1_') + '.jpg';
    $('reviewImg').src = URL.createObjectURL(cam.blob);
    $('review').hidden = false;
  }, 'image/jpeg', 0.92);
}
$('shutter').onclick = takePhoto;
$('reviewClose').onclick = () => { $('review').hidden = true; URL.revokeObjectURL($('reviewImg').src); };
$('reviewSave').onclick = async () => {
  const file = new File([cam.blob], cam.name, { type: 'image/jpeg' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      toast('Saved to your downloads');
    }
  } catch (err) { if (err.name !== 'AbortError') toast('Could not save the photo'); }
};

function toast(text) {
  const t = $('toast'); t.textContent = text; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2000);
}

// ---------- go ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (!navigator.mediaDevices?.getUserMedia) showGate({ name: 'SecurityError' });
else startCamera();
startLocation();
redraw();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !cam.stream) startCamera(); });
window.__geocapture = { version: VERSION };
