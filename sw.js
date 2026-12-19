// Service worker : l'app fonctionne entièrement hors connexion.
const VERSION = 'organiz-v1.0.0';
const ASSETS = [
  './',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './index.html',
  './js/app.js',
  './js/assistant.js',
  './js/components.js',
  './js/dates.js',
  './js/db.js',
  './js/drag.js',
  './js/forms.js',
  './js/io.js',
  './js/lock.js',
  './js/model.js',
  './js/nlp.js',
  './js/notify.js',
  './js/recur.js',
  './js/settings.js',
  './js/sheets.js',
  './js/ui.js',
  './js/views/agenda.js',
  './js/views/more.js',
  './js/views/projects.js',
  './js/views/tasks.js',
  './js/views/today.js',
  './manifest.webmanifest',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Cache d'abord, puis mise à jour en arrière-plan
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return cached || (await network) || (req.mode === 'navigate' ? cache.match('./') : Response.error());
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
