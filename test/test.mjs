import { toMGRS, spaced, coordinateText, timestampText } from '../js/mgrs.js';
import { addExif } from '../js/exif.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// MGRS: same values as the Android app and known landmarks
assert.equal(spaced(toMGRS(14.58260, 120.97675)), '51P TS 82029 13129');   // Rizal Monument
assert.equal(spaced(toMGRS(51.5007, -0.1246)), '30U XC 99567 09427');       // Big Ben
assert.equal(spaced(toMGRS(-33.8568, 151.2153)), '56H LH 34900 52288');     // Sydney Opera House
assert.equal(spaced(toMGRS(0, 0)), '31N AA 66021 00000');
assert.equal(toMGRS(14.58260, 120.97675, 3), '51PTS820131');
assert.equal(coordinateText(14.5826, 120.97675, 'latlong'), 'Lat 14.582600 Long 120.976750');
assert.equal(timestampText(new Date(2026, 11, 5, 9, 7)), '2026/12/05 09:07');

// EXIF: write into a real JPEG (made by the test runner) and keep the picture intact
const src = fs.readFileSync(process.argv[2]);
const out = addExif(new Uint8Array(src), { lat: 14.5826, lon: -120.97675, alt: 12.5, date: new Date(2026, 11, 15, 13, 19, 5), fix: new Date(Date.UTC(2026, 11, 15, 5, 19, 3)) });
fs.writeFileSync(process.argv[3], out);
console.log('all JS checks passed');
