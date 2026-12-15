// Small pictures of what each template looks like, drawn with the live data.
import { buildModel } from './model.js';
import { drawStamp } from './stamp.js';

/** bare: just the stamp itself, cropped to its own size, with no picture behind it. */
export function templateThumb(t, S, st, w = 170, h = 104, date = new Date(), bare = false) {
  if (bare) {
    const m = buildModel(S, st, date, { layout: t.layout, mapPos: t.mapPos || 'default', roundMap: !!t.round, stampTop: !!t.top, panel: -1 });
    const probe = document.createElement('canvas').getContext('2d');
    const sh = Math.ceil(drawStamp(probe, m, w, 1000, { scale: 0.9, short: w })) || h;
    const dpr = window.devicePixelRatio || 1, canvas = document.createElement('canvas');
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(sh * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = sh + 'px';
    const c = canvas.getContext('2d'); c.scale(dpr, dpr);
    drawStamp(c, m, w, sh, { scale: 0.9, short: w });
    return canvas;
  }
  const dpr = window.devicePixelRatio || 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#6f8fb0'); bg.addColorStop(0.55, '#9a9272'); bg.addColorStop(1, '#4b4638');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const m = buildModel(S, st, date, {
    layout: t.layout, mapPos: t.mapPos || 'default', roundMap: !!t.round, stampTop: !!t.top, panel: -1,
  });
  drawStamp(c, m, w, h, { scale: 0.9, short: w });
  return canvas;
}
