/* TLC PWA: only fingerprinted Vite entry JS/CSS, never HTML, API, media or CRM data.
 * No forced activation or page reload: existing clients finish on their own version. */
const CACHE = 'tlc-public-entry-v1';
const PREFIX = 'tlc-public-entry-';
const MAX_ENTRIES = 12;

function isPublicAsset(request) {
  const url = new URL(request.url);
  return request.method === 'GET' && url.origin === self.location.origin &&
    !url.search && !request.headers.has('authorization') &&
    ((request.destination === 'script' && /^\/assets\/index-[A-Za-z0-9_-]{8,}\.js$/.test(url.pathname)) ||
     (request.destination === 'style' && /^\/assets\/index-[A-Za-z0-9_-]{8,}\.css$/.test(url.pathname)));
}
function cacheable(request, response) {
  const type = response.headers.get('content-type') || '';
  const control = response.headers.get('cache-control') || '';
  const vary = response.headers.get('vary') || '';
  return response.status === 200 && !response.redirected && response.type === 'basic' &&
    /\bpublic\b/i.test(control) && /\bimmutable\b/i.test(control) &&
    !/\b(private|no-store|no-cache)\b/i.test(control) &&
    !/(cookie|authorization|\*)/i.test(vary) &&
    (request.destination === 'script' ? /(?:javascript|ecmascript)/i.test(type) : /^text\/css\b/i.test(type));
}
async function publicAsset(request) {
  // The cached representation is fetched anonymously. A protected preview may
  // require cookies: fall back to the original request without storing it.
  const key = new Request(request, { credentials: 'omit' });
  let cache;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) return hit;
  } catch { /* storage disabled/quota exceeded: continue online */ }
  let response;
  try {
    response = await fetch(key);
  } catch {
    return fetch(request);
  }
  if (!cacheable(request, response)) return fetch(request);
  if (cache) {
    try {
      await cache.put(key, response.clone());
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old);
    } catch { /* caching must never block the application */ }
  }
  return response;
}
self.addEventListener('fetch', event => {
  if (isPublicAsset(event.request)) event.respondWith(publicAsset(event.request));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).catch(() => {}));
});
