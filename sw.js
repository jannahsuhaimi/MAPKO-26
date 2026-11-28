/* Service worker MAPKO'26: simpan fail aplikasi supaya berfungsi luar talian.
   - Halaman & kod: cuba internet dahulu (dapat versi terbaru), guna simpanan jika luar talian.
   - Bingkai & ikon: guna simpanan dahulu (cepat).
   Jika anda menukar gambar bingkai, naikkan nombor VERSION di bawah. */
var VERSION = 'mapko26-v1';
var CORE = [
  './', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest',
  'frames/biru-potret.webp', 'frames/biru-landskap.webp',
  'frames/kuning-potret.webp', 'frames/kuning-landskap.webp',
  'icons/logo.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;                       // muat naik (POST) tidak disentuh
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;        // Google Drive dll. tidak disentuh

  var isAsset = /\/(frames|icons)\//.test(url.pathname);
  if (isAsset) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    }));
    return;
  }

  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error());
    });
  }));
});
