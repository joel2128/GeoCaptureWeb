// Draws the stamp. A port of the Android app's WatermarkRenderer: the live preview, the saved photo and the
// template thumbnails all come from here, so they always match.
//
// Everything is laid out in "logical points" where the SHORTER side of the picture is 400 points, so the stamp
// is proportional to the picture whatever its resolution.
import { LAYOUTS, splitClock } from './templates.js';
import { brightness } from './colors.js';

export const REF_SHORT = 400;
const PAD = 10, MAP_SIZE = 110, MAP_GAP = 16, MAP_RADIUS = 16, CENTER_MAP = 72, WIDE_RATIO = 0.72;
const BADGE_PAD_H = 12, BADGE_PAD_V = 2, BADGE_RADIUS = 8, BADGE_TEXT = 11;
const STRIP_COLOR = 'rgba(16,16,18,0.7)', STRIP_PAD = 4, STRIP_RADIUS = 4;
const CARD_MARGIN = 8, CARD_PAD = 12, CARD_MAP = 96, CARD_MAX_W = 460;
const COMPACT_PAD = 6, COMPACT_MAP = 56, COMPACT_GAP = 10, COMPACT_TEXT = 0.85;
const CLOCK_TEXT = 2.6, BAR_W = 4, BAR_GAP = 10;

const SANS = '-apple-system, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const FACE = {
  medium: (s) => `700 ${s}px ${SANS}`,
  normal: (s) => `400 ${s}px ${SANS}`,
  italic: (s) => `italic 400 ${s}px ${SANS}`,
  mono: (s) => `700 ${s}px ${MONO}`,
};
const LINE = 1.17;   // line height, as a multiple of the text size
const ASCENT = 0.93;

const measure = document.createElement('canvas').getContext('2d');
const textWidth = (font, s) => { measure.font = font; return measure.measureText(s).width; };
const noop = () => {};

// ---- model helpers ------------------------------------------------------------------------

const mapSide = (m) => (m.mapPos === 'default' ? LAYOUTS[m.layout].map : m.mapPos);
const panelPercent = (m) => (m.panel < 0 ? LAYOUTS[m.layout].panel : Math.min(m.panel, 100));
const hasInfo = (m) => m.showBadge || m.timestamp != null || m.address != null || m.coordinates != null ||
  m.site != null || m.readings != null || m.note != null;
/** A map across the whole stamp, which needs a wider picture of the map. */
export const wantsWideMap = (m) => m.showMap && !m.roundMap && ['top', 'bottom'].includes(mapSide(m));

// ---- drawing helpers ----------------------------------------------------------------------

function roundRectPath(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function withShift(c, x, y, fn) { c.save(); c.translate(x, y); fn(); c.restore(); }

function drawPanel(c, m, l, t, r, b, radius = MAP_RADIUS) {
  const pct = panelPercent(m);
  if (pct <= 0) return;
  c.fillStyle = `rgba(16,16,18,${pct / 100})`;
  roundRectPath(c, l, t, r - l, b - t, radius); c.fill();
}

/**
 * A copy of the map picture that is not much bigger than it will be drawn. Shrinking a picture by a lot in one step
 * looks rough and blurry on Safari, so it is halved step by step and the closest size is kept.
 */
function mapForSize(img, devicePx) {
  if (devicePx >= img.width / 1.6) return img;
  const mips = img._mips || (img._mips = [img]);
  while (mips[mips.length - 1].width / 2 >= devicePx / 1.2 && mips[mips.length - 1].width > 24) {
    const prev = mips[mips.length - 1], next = document.createElement('canvas');
    next.width = Math.max(1, Math.round(prev.width / 2)); next.height = Math.max(1, Math.round(prev.height / 2));
    const g = next.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(prev, 0, 0, next.width, next.height);
    mips.push(next);
  }
  return mips.find((x) => x.width <= devicePx * 1.6) || mips[mips.length - 1];
}

function drawMap(c, m, left, top, w, h) {
  const radius = m.roundMap ? Math.min(w, h) / 2 : MAP_RADIUS;
  c.save();
  roundRectPath(c, left, top, w, h, radius); c.clip();
  if (m.map) {
    const s = Math.max(w / m.map.width, h / m.map.height);
    const scale = Math.hypot(c.getTransform().a, c.getTransform().b);          // logical points -> device pixels
    const src = mapForSize(m.map, m.map.width * s * scale);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(src, left + (w - m.map.width * s) / 2, top + (h - m.map.height * s) / 2, m.map.width * s, m.map.height * s);
  } else {
    c.fillStyle = 'rgba(0,0,0,0.33)'; c.fillRect(left, top, w, h);
  }
  c.restore();
}

// ---- elements -----------------------------------------------------------------------------

/** Wraps text to a width. Returns the lines; the last is cut with an ellipsis if there are too many. */
function wrap(font, text, width, maxLines) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (!line || textWidth(font, test) <= width) line = test;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last && textWidth(font, last + '…') > width) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

