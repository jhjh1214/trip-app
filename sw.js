// VERSION is written by tools/stamp.py from the contents of the files below.
const VERSION = 'e44d127500';
const ASSETS = ['./', './app.css', './app.js', './logic.js', './db.js', './manifest.webmanifest', './icons/180.png', './icons/192.png', './icons/512.png'];
const CACHE = 'trip-app-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('trip-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});

self.addEventListener('message', e => {
  if (e.data === 'update') self.skipWaiting();
  if (e.data === 'status') e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const found = await Promise.all(ASSETS.map(u => cache.match(u)));
    e.ports[0].postMessage({ version: VERSION, cached: found.every(Boolean) });
  })());
});
