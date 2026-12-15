// Every colour from two numbers: a hue (0 to 360) and a shade (0 white, 0.5 the pure hue, 1 black).
// Same mixing as the Android app's ColorMix. Colours are '#rrggbb' strings.
const hex2 = (v) => v.toString(16).padStart(2, '0');
export const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function mix(hue, shade) {
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][Math.min(Math.floor(h), 5)];
  const s = Math.min(Math.max(shade, 0), 1);
  const ch = (c) => {
    const v = s < 0.5 ? 1 + (c - 1) * (s * 2) : c * (1 - (s - 0.5) * 2);
    return Math.min(Math.max(Math.round(v * 255), 0), 255);
  };
  return '#' + hex2(ch(r)) + hex2(ch(g)) + hex2(ch(b));
}

/** The slider positions closest to a colour, to place the thumbs. */
export function split(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hue = 0;
  if (d !== 0) {
    if (max === r) hue = ((g - b) / d + 6) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return [hue * 60, Math.min(Math.max(1 - (max + min) / 2, 0), 1)];
}

/** How bright a colour looks, 0 to 1. */
export function brightness(hex) {
  const [r, g, b] = toRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
