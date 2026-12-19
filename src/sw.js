// Vite injects the complete production shell. Never cache runtime responses.
const scope = self.registration.scope;
const prefix = `timechain-shell:${scope}:`;
const version = `${prefix}__VERSION__`;
const files = new Set(__FILES__.map((file) => new URL(file, scope).href));
const index = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(version)
      .then((cache) =>
        cache.addAll(Array.from(files, (url) => new Request(url, { cache: 'reload', redirect: 'error' }))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== version)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range') || request.headers.has('authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  url.hash = '';
  // Routes live in the fragment. Never return HTML for an API path or failed asset.
  const navigation = request.mode === 'navigate';
  if (navigation) {
    url.search = '';
    if (url.href !== scope && url.href !== index) return;
    event.respondWith((async () => {
      try {
        const fresh = await fetch(new Request(index, { cache: 'no-cache' }));
        if (fresh.ok) return fresh;
      } catch {
        // Offline or unreachable — fall back to the cached shell below.
      }
      const cached = await caches.match(index, { cacheName: version });
      return cached || fetch(request);
    })());
    return;
  }
  if (!files.has(url.href) || url.href === index) return;

  event.respondWith((async () => {
    const cached = await caches.match(url.href, { cacheName: version });
    return cached || fetch(request);
  })());
});
