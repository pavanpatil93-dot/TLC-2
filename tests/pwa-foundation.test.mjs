import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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
function worker() {
  const events = {};
  const sandbox = { URL, self: { location: { origin: 'https://tlc.example' }, addEventListener: (name, fn) => { events[name] = fn; } } };
  runInNewContext(read('public/sw.js').toString(), sandbox);
  return { events, sandbox };
}
const request = (path, destination = 'script', method = 'GET', headers = {}) => ({
  url: new URL(path, 'https://tlc.example').href, destination, method, headers: new Headers(headers)
});
test('service worker intercepts only public fingerprinted entry assets', () => {
  const { sandbox } = worker();
  const allowed = sandbox.isPublicAsset;
  assert.equal(allowed(request('/assets/index-Abcd1234.js')), true);
  assert.equal(allowed(request('/assets/index-Abcd1234.css', 'style')), true);
  for (const req of [
    request('/api/admin'), request('/api/properties'), request('/properties', 'document'),
    request('/settings', 'document'), request('/assets/aistudio/photo.png', 'image'),
    request('/assets/index-Abcd1234.js?token=x'), request('/assets/index-Abcd1234.js', 'script', 'POST'),
    request('/assets/index-Abcd1234.js', 'script', 'GET', { authorization: 'Bearer x' }),
    request('https://external.example/assets/index-Abcd1234.js'),
    request('/assets/index-Abcd1234.js', 'document')
  ]) assert.equal(allowed(req), false, req.url);
});
test('worker accepts only anonymous public immutable responses with matching MIME', () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  const response = (headers, status = 200, redirected = false) => ({
    headers: new Headers(headers), status, redirected, type: 'basic'
  });
  const good = { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=31536000, immutable' };
  assert.equal(sandbox.cacheable(req, response(good)), true);
  for (const res of [response({...good, 'cache-control': 'private, immutable'}), response({...good, 'cache-control': 'public, immutable, no-store'}), response({...good, 'content-type': 'text/html'}), response({...good, vary: 'Cookie'}), response({...good, vary: 'Authorization'}), response(good, 404), response(good, 200, true)]) {
    assert.equal(sandbox.cacheable(req, res), false);
  }
});
test('worker cache uses anonymous requests and falls back without caching private responses', async () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  let writes = 0, calls = [];
  sandbox.Request = class { constructor(original, opts) { Object.assign(this, original, opts); } };
  const response = { status: 200, redirected: false, type: 'basic', headers: new Headers({'content-type':'application/javascript','cache-control':'private'}) };
  sandbox.caches = {open: async () => ({match: async () => undefined, put: async () => { writes++; }})};
  sandbox.fetch = async r => { calls.push(r); return response; };
  assert.equal(await sandbox.publicAsset(req), response);
  assert.equal(calls[0].credentials, 'omit');
  assert.equal(calls[1], req);
  assert.equal(writes, 0);
});
