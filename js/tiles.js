// The map styles the app can draw. Every one loads over https and allows being drawn into a picture (CORS),
// which the stamp's mini map needs. A style is one or more layers drawn on top of each other (a hybrid is
// satellite pictures with a layer of road and place names above).
import { settings as S } from './settings.js';

const esri = (path) => (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/${path}/MapServer/tile/${z}/${y}/${x}`;
const google = (lyrs) => (z, x, y) => `https://mt${(x + y) % 4}.google.com/vt/lyrs=${lyrs}&x=${x}&y=${y}&z=${z}`;
const clarity = (z, x, y) => `https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export const MAP_STYLES = [
  { key: 'osm', label: 'OpenStreetMap', max: 19, attr: '© OpenStreetMap contributors',
    layers: [(z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`] },
  { key: 'topo', label: 'OpenTopoMap (terrain)', max: 17, attr: '© OpenTopoMap (CC-BY-SA), © OpenStreetMap',
    layers: [(z, x, y) => `https://${'abc'[(x + y) % 3]}.tile.opentopomap.org/${z}/${x}/${y}.png`] },
  { key: 'cyclosm', label: 'CyclOSM (roads and paths)', max: 19, attr: '© CyclOSM, © OpenStreetMap contributors',
    layers: [(z, x, y) => `https://a.tile-cyclosm.openstreetmap.fr/cyclosm/${z}/${x}/${y}.png`] },
  { key: 'esritopo', label: 'Esri World Topo', max: 17, attr: '© Esri, HERE, Garmin, OpenStreetMap contributors',
    layers: [esri('World_Topo_Map')] },
  { key: 'esrisat', label: 'Esri Satellite', max: 17, attr: '© Esri, Maxar, Earthstar Geographics',
    layers: [clarity] },
  { key: 'esrihybrid', label: 'Esri Satellite + labels (hybrid)', max: 17, attr: '© Esri, Maxar, Earthstar Geographics',
    layers: [clarity, esri('Reference/World_Transportation'), esri('Reference/World_Boundaries_and_Places')] },
  { key: 'gsat', label: 'Google Satellite', max: 20, attr: 'Map data © Google',
    layers: [google('s')] },
  { key: 'ghybrid', label: 'Google Hybrid (satellite + labels)', max: 20, attr: 'Map data © Google',
    layers: [google('y')] },
  { key: 'groad', label: 'Google Roadmap', max: 20, attr: 'Map data © Google',
    layers: [google('m')] },
  { key: 'gterrain', label: 'Google Terrain', max: 20, attr: 'Map data © Google',
    layers: [google('p')] },
];

export const styleOf = (key = S.mapStyle) => MAP_STYLES.find((m) => m.key === key) || MAP_STYLES[0];
