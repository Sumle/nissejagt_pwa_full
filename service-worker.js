const CACHE = 'nissejagt-v3';
const ASSETS = ['./', './index.html', './styles.css', './script.js', './manifest.webmanifest', './assets/logo.svg', './assets/icons/icon.png', './assets/images/nisserogjulemand.png'];
self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
    self.skipWaiting();
});
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
    const url = new URL(e.request.url);
    if (url.origin === location.origin) {
        e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
    }
});