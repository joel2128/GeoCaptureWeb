// Draws the stamp. The live preview and the saved photo both come from here, so they always match.
export const LOGICAL_W = 390;
const PAD = 12, MAP = 110, GAP = 10, LINE_GAP = 3;
const SANS = '-apple-system, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
export const ACCENT = '#22D39F';

const measure = document.createElement('canvas').getContext('2d');

function wrap(ctx, text, maxWidth, maxLines) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width <= maxWidth || !line) line = test;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last.length && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * m: {showBadge, badgeText, showMap, timestamp, address, coordinates, map (canvas/image or null), accent}
 * Returns {width, height, draw(ctx)}, in logical points.
 */
export function layout(m, width = LOGICAL_W) {
  const accent = m.accent || ACCENT;
  const textX = PAD + (m.showMap ? MAP + GAP : 0);
  const textW = width - textX - PAD;
  const rows = [];

  if (m.showBadge) {
    measure.font = `700 11px ${SANS}`;
    const w = Math.ceil(measure.measureText(m.badgeText).width) + 16;
    rows.push({ h: 18, draw: (ctx, y) => {
      ctx.fillStyle = accent; roundRect(ctx, textX, y, w, 18, 9); ctx.fill();
      ctx.fillStyle = '#000'; ctx.font = `700 11px ${SANS}`; ctx.textBaseline = 'middle';
      ctx.fillText(m.badgeText, textX + 8, y + 9.5);
    } });
  }
  const text = (s, font, size, color, maxLines) => {
    if (!s) return;
    measure.font = font;
    const lines = wrap(measure, s, textW, maxLines);
    const lh = Math.ceil(size * 1.22);
    rows.push({ h: lines.length * lh, draw: (ctx, y) => {
      ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, textX, y + i * lh + (lh - size) / 2));
    } });
  };
  text(m.timestamp, `700 16px ${SANS}`, 16, '#fff', 1);
  text(m.address, `400 12px ${SANS}`, 12, '#fff', 3);
  text(m.coordinates, `600 12px ${MONO}`, 12, accent, 2);

  const stack = rows.reduce((s, r) => s + r.h, 0) + Math.max(rows.length - 1, 0) * LINE_GAP;
  const content = Math.max(stack, m.showMap ? MAP : 0);
  const height = content + 2 * PAD;

  return { width, height, draw(ctx) {
    ctx.save();
    // soft dark fade so white text stays readable on bright photos
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
    if (m.showMap) drawMap(ctx, m, PAD, PAD + (content - MAP) / 2);
    ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    let y = PAD + (content - stack) / 2;
    for (const r of rows) { r.draw(ctx, y); y += r.h + LINE_GAP; }
    ctx.restore();
  } };
}

function drawMap(ctx, m, x, y) {
  ctx.save();
  roundRect(ctx, x, y, MAP, MAP, 8); ctx.clip();
  if (m.map) {
    const w = m.map.width, h = m.map.height, s = Math.max(MAP / w, MAP / h);
    ctx.drawImage(m.map, x + MAP / 2 - (w * s) / 2, y + MAP / 2 - (h * s) / 2, w * s, h * s);
    ctx.font = `400 6px ${SANS}`; ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right'; ctx.fillText('© OpenStreetMap', x + MAP - 3, y + MAP - 3); ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(x, y, MAP, MAP);
    ctx.strokeStyle = '#bfbfbf'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const d = (MAP * i) / 4;
      ctx.moveTo(x + d, y); ctx.lineTo(x + d, y + MAP); ctx.moveTo(x, y + d); ctx.lineTo(x + MAP, y + d);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.fillStyle = '#e53935'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x + MAP / 2, y + MAP / 2, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  roundRect(ctx, x, y, MAP, MAP, 8); ctx.stroke();
  ctx.restore();
}

/** Draws the stamp along the bottom of an already-drawn photo canvas. */
export function applyToPhoto(ctx, m, w, h) {
  const l = layout(m);
  const s = Math.min(w, h) / LOGICAL_W;
  ctx.save();
  ctx.translate((w - LOGICAL_W * s) / 2, h - l.height * s);
  ctx.scale(s, s);
  l.draw(ctx);
  ctx.restore();
}

/** Draws the stamp into a canvas element sized to fit `cssWidth`. Returns the CSS height. */
export function drawLive(canvas, m, cssWidth) {
  const l = layout(m);
  const s = cssWidth / LOGICAL_W, dpr = window.devicePixelRatio || 1;
  const cssH = l.height * s;
  canvas.width = Math.round(cssWidth * dpr); canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssWidth + 'px'; canvas.style.height = cssH + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
  ctx.clearRect(0, 0, LOGICAL_W, l.height);
  l.draw(ctx);
  return cssH;
}
