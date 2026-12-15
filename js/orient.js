// How the phone is held, from the motion sensor, so the stamp turns even when the screen is locked to portrait.
// tilt = how far the picture must be turned CLOCKWISE to be upright: 0, 90, 180 or 270
// (phone turned anticlockwise a quarter -> 270).
//
// It uses the phone's tilt angles (beta and gamma). Unlike raw acceleration, their meaning is the same on every
// phone, so nothing has to be guessed or calibrated.
let tilt = 0, started = false, phi = 0, events = 0, haveAngles = false;
const listeners = new Set();
export const getTilt = () => tilt;
export const onTilt = (f) => listeners.add(f);

const screenAngle = () => {
  const a = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
  return ((a % 360) + 360) % 360;
};

function update() {
  const rel = (((phi - screenAngle()) % 360) + 360) % 360;
  const cand = (Math.round(rel / 90) * 90) % 360;
  let d = Math.abs(rel - cand); d = Math.min(d, 360 - d);
  const next = (360 - cand) % 360;
  if (next !== tilt && d < 25) { tilt = next; listeners.forEach((f) => f(tilt)); }
}

/** ux, uy: which way "up in the world" points, in the phone's own screen directions (x to the right, y to the top). */
function setUp(ux, uy) {
  if (Math.hypot(ux, uy) < 0.4) return;               // lying flat: keep what we had
  phi = ((Math.atan2(ux, uy) * 180) / Math.PI + 360) % 360;
  update();
}

// ---- compass -----------------------------------------------------------------------------
// Direction the back camera faces, in degrees from MAGNETIC north (a web page cannot know the local correction).
let heading = null;
function takeHeading(h) {
  if (!Number.isFinite(h)) return;
  h = ((h % 360) + 360) % 360;
  if (heading == null) { heading = h; return; }
  let d = h - heading; if (d > 180) d -= 360; if (d < -180) d += 360;
  heading = (heading + d * 0.25 + 360) % 360;            // smooth out the jitter
}
/** From the phone's absolute angles: where its back points (or, lying flat, where its top points). */
function headingFromAngles(alpha, beta, gamma) {
  const a = (alpha * Math.PI) / 180, b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180;
  const zE = Math.sin(g) * Math.cos(a) + Math.cos(g) * Math.sin(b) * Math.sin(a);
  const zN = Math.sin(g) * Math.sin(a) - Math.cos(g) * Math.sin(b) * Math.cos(a);
  const zU = Math.cos(g) * Math.cos(b);
  let E = -zE, N = -zN;                                    // the camera looks out of the back: minus z
  if (Math.abs(zU) > 0.9) { E = -Math.cos(b) * Math.sin(a); N = Math.cos(b) * Math.cos(a); }   // flat: the top
  return (Math.atan2(E, N) * 180) / Math.PI;
}
export const getHeading = () => heading;

function onAbsolute(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  events++; haveAngles = true;
  takeHeading(headingFromAngles(e.alpha, e.beta, e.gamma));
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  setUp(-Math.cos(b) * Math.sin(g), Math.sin(b));
}

function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  events++; haveAngles = true;
  if (typeof e.webkitCompassHeading === 'number') takeHeading(e.webkitCompassHeading);     // iPhone
  else if (e.absolute && e.alpha != null) takeHeading(headingFromAngles(e.alpha, e.beta, e.gamma));
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  setUp(-Math.cos(b) * Math.sin(g), Math.sin(b));
}

// Fallback for browsers that only give acceleration (the sign differs between phones, so this is a last resort).
const sign = /iPhone|iPad|iPod/.test(navigator.userAgent) ? -1 : 1;
function onMotion(e) {
  if (haveAngles) return;
  const g = e.accelerationIncludingGravity; if (!g || g.x == null || g.y == null) return;
  events++;
  setUp((g.x * sign) / 9.8, (g.y * sign) / 9.8);
}

/** Starts listening. On iPhone this must come from a tap. Returns 'working', 'denied', 'silent' or 'none'. */
export async function startMotion() {
  if (typeof DeviceOrientationEvent === 'undefined' && typeof DeviceMotionEvent === 'undefined') return 'none';
  if (!started) {
    const ask = [typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent, typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent]
      .find((c) => c && typeof c.requestPermission === 'function');
    if (ask) {
      try { if ((await ask.requestPermission()) !== 'granted') return 'denied'; } catch { return 'denied'; }
    }
    started = true;
    addEventListener('deviceorientation', onOrientation);
    addEventListener('deviceorientationabsolute', onAbsolute);
    addEventListener('devicemotion', onMotion);
    screen.orientation?.addEventListener?.('change', update);
    addEventListener('orientationchange', update);
  }
  // Allowed does not mean the browser sends data (some iPhone browsers do not): wait a moment and look.
  if (!events) await new Promise((r) => setTimeout(r, 1200));
  return events ? 'working' : 'silent';
}
/** Test hook: pretend the phone is turned. */
export function _setTilt(t) { tilt = t; listeners.forEach((f) => f(tilt)); }
