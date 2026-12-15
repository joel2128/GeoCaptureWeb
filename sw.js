// Keeps the app itself available offline. Photos, maps and addresses are never cached here.
const CACHE = 'geocapture-v21';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/mgrs.js', 'js/exif.js',
  'js/stamp.js', 'js/tilecache.js', 'js/geo.js', 'js/colors.js', 'js/templates.js', 'js/settings.js', 'js/model.js', 'js/state.js', 'js/thumbs.js', 'js/panel.js', 'js/source.js', 'js/sites.js', 'js/import.js', 'js/record.js', 'js/store.js', 'js/gallery.js', 'js/photomap.js', 'js/picker.js', 'js/place.js', 'js/tiles.js', 'js/stylemenu.js', 'js/search.js', 'js/orient.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first, so updates arrive straight away; the cache is only the fallback when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});
