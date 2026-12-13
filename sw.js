/* Orbit Calendar service worker — offline shell + immutable release caches.
 * Strategy:
 *  - shell + active release: cache-first, network fallback (always works offline)
 *  - releases/*: cache-first forever (immutable versioned assets)
 *  - versions.json: network-only, and only fetched after explicit user consent
 * The app, not the service worker, decides when to check for updates.
 * 1.5.6: release caches are bounded (keep-set + newest few) so mobile storage
 * quota is never exhausted by an ever-growing rollback net.
 */
const SHELL_CACHE = 'orbit-shell-v1';
const INITIAL_RELEASE = '1.6.2';
const RELEASE_CACHE = v => `orbit-release-${v}`;
const MAX_RELEASE_CACHES = 9;
let keepVersions = null;
const SHELL_FILES = ['./', './index.html', './boot.js', './boot.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];
const RELEASE_FILES = ["app.js","backup.js","core.js","dev-repo.js","feedback.js","files.js","history.js","i18n.js","index.html","jsQR.js","pq.js","qrcode.min.js","release-assets.js","release-vk.json","sounds.js","storage.js","styles.css","sync.js","sounds/bell.wav","sounds/chime.wav","sounds/double.wav","sounds/drop.wav","sounds/marimba.wav","sounds/ping.wav","sounds/pulse.wav","sounds/rise.wav","sounds/soft.wav","sounds/sweep.wav"];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL_FILES);
    const rel = await caches.open(RELEASE_CACHE(INITIAL_RELEASE));
    await rel.addAll(RELEASE_FILES.map(f => `./releases/${INITIAL_RELEASE}/${f}`));
    await self.skipWaiting();
  })());
});
async function pruneReleaseCaches() {
  const keys = await caches.keys();
  const rel = keys.filter(k => k.startsWith('orbit-release-'));
  const keep = new Set((keepVersions || []).map(v => RELEASE_CACHE(v)));
  keep.add(RELEASE_CACHE(INITIAL_RELEASE));
  const ver = k => k.slice('orbit-release-'.length);
  const extra = rel.filter(k => !keep.has(k)).sort((a, b) => ver(b).localeCompare(ver(a), undefined, { numeric: true }));
  const allowedExtra = Math.max(0, MAX_RELEASE_CACHES - keep.size);
  await Promise.all(extra.slice(allowedExtra).map(k => caches.delete(k)));
}
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Remove unrelated/obsolete caches from older app identities, then bound
    // the release caches to the keep-set + newest few (rollback safety net).
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('orbit-') && k !== SHELL_CACHE && !k.startsWith('orbit-release-')).map(k => caches.delete(k)));
    await pruneReleaseCaches();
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
  if (event.data?.type === 'orbit-keep-versions' && Array.isArray(event.data.versions)) {
    keepVersions = event.data.versions;
    event.waitUntil(pruneReleaseCaches());
  }
});
