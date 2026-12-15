// Writes GPS position and time into a JPEG's EXIF data, so the photo carries its location like the Android app's.

const enc = new TextEncoder();
const ascii = (s) => { const b = new Uint8Array(s.length + 1); b.set(enc.encode(s)); return b; };

function rationals(list) {
  const b = new Uint8Array(list.length * 8), v = new DataView(b.buffer);
  list.forEach(([n, d], i) => { v.setUint32(i * 8, n); v.setUint32(i * 8 + 4, d); });
  return b;
}
function dms(deg) {
  deg = Math.abs(deg);
  const d = Math.floor(deg), m = Math.floor((deg - d) * 60);
  const s = Math.round(((deg - d) * 60 - m) * 60 * 10000);
  return [[d, 1], [m, 1], [s, 10000]];
}
const long = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };

// entry: {tag, type, count, bytes}.  type 1 byte, 2 ascii, 4 long, 5 rational
const ifdSize = (es) => 2 + es.length * 12 + 4 + es.reduce((s, e) => s + (e.bytes.length > 4 ? e.bytes.length + (e.bytes.length & 1) : 0), 0);

function writeIFD(view, bytes, at, entries) {
  entries = [...entries].sort((a, b) => a.tag - b.tag);
  view.setUint16(at, entries.length);
  let data = at + 2 + entries.length * 12 + 4;
  entries.forEach((e, i) => {
    const p = at + 2 + i * 12;
    view.setUint16(p, e.tag); view.setUint16(p + 2, e.type); view.setUint32(p + 4, e.count);
    if (e.bytes.length <= 4) bytes.set(e.bytes, p + 8);
    else { view.setUint32(p + 8, data); bytes.set(e.bytes, data); data += e.bytes.length + (e.bytes.length & 1); }
  });
  view.setUint32(at + 2 + entries.length * 12, 0);
}

