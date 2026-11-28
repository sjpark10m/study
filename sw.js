// Network-first service worker: works offline with the last copy, never serves stale code when online.
const CACHE = 'study-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});

// Web push (used once the live backend is connected)
self.addEventListener('push', (e) => {
  const data = e.data ? e.data.json() : { title: 'Study', body: '' };
  e.waitUntil(self.registration.showNotification(data.title || 'Study', { body: data.body || '', icon: 'icons/icon-180.png', tag: data.tag }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('./'))));
});
