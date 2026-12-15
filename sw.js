const V = 'tt-v3.1';
const FILES = ['./', './index.html', './styles.css', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './js/main.js', './js/calc.js', './js/data.js', './js/store.js', './js/ui.js', './js/chart.js', './js/state.js',
  './js/views/log.js', './js/views/train.js', './js/views/program.js', './js/views/progress.js', './js/views/comp.js', './js/views/settings.js'];
// A new version installs in the background and waits; the page shows "new version ready" and sends SKIP to activate it.
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES))));
self.addEventListener('message', e => { if (e.data === 'SKIP') self.skipWaiting(); });
self.addEventListener('activate', e =>
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
// Network first (updates arrive on reload); the cache is the offline fallback.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
