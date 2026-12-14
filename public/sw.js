/* TLC Phase 1: intentionally network-only. No fetch interception, CacheStorage,
 * background sync or private data persistence. Add caching only with a reviewed public-only allowlist. */
self.addEventListener('install', () => {});
self.addEventListener('activate', () => {});
