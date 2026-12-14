import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url));
test('manifest identity and icon dimensions', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.id, '/'); assert.equal(m.scope, '/'); assert.equal(m.start_url, '/'); assert.equal(m.display, 'standalone');
  assert.equal(m.name, 'The Leasing Company'); assert.equal(m.short_name, 'TLC');
  for (const icon of [...m.icons, { src: '/pwa/icon-180.png', sizes: '180x180' }]) {
    const png = read('public' + icon.src);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
  assert.ok(m.icons.some(icon => icon.purpose === 'maskable'));
});
test('static PWA paths bypass SPA fallback', () => {
  const config = JSON.parse(read('vercel.json'));
  const fallback = new RegExp('^' + config.rewrites.at(-1).source + '$');
  for (const path of ['/manifest.webmanifest', '/sw.js', '/pwa/icon-192.png']) assert.equal(fallback.test(path), false);
  assert.equal(fallback.test('/settings'), true);
  assert.match(read('index.html').toString(), /rel="manifest" href="\/manifest\.webmanifest"/);
});
test('service worker does not intercept requests or use cache storage', () => {
  const code = read('public/sw.js').toString();
  assert.doesNotMatch(code, /addEventListener\(\s*['"]fetch['"]|\bcaches\s*\.|respondWith\s*\(/);
});
