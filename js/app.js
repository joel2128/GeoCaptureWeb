import { coordinateText, timestampText } from './mgrs.js';
import { addExif } from './exif.js';
import { applyToPhoto, drawLive, ACCENT } from './stamp.js';
import { mapPicture, lookupAddress, metres } from './geo.js';

const VERSION = '0.1.0';
const $ = (id) => document.getElementById(id);
const video = $('video'), viewport = $('viewport'), stampCanvas = $('stamp');

// ---------- settings (kept on this phone only) ----------
const defaults = { coordStyle: 'mgrs', lookup: true, showMap: true, showBadge: true };
const settings = { ...defaults, ...JSON.parse(localStorage.getItem('geocapture.settings') || '{}') };
const saveSettings = () => localStorage.setItem('geocapture.settings', JSON.stringify(settings));

// ---------- state ----------
const state = {
  fix: null,            // {lat, lon, acc, alt, time}
  address: null,
  map: null,
  stream: null,
  facing: 'environment',
  zoom: 1,
  lastBlob: null,
};
// For testing in a desktop browser: ?demo=14.5826,120.97675 pretends to be at that place.
const demo = new URLSearchParams(location.search).get('demo');

// ---------- location ----------
let lastMapFix = null, lastAddrFix = null, lastAddrTime = 0, mapBusy = false, addrBusy = false;

function onFix(lat, lon, acc, alt) {
  state.fix = { lat, lon, acc, alt: Number.isFinite(alt) ? alt : null, time: new Date() };
  const ok = acc <= 50;
  $('gpsDot').className = ok ? 'ok' : 'weak';
  $('gpsText').textContent = `${ok ? 'GPS locked' : 'GPS weak'} · ±${Math.round(acc)} m`;
  refreshMap(); refreshAddress(); redraw();
}

async function refreshMap() {
  const f = state.fix;
  if (!f || mapBusy || !settings.showMap) return;
  if (lastMapFix && metres(lastMapFix, f) < 25) return;
  mapBusy = true;
  try { const pic = await mapPicture(f.lat, f.lon); if (pic) { state.map = pic; lastMapFix = f; } }
  finally { mapBusy = false; redraw(); }
}

async function refreshAddress() {
  const f = state.fix;
  if (!f || addrBusy || !settings.lookup) return;
  const moved = !lastAddrFix || metres(lastAddrFix, f) > 30;
  if (!moved && Date.now() - lastAddrTime < 60000) return;
  addrBusy = true; lastAddrFix = f; lastAddrTime = Date.now();
  try { const a = await lookupAddress(f.lat, f.lon); if (a) state.address = a; }
  finally { addrBusy = false; redraw(); }
}

function startLocation() {
  if (demo) {
    const [lat, lon] = demo.split(',').map(Number);
    onFix(lat, lon, 5, 12);
    return;
  }
  if (!('geolocation' in navigator)) { $('gpsText').textContent = 'No GPS on this device'; return; }
  navigator.geolocation.watchPosition(
    (p) => onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.altitude),
    (e) => { $('gpsDot').className = ''; $('gpsText').textContent = e.code === 1 ? 'Location is off' : 'Finding GPS…'; },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}

// ---------- the stamp ----------
function stampModel(date) {
  const f = state.fix;
  return {
    showBadge: settings.showBadge, badgeText: 'GeoCapture', showMap: settings.showMap,
    timestamp: timestampText(date),
    address: settings.lookup ? (state.address || 'Fetching location...') : null,
    coordinates: f ? coordinateText(f.lat, f.lon, settings.coordStyle) : null,
    map: state.map, accent: ACCENT,
  };
}
function redraw() { drawLive(stampCanvas, stampModel(new Date()), viewport.clientWidth); }
setInterval(redraw, 1000);
addEventListener('resize', redraw);

// ---------- camera ----------
async function startCamera() {
  stopCamera();
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: state.facing }, width: { ideal: 4032 }, height: { ideal: 3024 } },
    });
  } catch (err) {
    showGate(err);
    return;
  }
  $('gate').hidden = true;
  video.srcObject = state.stream;
  await video.play().catch(() => {});
  applyZoom(1);
}
function stopCamera() { state.stream?.getTracks().forEach((t) => t.stop()); state.stream = null; }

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
$('flip').onclick = () => { state.facing = state.facing === 'environment' ? 'user' : 'environment'; startCamera(); };

