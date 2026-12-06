/* Orbit Calendar service worker — offline shell + immutable release caches.
 * Strategy:
 *  - shell + active release: cache-first, network fallback (always works offline)
 *  - releases/*: cache-first forever (immutable versioned assets)
 *  - versions.json: network-only, and only fetched after explicit user consent
 * The app, not the service worker, decides when to check for updates.
 */
const SHELL_CACHE = 'orbit-shell-v1';
const INITIAL_RELEASE = '1.5.2';
const RELEASE_CACHE = v => `orbit-release-${v}`;
const SHELL_FILES = ['./', './index.html', './boot.js', './boot.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];
const RELEASE_FILES = ["app.js","backup.js","core.js","dev-repo.js","feedback.js","files.js","history.js","i18n.js","index.html","jsQR.js","qrcode.min.js","release-assets.js","sounds.js","storage.js","styles.css","sync.js","sounds/bell.wav","sounds/chime.wav","sounds/double.wav","sounds/drop.wav","sounds/marimba.wav","sounds/paper.wav","sounds/ping.wav","sounds/pulse.wav","sounds/rise.wav","sounds/soft.wav","sounds/sweep.wav"];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL_FILES);
    const rel = await caches.open(RELEASE_CACHE(INITIAL_RELEASE));
    await rel.addAll(RELEASE_FILES.map(f => `./releases/${INITIAL_RELEASE}/${f}`));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep all orbit-release-* caches: they are the rollback safety net.
    // Remove only unrelated/obsolete caches from older app identities.
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('orbit-') && k !== SHELL_CACHE && !k.startsWith('orbit-release-')).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/versions.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }
  event.respondWith(cacheFirst(req));
});
async function cacheFirst(req) {
  const bypass = req.cache === 'no-store' || req.cache === 'reload';
  const cached = bypass ? null : await caches.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok) {
      const url = new URL(req.url);
      const m = url.pathname.match(/\/releases\/(\d+\.\d+\.\d+)\//);
      const cacheName = m ? RELEASE_CACHE(m[1]) : SHELL_CACHE;
      const cache = await caches.open(cacheName);
      await cache.put(req, res.clone());
    }
    return res;
  } catch {
    if (req.mode === 'navigate') {
      const shell = await caches.open(SHELL_CACHE);
      return (await shell.match('./index.html')) || (await shell.match('./')) || new Response('Offline', { status: 503 });
    }
    return new Response('Offline resource unavailable', { status: 503 });
  }
}
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = new URL('./', self.location.href).href;
    for (const client of all) { if (client.url.startsWith(target) && 'focus' in client) return client.focus(); }
    if (self.clients.openWindow) return self.clients.openWindow(target);
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
