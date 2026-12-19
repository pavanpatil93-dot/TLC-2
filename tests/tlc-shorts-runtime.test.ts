import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import type { ShortsPublicHost } from '../server/tlcShortsPublicHost.mjs';

async function withApi(host: ShortsPublicHost | null, check: (base: string) => Promise<void>) {
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    db: { publicShorts: host, isConfigured: () => true },
    masterSheet: { isConfigured: () => false },
  } as unknown as TlcServerDeps;
  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
    await check('http://127.0.0.1:' + addr.port);
  } finally { server.close(); server.closeAllConnections(); }
}

test('unconfigured Shorts fails closed on feed, detail and both action routes', () => withApi(null, async base => {
  const status = await fetch(base + '/api/public/shorts/status');
  assert.deepEqual(await status.json(), { ok: true, available: false });
  assert.match(status.headers.get('cache-control') ?? '', /no-store/);
  for (const path of ['', '/s1', '/s1/playback?consent=1', '/s1/association?type=project&publicRef=p1']) {
    const response = await fetch(base + '/api/public/shorts' + path);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'shorts-unavailable' });
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  }
}));

test('mounted feed, detail and action routes delegate unchanged targets to the same approved public host', async () => {
  const calls: { method: string; target: string }[] = [];
  await withApi({ handle: async input => {
    calls.push(input);
    return { status: 200, headers: { 'cache-control': 'private, no-store' }, body: { target: input.target } };
  } }, async base => {
    const status = await fetch(base + '/api/public/shorts/status');
    assert.deepEqual(await status.json(), { ok: true, available: true });
    assert.equal(calls.length, 0);
    const paths = ['/api/public/shorts?limit=12', '/api/public/shorts/s1', '/api/public/shorts/s1/playback?consent=0', '/api/public/shorts/s1/association?type=project&publicRef=p1'];
    for (const target of paths) {
      const response = await fetch(base + target);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { target });
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    }
    assert.deepEqual(calls, paths.map(target => ({ method: 'GET', target })));
    const mutation = await fetch(base + '/api/public/shorts/s1/playback?consent=0', { method: 'POST' });
    assert.equal(mutation.status, 404);
    assert.equal(calls.length, paths.length);
  });
});
