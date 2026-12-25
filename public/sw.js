/* TLC PWA: only fingerprinted Vite entry JS/CSS, never HTML, API, media or CRM data.
 * No forced activation or page reload: existing clients finish on their own version. */
const CACHE = 'tlc-public-entry-v2';
const PREFIX = 'tlc-public-entry-';
const MAX_ENTRIES = 12;

// Honor explicit network/validation requests; partial representations are not full assets.
function mustBypassCache(request) {
  const headers = request.headers;
  return ['no-store', 'reload', 'no-cache', 'only-if-cached'].includes(request.cache) ||
    ['range', 'if-range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since'].some(name => headers.has(name)) ||
    /(?:no-store|no-cache|max-age\s*=\s*0)/i.test(headers.get('cache-control') || '') ||
    /no-cache/i.test(headers.get('pragma') || '');
}

function isPublicAsset(request) {
  const url = new URL(request.url);
  return request.method === 'GET' && url.origin === self.location.origin &&
    !url.search && !request.headers.has('authorization') && !mustBypassCache(request) &&
    ((request.destination === 'script' && /^\/assets\/index-[A-Za-z0-9_-]{8,}\.js$/.test(url.pathname)) ||
     (request.destination === 'style' && /^\/assets\/index-[A-Za-z0-9_-]{8,}\.css$/.test(url.pathname)));
}
function cacheable(request, response) {
  const type = response.headers.get('content-type') || '';
  const control = response.headers.get('cache-control') || '';
  const vary = response.headers.get('vary') || '';
  return response.status === 200 && !response.redirected && response.type === 'basic' &&
    !response.headers.has('content-range') &&
    (!response.url || response.url === request.url) &&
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
    // Do not trust a previously stored response solely because the key matches.
    if (hit && cacheable(key, hit)) return hit;
    if (hit) await cache.delete(key);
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
const SHARE_DB_NAME = 'tlc-share-intake-db';
const SHARE_DB_VERSION = 1;
const SHARE_STORE_NAME = 'batches';

function openShareIntakeDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveShareBatchToIdb(batch) {
  const db = await openShareIntakeDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
      tx.objectStore(SHARE_STORE_NAME).put(batch);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function handleShareTargetPost(request) {
  try {
    const formData = await request.formData();
    const rawFiles = formData.getAll('files');
    const files = [];
    for (const item of rawFiles) {
      if (item && typeof item === 'object' && typeof item.arrayBuffer === 'function') {
        files.push({
          name: String(item.name || 'shared-file'),
          type: String(item.type || ''),
          size: Number(item.size || 0),
          lastModified: Number(item.lastModified || Date.now()),
          blob: item,
        });
      }
    }
    await saveShareBatchToIdb({
      id: 'latest',
      title: String(formData.get('title') || ''),
      text: String(formData.get('text') || ''),
      url: String(formData.get('url') || ''),
      files,
      receivedAt: new Date().toISOString(),
    });
  } catch {
    // Still redirect cleanly so the intake screen can show an error/manual fallback
  }
  return Response.redirect('/intake/share?receiving=1', 303);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (
    req.method === 'POST' &&
    (url.href === 'https://www.theleasingcompany.in/intake/share' ||
      (url.origin === self.location.origin && url.pathname === '/intake/share'))
  ) {
    event.respondWith(handleShareTargetPost(req));
    return;
  }
  if (isPublicAsset(req)) event.respondWith(publicAsset(req));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).catch(() => {}));
});