/** {height, width, draw}. */
function textItem(text, size, width, color, face, maxLines = Infinity, strip = false, center = false) {
  const font = FACE[face](size);
  const lines = wrap(font, text, width, maxLines);
  const lh = size * LINE;
  const shadow = brightness(color) < 0.25 ? 'rgba(255,255,255,0.6)' : '#000';
  return {
    height: lines.length * lh, width,
    draw(c) {
      c.font = font; c.textBaseline = 'alphabetic';
      const x = (line) => (center ? (width - textWidth(font, line)) / 2 : 0);
      if (strip) {
        c.fillStyle = STRIP_COLOR;
        lines.forEach((line, i) => {
          const w = textWidth(font, line);
          roundRectPath(c, x(line) - STRIP_PAD, i * lh, w + 2 * STRIP_PAD, lh, STRIP_RADIUS); c.fill();
        });
      }
      c.shadowColor = shadow; c.shadowBlur = 4; c.shadowOffsetX = 2; c.shadowOffsetY = 2;
      c.fillStyle = color;
      lines.forEach((line, i) => c.fillText(line, x(line), i * lh + size * ASCENT));
      c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0;
    },
  };
}

/** The big time, shrunk if needed so it stays on one line. */
function clockItem(text, size, width, color) {
  const wanted = textWidth(FACE.medium(size), text);
  const fitted = wanted > width ? ((size * width) / wanted) * 0.98 : size;
  return textItem(text, fitted, width, color, 'medium', 1);
}

function badgeItem(m, centerIn = 0) {
  const font = FACE.medium(BADGE_TEXT);
  const textH = BADGE_TEXT * LINE;
  const w = BADGE_PAD_H * 2 + textWidth(font, m.badgeText);
  const h = textH + BADGE_PAD_V * 2;
  const shift = centerIn > w ? (centerIn - w) / 2 : 0;
  return {
    height: h + 0.25, width: w,
    draw(c) {
      c.fillStyle = m.badgeColor; roundRectPath(c, shift, 0, w, h, BADGE_RADIUS); c.fill();
      c.font = font; c.textBaseline = 'alphabetic';
      // White lettering disappears on a pale badge
      c.fillStyle = brightness(m.badgeColor) > 0.75 ? '#000' : '#fff';
      c.fillText(m.badgeText, shift + BADGE_PAD_H, BADGE_PAD_V + BADGE_TEXT * ASCENT);
    },
  };
}

function buildItems(m, infoW, addressLines = Infinity, center = false) {
  const items = [];
  // A strip behind the accent lines only makes sense without a background
  const strip = m.textStrip && panelPercent(m) === 0;
  const add = (text, size, color, face, lines = Infinity, plate = false) =>
    items.push(textItem(text, size, infoW, color, face, lines, plate, center));
  if (m.showBadge) items.push(badgeItem(m, center ? infoW : 0));
  if (m.site != null) add(m.site, m.addressSize * 1.15, m.accentColor, 'medium', addressLines, strip);
  if (m.timestamp != null) add(m.timestamp, m.timestampSize, m.textColor, 'medium');
  if (m.address != null) add(m.address, m.addressSize, m.textColor, 'normal', addressLines);
  if (m.coordinates != null) add(m.coordinates, m.coordinatesSize, m.accentColor, 'mono', Infinity, strip);
  if (m.readings != null) add(m.readings, m.coordinatesSize, m.textColor, 'normal', addressLines);
  if (m.note != null) add(m.note, m.addressSize, m.textColor, 'italic', addressLines);
  return items;
}

const infoHeight = (items, spacing) => (items.length ? items.reduce((s, i) => s + i.height, 0) + spacing * (items.length - 1) : 0);
function drawItems(c, items, x, top, spacing) {
  let y = top;
  for (const item of items) { withShift(c, x, y, () => item.draw(c)); y += item.height + spacing; }
}

