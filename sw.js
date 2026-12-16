/* My Food Guide — service worker.
   Online: always loads the newest version (and saves it for offline).
   Offline (or very slow network): uses the saved copy. */
const CACHE = 'mfg-v12';
const ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'data.js', 'icons.js', 'manifest.json',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const net = fetch(req.mode === 'navigate' ? 'index.html' : req.url, { cache: 'no-cache' })
      .then(res => { if (res && res.ok) cache.put(key, res.clone()); return res; });
    const saved = cache.match(key, { ignoreSearch: true });
    try {
      // Wait up to 4 s for the network, then fall back to the saved copy.
      return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
    } catch (err) {
      const hit = await saved;
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      try { return await net; } catch (x) {
        return new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    }
  }));
});
