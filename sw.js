// sigsegv offline shell + update flow.
// bump CACHE on every deploy that changes shell files: a new cache name
// forces a fresh shell precache, and activate purges every older cache.
// navigations and code (html/js/css/manifest) are network-first so a new
// deploy reaches cached/installed clients on the next load, with the cache
// as offline fallback. icons are cache-first (they rarely change).
const CACHE = 'sigsegv-v33-xp-drift-fusion-bubble';
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'game.js',
  'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
function networkFirst(req) {
  return fetch(req).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then(hit => hit || caches.match('index.html')));
}
function cacheFirst(req) {
  return caches.match(req, { ignoreSearch: true }).then(hit =>
    hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    }));
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const code = e.request.mode === 'navigate' ||
    /\.(?:html|js|css|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
  e.respondWith(code ? networkFirst(e.request) : cacheFirst(e.request));
});
