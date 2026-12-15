import { toMGRS, fromMGRS, parseCoordinates, spaced, coordinateText, timestampText } from '../js/mgrs.js';
import { addExif, readExif } from '../js/exif.js';
import { splitClock, formatDate } from '../js/templates.js';
import { mix, split, brightness } from '../js/colors.js';
import { pickPlace } from '../js/place.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// MGRS: same values as the Android app and known landmarks
assert.equal(spaced(toMGRS(14.58260, 120.97675)), '51P TS 82029 13129');   // Rizal Monument
assert.equal(spaced(toMGRS(51.5007, -0.1246)), '30U XC 99567 09427');       // Big Ben
assert.equal(spaced(toMGRS(-33.8568, 151.2153)), '56H LH 34900 52288');     // Sydney Opera House
assert.equal(spaced(toMGRS(0, 0)), '31N AA 66021 00000');
// MGRS back to coordinates, and a round trip over many places (both hemispheres)
{ const p = fromMGRS('51P TS 82029 13129'); assert.ok(Math.abs(p.lat - 14.5826) < 1e-4 && Math.abs(p.lon - 120.97675) < 1e-4); }
assert.equal(fromMGRS('99Z'), null); assert.equal(fromMGRS('hello'), null);
assert.equal(parseCoordinates('14.5826, 120.97675').kind, 'latlon');
assert.equal(parseCoordinates('31U DQ 48252 11954').kind, 'mgrs');
assert.equal(parseCoordinates('14.5 S 120.9 W').lat, -14.5);
for (let i = 0; i < 3000; i++) {
  const lat = -79.9 + ((i * 7919) % 16380) / 100, lon = -179.9 + ((i * 104729) % 35980) / 100;
  const m = toMGRS(lat, lon), p = fromMGRS(m);
  // the square's middle is within a metre of the point (right on a zone or band edge it can land in the next square)
  const metres = p && Math.hypot((p.lat - lat) * 111320, (p.lon - lon) * 111320 * Math.cos((lat * Math.PI) / 180));
  assert.ok(p && metres < 1, 'round trip ' + m);
}
// address: a barangay wins in the Philippines (real OpenStreetMap answers)
const ph = (o) => ({ country_code: 'ph', ...o });
assert.equal(pickPlace(ph({ suburb: 'Quiapo', neighbourhood: 'Barangay 383', quarter: 'Barangay 307' })), 'Barangay 383');
assert.equal(pickPlace(ph({ suburb: 'Ermita' })), 'Ermita');
assert.equal(pickPlace(ph({ quarter: 'Urdaneta' })), 'Urdaneta');
assert.equal(pickPlace(ph({ neighbourhood: 'Pantal West', quarter: 'Barangay IV', village: 'Calmay' })), 'Barangay IV');
assert.equal(pickPlace(ph({ suburb: 'Poblacion', village: 'Calmay' })), 'Calmay');
assert.equal(pickPlace({ country_code: 'us', suburb: 'Downtown', neighbourhood: 'Block 5' }), 'Downtown');
assert.equal(toMGRS(14.58260, 120.97675, 3), '51PTS820131');
assert.equal(coordinateText(14.5826, 120.97675, 'latlong'), 'Lat 14.582600 Long 120.976750');
assert.equal(timestampText(new Date(2026, 11, 5, 9, 7)), '2026/12/05 09:07');

// EXIF: write into a real JPEG (made by the test runner) and keep the picture intact
const src = fs.readFileSync(process.argv[2]);
const out = addExif(new Uint8Array(src), { lat: 14.5826, lon: -120.97675, alt: 12.5, date: new Date(2026, 11, 15, 13, 19, 5), fix: new Date(Date.UTC(2026, 11, 15, 5, 19, 3)) });
fs.writeFileSync(process.argv[3], out);

// reading it back
const back = readExif(out);
assert.ok(Math.abs(back.lat - 14.5826) < 1e-5 && Math.abs(back.lon + 120.97675) < 1e-5, JSON.stringify(back));
assert.equal(back.alt, 12.5);
assert.equal(back.date.getTime(), new Date(2026, 11, 15, 13, 19, 5).getTime());
assert.deepEqual(readExif(new Uint8Array(src)), {});       // a file with no EXIF reads as empty

// date formats and clock split, like the Android app
const d = new Date(2026, 11, 5, 15, 7, 9);
assert.equal(formatDate('yyyy/MM/dd HH:mm', d), '2026/12/05 15:07');
assert.equal(formatDate('MM/dd/yyyy hh:mm a', d), '12/05/2026 03:07 PM');
assert.equal(formatDate('EEE, dd MMM yyyy HH:mm:ss', d), 'Sat, 05 Dec 2026 15:07:09');
assert.deepEqual(splitClock('yyyy/MM/dd HH:mm'), ['yyyy/MM/dd', 'HH:mm']);
assert.deepEqual(splitClock('EEE, dd MMM yyyy HH:mm:ss Z'), ['EEE, dd MMM yyyy Z', 'HH:mm:ss']);

// colours
assert.equal(mix(0, 0.5), '#ff0000'); assert.equal(mix(120, 0), '#ffffff'); assert.equal(mix(240, 1), '#000000');
const [hue, shade] = split('#22D39F');
assert.ok(Math.abs(split(mix(hue, shade))[0] - hue) < 1.5, 'hue survives a round trip');
assert.ok(brightness('#ffffff') > 0.99 && brightness('#000000') === 0);
console.log('all JS checks passed');