// Zoom is digital: the picture is cropped, because Safari gives websites no real zoom control.
const STOPS = [1, 2, 5];
function applyZoom(z) {
  state.zoom = Math.min(Math.max(z, 1), 8);
  const mirror = state.facing === 'user' ? -1 : 1;
  video.style.transform = `scale(${state.zoom * mirror}, ${state.zoom})`;
  document.querySelectorAll('#zoomRow button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.z - state.zoom) < 0.05));
}
STOPS.forEach((z) => {
  const b = document.createElement('button');
  b.dataset.z = z; b.textContent = z + 'x'; b.onclick = () => applyZoom(z);
  $('zoomRow').appendChild(b);
});
let pinch = null, hintTimer;
viewport.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: state.zoom }; }, { passive: true });
viewport.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2) {
    applyZoom(pinch.z * (dist(e.touches) / pinch.d));
    const h = $('zoomHint'); h.textContent = state.zoom.toFixed(1) + 'x'; h.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('show'), 700);
  }
}, { passive: true });
viewport.addEventListener('touchend', () => { pinch = null; }, { passive: true });
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

// ---------- taking the photo ----------
function takePhoto() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return toast('Camera is not ready');
  const flash = document.createElement('div'); flash.className = 'flash'; viewport.appendChild(flash);
  setTimeout(() => flash.remove(), 300);

  // The same crop the preview shows: centre of the picture, 3:4, then zoomed in.
  const aspect = 3 / 4;
  let cw = vw / vh > aspect ? vh * aspect : vw, ch = vw / vh > aspect ? vh : vw / aspect;
  cw /= state.zoom; ch /= state.zoom;
  const W = Math.round(cw), H = Math.round(ch);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, W, H);
  const now = new Date(), f = state.fix;
  applyToPhoto(ctx, stampModel(now), W, H);

  canvas.toBlob(async (blob) => {
    if (!blob) return toast('Could not take the photo');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const info = { date: now, lat: f?.lat, lon: f?.lon, alt: f?.alt, fix: f?.time };
    state.lastBlob = new Blob([addExif(bytes, info)], { type: 'image/jpeg' });
    state.lastName = 'GeoCapture_' + timestampText(now).replace(/\D/g, '').replace(/^(\d{8})/, '$1_') + '.jpg';
    $('reviewImg').src = URL.createObjectURL(state.lastBlob);
    $('review').hidden = false;
  }, 'image/jpeg', 0.92);
}
$('shutter').onclick = takePhoto;
$('reviewClose').onclick = () => { $('review').hidden = true; URL.revokeObjectURL($('reviewImg').src); };
$('reviewSave').onclick = async () => {
  const file = new File([state.lastBlob], state.lastName, { type: 'image/jpeg' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      toast('Saved to your downloads');
    }
  } catch (err) { if (err.name !== 'AbortError') toast('Could not save the photo'); }
};

// ---------- settings sheet ----------
function syncSettingsUi() {
  $('coordStyle').value = settings.coordStyle; $('lookup').checked = settings.lookup;
  $('showMap').checked = settings.showMap; $('showBadge').checked = settings.showBadge;
}
$('settingsBtn').onclick = () => { syncSettingsUi(); $('settings').hidden = false; };
$('settingsClose').onclick = () => { $('settings').hidden = true; };
$('coordStyle').onchange = (e) => { settings.coordStyle = e.target.value; saveSettings(); redraw(); };
$('lookup').onchange = (e) => { settings.lookup = e.target.checked; saveSettings(); if (settings.lookup) refreshAddress(); redraw(); };
$('showMap').onchange = (e) => { settings.showMap = e.target.checked; saveSettings(); if (settings.showMap) refreshMap(); redraw(); };
$('showBadge').onchange = (e) => { settings.showBadge = e.target.checked; saveSettings(); redraw(); };
$('version').textContent = 'GeoCapture web ' + VERSION;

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
document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.stream) startCamera(); });
