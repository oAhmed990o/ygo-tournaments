// Offline support: show the newest copy when online, the saved copy when offline.
// __BUILD__ is replaced with the version at build time, so every release gets a fresh cache automatically.
const CACHE = 'ytm-live-1.1.0-a9fd515';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
// The page asks the new version to take over when the user presses "Reload" on the update message.
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ytm-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  // the test version lives in /next/ and has its own worker; the live worker leaves it alone
  if (!u.pathname.startsWith(new URL('./', self.registration.scope).pathname) || (u.pathname.includes('/next/') && !self.registration.scope.includes('/next/'))) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))));
});