// ---- layouts ------------------------------------------------------------------------------

/**
 * The map and the text beside, above or below each other, `width` wide. `align` is where the shorter of the two
 * sits in a side by side row (0 top, 1 bottom). `inset` leaves room left of the text for `mark`.
 */
function body(m, width, mapSize, gap, align, items, inset = 0, mark = noop) {
  const side = m.showMap && ['left', 'right'].includes(mapSide(m));
  const textW = Math.max(60, width - inset - (side ? mapSize + gap : 0));
  const list = items(textW);
  const infoH = infoHeight(list, m.elementSpacing);
  const text = (c, x, y) => withShift(c, x, y, () => { mark(c, infoH); drawItems(c, list, inset, 0, m.elementSpacing); });
  if (!m.showMap) return { height: infoH, draw: (c) => text(c, 0, 0) };
  if (side) {
    const rowH = Math.max(mapSize, infoH), left = mapSide(m) === 'left';
    return { height: rowH, draw(c) {
      drawMap(c, m, left ? 0 : width - mapSize, (rowH - mapSize) * align, mapSize, mapSize);
      text(c, left ? mapSize + gap : 0, (rowH - infoH) * align);
    } };
  }
  const mapW = m.roundMap ? mapSize : width, mapH = m.roundMap ? mapSize : mapSize * WIDE_RATIO;
  const space = infoH > 0 ? gap / 2 : 0, above = mapSide(m) === 'top';
  return { height: mapH + space + infoH, draw(c) {
    drawMap(c, m, (width - mapW) / 2, above ? 0 : infoH + space, mapW, mapH);
    text(c, 0, above ? mapH + space : 0);
  } };
}

/** Straight on the photo, with a background only if one is chosen. */
function open(m, logicalW, padV, mapSize, gap, textModel, addressLines = Infinity) {
  const inner = body(m, logicalW - 2 * PAD, mapSize, gap, 0.5, (w) => buildItems(textModel, w, addressLines));
  const height = inner.height + 2 * padV;
  return { height, draw(c) { drawPanel(c, m, 2, 0, logicalW - 2, height - 2); c.translate(PAD, padV); inner.draw(c); } };
}

/** A small strip that covers as little of the photo as it can: one line per element. */
function compact(m, logicalW) {
  const small = { ...m, timestampSize: m.timestampSize * COMPACT_TEXT, addressSize: m.addressSize * COMPACT_TEXT,
    coordinatesSize: m.coordinatesSize * COMPACT_TEXT, address: m.address?.replace(/\n/g, ' ') ?? null };
  return open(m, logicalW, COMPACT_PAD, COMPACT_MAP, COMPACT_GAP, small, 1);
}

const cardWidth = (logicalW) => Math.min(logicalW - 2 * CARD_MARGIN, CARD_MAX_W);

/** A rounded panel. Readable on bright photos. */
function card(m, logicalW) {
  const cardW = cardWidth(logicalW);
  const inner = body(m, cardW - 2 * CARD_PAD, CARD_MAP, MAP_GAP, 0.5, (w) => buildItems(m, w));
  const cardH = inner.height + 2 * CARD_PAD;
  return { height: cardH + 2 * CARD_MARGIN, draw(c) {
    drawPanel(c, m, CARD_MARGIN, CARD_MARGIN, CARD_MARGIN + cardW, CARD_MARGIN + cardH);
    c.translate(CARD_MARGIN + CARD_PAD, CARD_MARGIN + CARD_PAD); inner.draw(c);
  } };
}

/** The time in large figures with an accent bar. */
function bigClock(m, logicalW) {
  const inner = body(m, logicalW - 2 * PAD, MAP_SIZE, MAP_GAP, 1, (width) => {
    const items = [];
    if (m.showBadge) items.push(badgeItem(m));
    if (m.clockTime != null) {
      items.push(clockItem(m.clockTime, m.timestampSize * CLOCK_TEXT, width, m.textColor));
      if (m.clockDate && m.clockDate.trim()) items.push(textItem(m.clockDate, m.timestampSize * 0.85, width, m.textColor, 'medium'));
    } else if (m.timestamp != null) {
      items.push(textItem(m.timestamp, m.timestampSize, width, m.textColor, 'medium'));
    }
    return items.concat(buildItems({ ...m, showBadge: false, timestamp: null }, width));
  }, BAR_W + BAR_GAP, (c, h) => { c.fillStyle = m.badgeColor; roundRectPath(c, 0, 0, BAR_W, h, BAR_W / 2); c.fill(); });
  const height = inner.height + 2 * PAD;
  return { height, draw(c) { drawPanel(c, m, 2, 0, logicalW - 2, height - 2); c.translate(PAD, PAD); inner.draw(c); } };
}

