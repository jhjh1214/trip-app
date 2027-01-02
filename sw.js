// VERSION is written by tools/stamp.py from the contents of the files below.
const VERSION = '6cf392cdde';
const ASSETS = ['./', './app.css', './app.js', './screens.js', './store.js', './html.js', './art.js', './logic.js', './edit.js', './editscreens.js', './money.js', './moneyscreens.js', './parts.js', './weather.js', './weatherscreens.js', './db.js', './manifest.webmanifest', './icons/180.png', './icons/192.png', './icons/512.png', './fonts/dela.woff2', './fonts/maru.woff2', './fonts/maru-bold.woff2', './fonts/OFL.txt', './art/asanoha.svg', './art/ichimatsu.svg', './art/ink.svg', './art/kasumi.svg', './art/seigaiha.svg', './art/shippo.svg', './art/yagasuri.svg'];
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
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const stored = async () => (await (await caches.open(CACHE)).match(key, { ignoreSearch: true })) || caches.match(key, { ignoreSearch: true });
  e.respondWith((async () => {
    const hit = await stored();
    if (hit) return hit;
    try { return await fetch(e.request); } catch (error) { // no signal: a busy phone can miss a stored file once, so look again
      for (const wait of [100, 400, 1000]) {
        await new Promise(ok => setTimeout(ok, wait));
        const late = await stored();
        if (late) return late;
      }
      throw error;
    }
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
