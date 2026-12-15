// The map styles the app can draw. Every one loads over https and allows being drawn into a picture (CORS),
// which the stamp's mini map needs. Taken from the ATAK map list, keeping only the ones that are free to use from a public
// web page: Google and Bing tiles are left out because their terms do not allow using them outside their own SDKs.
import { settings as S } from './settings.js';

export const MAP_STYLES = [
  { key: 'osm', label: 'OpenStreetMap', max: 19, attr: '© OpenStreetMap contributors',
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` },
  { key: 'topo', label: 'OpenTopoMap (terrain)', max: 17, attr: '© OpenTopoMap (CC-BY-SA), © OpenStreetMap',
    url: (z, x, y) => `https://${'abc'[(x + y) % 3]}.tile.opentopomap.org/${z}/${x}/${y}.png` },
  { key: 'cyclosm', label: 'CyclOSM (roads and paths)', max: 19, attr: '© CyclOSM, © OpenStreetMap contributors',
    url: (z, x, y) => `https://a.tile-cyclosm.openstreetmap.fr/cyclosm/${z}/${x}/${y}.png` },
  { key: 'esritopo', label: 'Esri World Topo', max: 17, attr: '© Esri, HERE, Garmin, OpenStreetMap contributors',
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}` },
  { key: 'esrisat', label: 'Esri Satellite (Clarity)', max: 17, attr: '© Esri, Maxar, Earthstar Geographics',
    url: (z, x, y) => `https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}` },
];

export const styleOf = (key = S.mapStyle) => MAP_STYLES.find((m) => m.key === key) || MAP_STYLES[0];
export const nextStyleKey = () => MAP_STYLES[(MAP_STYLES.findIndex((m) => m.key === styleOf().key) + 1) % MAP_STYLES.length].key;