/** Edge to edge, with the badge on a tab of its own at the top right. */
function banner(m, logicalW) {
  const badge = m.showBadge ? badgeItem(m) : null;
  const tabH = badge ? badge.height + 10 : 0;
  const inner = body(m, logicalW - 2 * PAD, 100, MAP_GAP, 0.5, (w) => buildItems({ ...m, showBadge: false }, w));
  const height = tabH + inner.height + 2 * PAD;
  return { height, draw(c) {
    if (badge) {
      const left = logicalW - PAD - badge.width - 10;
      if (panelPercent(m) > 0) {
        const r = 8, x = left, y = 0, w = logicalW - PAD - left;
        c.fillStyle = `rgba(16,16,18,${panelPercent(m) / 100})`;
        c.beginPath(); c.moveTo(x, y + tabH); c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
        c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r); c.lineTo(x + w, y + tabH); c.closePath(); c.fill();
      }
      withShift(c, left + 5, 5, () => badge.draw(c));
    }
    drawPanel(c, m, 0, tabH, logicalW, height, 0);
    c.translate(PAD, tabH + PAD); inner.draw(c);
  } };
}

/** A header with the time and date, a rule, then the place. */
function dateBar(m, logicalW) {
  const cardW = cardWidth(logicalW), innerW = cardW - 2 * PAD;
  const time = m.clockTime, bigSize = m.timestampSize * 1.6;
  const clockText = time ?? m.timestamp;
  let clock = null;
  if (clockText != null) {
    const size = time != null ? bigSize : m.timestampSize;
    clock = clockItem(clockText, size, Math.min(innerW, textWidth(FACE.medium(size), clockText) + 2), m.textColor);
  }
  const date = time != null && m.clockDate && m.clockDate.trim()
    ? textItem(m.clockDate, m.timestampSize * 0.85, Math.max(60, innerW - (clock?.width ?? 0) - 21), m.textColor, 'medium') : null;
  const headerH = Math.max(clock?.height ?? 0, date?.height ?? 0);
  const ruleH = headerH > 0 ? 13 : 0;
  const inner = body(m, innerW, CARD_MAP, MAP_GAP, 0.5, (w) => buildItems({ ...m, timestamp: null }, w));
  const cardH = PAD + headerH + ruleH + inner.height + PAD;
  return { height: cardH + 2 * CARD_MARGIN, draw(c) {
    drawPanel(c, m, CARD_MARGIN, CARD_MARGIN, CARD_MARGIN + cardW, CARD_MARGIN + cardH, 10);
    c.translate(CARD_MARGIN + PAD, CARD_MARGIN + PAD);
    c.fillStyle = m.badgeColor;
    if (clock) withShift(c, 0, (headerH - clock.height) / 2, () => clock.draw(c));
    if (date && clock) {
      const x = clock.width + 9;
      c.fillStyle = m.badgeColor; c.fillRect(x, 4, 3, headerH - 8);
      withShift(c, x + 12, (headerH - date.height) / 2, () => date.draw(c));
    }
    if (ruleH > 0) { c.fillStyle = m.badgeColor; c.fillRect(0, headerH + 5, innerW, 1.5); }
    c.translate(0, headerH + ruleH); inner.draw(c);
  } };
}

/** Everything centred; a round map on top sits half above the panel. */
function centered(m, logicalW) {
  const cardW = cardWidth(logicalW), innerW = cardW - 2 * CARD_PAD;
  const onEdge = m.showMap && m.roundMap && mapSide(m) === 'top';
  if (!onEdge) {
    const inner = body(m, innerW, CARD_MAP, MAP_GAP, 0.5, (w) => buildItems(m, w, Infinity, true));
    const cardH = inner.height + 2 * CARD_PAD;
    return { height: cardH + 2 * CARD_MARGIN, draw(c) {
      drawPanel(c, m, CARD_MARGIN, CARD_MARGIN, CARD_MARGIN + cardW, CARD_MARGIN + cardH, 28);
      c.translate(CARD_MARGIN + CARD_PAD, CARD_MARGIN + CARD_PAD); inner.draw(c);
    } };
  }
  const items = buildItems(m, innerW, Infinity, true);
  const panelTop = CARD_MARGIN + CENTER_MAP / 2, textTop = CARD_MARGIN + CENTER_MAP + 4;
  const bottom = textTop + infoHeight(items, m.elementSpacing) + CARD_PAD;
  return { height: bottom + CARD_MARGIN, draw(c) {
    drawPanel(c, m, CARD_MARGIN, panelTop, CARD_MARGIN + cardW, bottom, 28);
    drawMap(c, m, CARD_MARGIN + (cardW - CENTER_MAP) / 2, CARD_MARGIN, CENTER_MAP, CENTER_MAP);
    drawItems(c, items, CARD_MARGIN + CARD_PAD, textTop, m.elementSpacing);
  } };
}

