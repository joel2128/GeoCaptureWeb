// How the phone is held, from the motion sensor, so the stamp turns even when the screen is locked to portrait.
// tilt = how far the picture must be turned CLOCKWISE to be upright: 0, 90, 180 or 270
// (phone turned anticlockwise a quarter -> 270).
let tilt = 0, flip = /iPhone|iPad|iPod/.test(navigator.userAgent) ? -1 : 1, calibrated = false, started = false, phi = 0;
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

let events = 0;
function onMotion(e) {
  const g = e.accelerationIncludingGravity; if (!g || g.x == null || g.y == null) return;
  events++;
  let ax = g.x * flip, ay = g.y * flip;
  // Phones disagree on the sign. The first time it is held clearly upright, that reading defines "up".
  if (!calibrated && Math.abs(ay) > 7 && Math.abs(ax) < 3 && screenAngle() === 0) { if (ay < 0) flip = -flip; calibrated = true; ay = Math.abs(ay); }
  if (Math.hypot(ax, ay) < 4) return;                  // flat on a table: keep what we had
  phi = ((Math.atan2(ax, ay) * 180) / Math.PI + 360) % 360;
  update();
}

/** Starts listening. On iPhone this must come from a tap. Returns 'granted', 'denied' or 'none'. */
export async function startMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return 'none';
  if (!started) {
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') return 'denied'; } catch { return 'denied'; }
    }
    started = true;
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
