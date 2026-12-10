// Service worker for the office shell.
// Only static files are cached. Anything under /api/ always goes to the network,
// so the gate stays exactly as it is: no cached data, no stale state, and no
// read or write that the server did not answer live.
const SHELL_CACHE = 'sn-shell-v1';
const SHELL_FILES = [
  './',
  'static/styles.css',
  'static/data.js',
  'static/config.js',
  'static/app.js',
  'static/army3d.js',
  'static/offline.html',
  'static/icon-192.png',
  'static/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // The API is never cached: the server decides every answer.
  if (url.pathname.includes('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('./').then((hit) => hit || caches.match('static/offline.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
      }
      return res;
    }).catch(() => caches.match('static/offline.html')))
  );
});
