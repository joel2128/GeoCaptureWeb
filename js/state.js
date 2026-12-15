export const VERSION = '0.10.1';
// What the app knows right now. The stamp is built from this and the settings.
export const st = {
  fix: null,       // {lat, lon, acc, alt, time}
  address: null,
  map: null,       // square map picture
  mapWide: null,   // wide map picture, for layouts with the map across the stamp
  facing: 'environment',   // which camera is on
  site: null,      // name of a saved site the position is inside
};