/** Translucent plate behind the map, when nothing else is switched on. */
function mapOnly(m) {
  const s = MAP_SIZE + 2 * PAD;
  return { height: s, draw(c) { c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(0, 0, s, s); drawMap(c, m, PAD, PAD, MAP_SIZE, MAP_SIZE); } };
}

function block(m, logicalW) {
  if (!hasInfo(m)) return m.showMap ? mapOnly(m) : null;
  switch (m.layout) {
    case 'compact': return compact(m, logicalW);
    case 'card': return card(m, logicalW);
    case 'big_clock': return bigClock(m, logicalW);
    case 'banner': return banner(m, logicalW);
    case 'date_bar': return dateBar(m, logicalW);
    case 'centered': return centered(m, logicalW);
    default: return open(m, logicalW, PAD, MAP_SIZE, MAP_GAP, m);
  }
}

// ---- public -------------------------------------------------------------------------------

/**
 * Draws the stamp into a canvas context whose area is areaW x areaH pixels, along the bottom or the top.
 * opts.scale overrides the stamp size; opts.short overrides the length that counts as 400 points.
 */
export function drawStamp(ctx, m, areaW, areaH, opts = {}) {
  if (areaW <= 0 || areaH <= 0) return 0;
  const scale = opts.scale ?? m.stampScale;
  const unit = (opts.short ?? Math.min(areaW, areaH)) / REF_SHORT;
  const b = block(m, areaW / (unit * scale));
  if (!b || b.height <= 0) return 0;
  ctx.save();
  if (!m.stampTop) ctx.translate(0, areaH);
  ctx.scale(unit * scale, unit * scale);
  if (!m.stampTop) ctx.translate(0, -b.height);
  b.draw(ctx);
  ctx.restore();
  return b.height * unit * scale;
}

/** How tall the stamp is, in pixels, as drawStamp paints it. */
export function stampHeight(m, areaW, areaH) {
  const scale = m.stampScale, unit = Math.min(areaW, areaH) / REF_SHORT;
  const b = block(m, areaW / (unit * scale));
  return b ? b.height * unit * scale : 0;
}

/** Stamps a finished picture drawn in a canvas context. */
export const applyToPhoto = (ctx, m, w, h) => drawStamp(ctx, m, w, h);

/** Redraws a canvas that covers the whole picture area (the live preview). */
export function drawLive(canvas, m, cssW, cssH, tilt = 0) {
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
  // Setting width/height throws the whole backing picture away, and Safari frees those slowly. Doing it every
  // second used up memory until Safari quietly drew the canvas at a lower resolution (a blurry stamp). So only on a real size change.
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!tilt) { drawStamp(ctx, m, cssW, cssH); return; }
  // The phone is turned: lay the stamp out on the picture as it will be saved (upright), then turn it back onto the screen.
  const odd = tilt % 180 !== 0, fw = odd ? cssH : cssW, fh = odd ? cssW : cssH;
  ctx.translate(cssW / 2, cssH / 2); ctx.rotate((-tilt * Math.PI) / 180); ctx.translate(-fw / 2, -fh / 2);
  drawStamp(ctx, m, fw, fh);
}

/** A point on the screen -> the same point on the upright picture (for taps). */
export function toUpright(x, y, cssW, cssH, tilt) {
  const odd = tilt % 180 !== 0, fw = odd ? cssH : cssW, fh = odd ? cssW : cssH;
  const a = (tilt * Math.PI) / 180, dx = x - cssW / 2, dy = y - cssH / 2;
  return { x: dx * Math.cos(a) - dy * Math.sin(a) + fw / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + fh / 2, fw, fh };
}

export { splitClock };
