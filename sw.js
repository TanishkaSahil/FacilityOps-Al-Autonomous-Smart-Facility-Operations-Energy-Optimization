/* FacilityOps AI — Offline Service Worker (GitHub Pages subpath-safe) */
const CACHE_NAME = 'facilityops-ai-v1';
const ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './manifest.json',
  './assets/icon.svg',
  './css/styles.css',
  './js/db.js',
  './js/charts.js',
  './js/agents.js',
  './js/views.js',
  './js/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Never cache live API / SSE requests
  if (req.method !== 'GET' || url.pathname.includes('/api/')) {
    return;
  }
  // Network-first with cache fallback so updates arrive immediately yet offline works
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./dashboard.html')))
  );
});