/** info: {lat, lon, alt (optional), date: Date, fix: Date (optional, time of the GPS fix)} */
export function exifSegment(info) {
  const p2 = (n) => String(n).padStart(2, '0');
  const d = info.date;
  const local = `${d.getFullYear()}:${p2(d.getMonth() + 1)}:${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  const fix = info.fix || d;
  const utcDay = `${fix.getUTCFullYear()}:${p2(fix.getUTCMonth() + 1)}:${p2(fix.getUTCDate())}`;

  const gps = [];
  if (info.lat != null && info.lon != null) {
    gps.push({ tag: 1, type: 2, count: 2, bytes: ascii(info.lat >= 0 ? 'N' : 'S') });
    gps.push({ tag: 2, type: 5, count: 3, bytes: rationals(dms(info.lat)) });
    gps.push({ tag: 3, type: 2, count: 2, bytes: ascii(info.lon >= 0 ? 'E' : 'W') });
    gps.push({ tag: 4, type: 5, count: 3, bytes: rationals(dms(info.lon)) });
    if (info.alt != null && isFinite(info.alt)) {
      gps.push({ tag: 5, type: 1, count: 1, bytes: new Uint8Array([info.alt >= 0 ? 0 : 1]) });
      gps.push({ tag: 6, type: 5, count: 1, bytes: rationals([[Math.round(Math.abs(info.alt) * 100), 100]]) });
    }
    gps.push({ tag: 7, type: 5, count: 3, bytes: rationals([[fix.getUTCHours(), 1], [fix.getUTCMinutes(), 1], [fix.getUTCSeconds(), 1]]) });
    gps.push({ tag: 29, type: 2, count: 11, bytes: ascii(utcDay) });
  }
  const exif = [{ tag: 0x9003, type: 2, count: 20, bytes: ascii(local) }];
  const software = ascii('GeoCapture');

  // Layout: header 8, IFD0, Exif IFD, GPS IFD
  const ifd0At = 8;
  const ifd0 = (exifAt, gpsAt) => [
    { tag: 0x0131, type: 2, count: software.length, bytes: software },
    { tag: 0x8769, type: 4, count: 1, bytes: long(exifAt) },
    ...(gps.length ? [{ tag: 0x8825, type: 4, count: 1, bytes: long(gpsAt) }] : []),
  ];
  const ifd0Size = ifdSize(ifd0(0, 0));
  const exifAt = ifd0At + ifd0Size;
  const gpsAt = exifAt + ifdSize(exif);
  const total = gpsAt + (gps.length ? ifdSize(gps) : 0);

  const tiff = new Uint8Array(total), view = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d, 0, 0x2a]); view.setUint32(4, 8);
  writeIFD(view, tiff, ifd0At, ifd0(exifAt, gpsAt));
  writeIFD(view, tiff, exifAt, exif);
  if (gps.length) writeIFD(view, tiff, gpsAt, gps);

  const seg = new Uint8Array(2 + 2 + 6 + total), sv = new DataView(seg.buffer);
  sv.setUint16(0, 0xffe1); sv.setUint16(2, 2 + 6 + total);
  seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
  seg.set(tiff, 10);
  return seg;
}

/** Puts the EXIF block right after the JPEG start marker and drops any older EXIF block. */
export function addExif(jpeg, info) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Not a JPEG');
  const seg = exifSegment(info);
  let pos = 2;
  const keep = [];
  while (pos + 4 <= jpeg.length && jpeg[pos] === 0xff && jpeg[pos] !== 0xda) {
    const marker = jpeg[pos + 1];
    if (marker === 0xda) break;
    const len = (jpeg[pos + 2] << 8) | jpeg[pos + 3];
    const isExif = marker === 0xe1 && jpeg[pos + 4] === 0x45 && jpeg[pos + 5] === 0x78;
    if (!isExif) keep.push(jpeg.subarray(pos, pos + 2 + len));
    pos += 2 + len;
  }
  const rest = jpeg.subarray(pos);
  const out = new Uint8Array(2 + seg.length + keep.reduce((s, k) => s + k.length, 0) + rest.length);
  let o = 0;
  out.set([0xff, 0xd8], o); o += 2;
  out.set(seg, o); o += seg.length;
  keep.forEach((k) => { out.set(k, o); o += k.length; });
  out.set(rest, o);
  return out;
}

// ---- reading ------------------------------------------------------------------------------

/** Reads the date taken and GPS position out of a JPEG. Returns {date, lat, lon, alt}; missing parts are left out. */
export function readExif(b) {
  const out = {};
  try {
    if (b[0] !== 0xff || b[1] !== 0xd8) return out;
    let pos = 2;
    while (pos + 4 <= b.length && b[pos] === 0xff) {
      const marker = b[pos + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const len = (b[pos + 2] << 8) | b[pos + 3];
      if (marker === 0xe1 && b[pos + 4] === 0x45 && b[pos + 5] === 0x78 && b[pos + 6] === 0x69 && b[pos + 7] === 0x66) {
        parseTiff(b.subarray(pos + 10, pos + 2 + len), out);
        break;
      }
      pos += 2 + len;
    }
  } catch { /* a damaged block: use what was read */ }
  return out;
}

function parseTiff(t, out) {
  const le = t[0] === 0x49, v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
  const read = (at) => {
    const map = {};
    const n = u16(at);
    for (let i = 0; i < n; i++) {
      const p = at + 2 + i * 12, type = u16(p + 2), count = u32(p + 4);
      const size = (SIZE[type] || 1) * count;
      map[u16(p)] = { type, count, at: size > 4 ? u32(p + 8) : p + 8 };
    }
    return map;
  };
  const text = (e) => { let s = ''; for (let i = 0; i < e.count - 1; i++) s += String.fromCharCode(t[e.at + i]); return s; };
  const rat = (e, i = 0) => u32(e.at + i * 8) / (u32(e.at + i * 8 + 4) || 1);
  const dms = (e) => rat(e, 0) + rat(e, 1) / 60 + rat(e, 2) / 3600;

  const ifd0 = read(u32(4));
  const exif = ifd0[0x8769] ? read(u32(ifd0[0x8769].at)) : {};
  const stamp = exif[0x9003] || ifd0[0x0132];
  if (stamp) {
    const m = text(stamp).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
    if (m) out.date = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  }
  if (ifd0[0x8825]) {
    const gps = read(u32(ifd0[0x8825].at));
    if (gps[2] && gps[4] && gps[1] && gps[3]) {
      const lat = dms(gps[2]) * (text(gps[1]) === 'S' ? -1 : 1), lon = dms(gps[4]) * (text(gps[3]) === 'W' ? -1 : 1);
      if (isFinite(lat) && isFinite(lon) && !(lat === 0 && lon === 0)) { out.lat = lat; out.lon = lon; }
    }
    if (gps[6]) out.alt = rat(gps[6]) * (gps[5] && t[gps[5].at] === 1 ? -1 : 1);
  }
}
