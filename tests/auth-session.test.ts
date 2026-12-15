import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, getInMemoryAccessToken, restoreSession, setInMemoryAccessToken, tlcApi } from '../src/lib/apiClient';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; setInMemoryAccessToken(null); });

function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
function session(id: string, accessToken: string, role = 'Broker') {
  return json(200, { ok: true, data: { accessToken, principal: { id, role, status: 'Active' } } });
}
function mock(handler: (url: string, options?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = async (url, options) => handler(String(url), options);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

test('startup restores a session using one shared refresh request', async () => {
  let calls = 0;
  mock((url, options) => {
    assert.equal(url, '/api/auth/refresh');
    assert.equal(new Headers(options?.headers).get('X-Requested-With'), 'TLC-Session');
    assert.equal(options?.credentials, 'same-origin');
    calls++;
    return session('a', 'restored');
  });
  const [a, b] = await Promise.all([restoreSession(), restoreSession()]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(calls, 1);
  assert.equal(getInMemoryAccessToken(), 'restored');
});

test('simultaneous unauthorized requests renew once and retry with the new token', async () => {
  let refreshes = 0;
  let retries = 0;
  mock((url, options) => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/refresh') { refreshes++; return session('a', 'new'); }
    const token = new Headers(options?.headers).get('Authorization');
    if (token === 'Bearer old') return json(401, { ok: false });
    assert.equal(token, 'Bearer new');
    retries++;
    return json(200, { ok: true });
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const results = await Promise.all([apiRequest('/api/private/a'), apiRequest('/api/private/b')]);
  assert.ok(results.every(r => r.ok));
  assert.equal(refreshes, 1);
  assert.equal(retries, 2);
});

for (const [label, refreshedId, role] of [['account', 'b', 'Broker'], ['role', 'a', 'Owner']]) {
  test('refresh rejects a changed ' + label + ' and never retries private requests', async () => {
    let calls = 0;
    mock(url => {
      if (url === '/api/auth/login') return session('a', 'old');
      if (url === '/api/auth/refresh') return session(refreshedId, 'foreign', role);
      calls++;
      return json(401, { ok: false });
    });
    await tlcApi.login('test@example.invalid', 'mock');
    const result = await apiRequest('/api/private');
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
    assert.equal(getInMemoryAccessToken(), null);
  });
}

test('logout waits for pending refresh and prevents stale session restoration', async () => {
  const pending = deferred<Response>();
  const order: string[] = [];
  mock(url => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/refresh') { order.push('refresh'); return pending.promise; }
    assert.equal(url, '/api/auth/logout');
    order.push('logout');
    return json(200, { ok: true });
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const restoring = restoreSession();
  const loggingOut = tlcApi.logout();
  assert.deepEqual(order, ['refresh']);
  pending.resolve(session('a', 'renewed'));
  assert.equal((await restoring).ok, false);
  assert.equal((await loggingOut).ok, true);
  assert.deepEqual(order, ['refresh', 'logout']);
  assert.equal(getInMemoryAccessToken(), null);
});

test('a private response started before logout is discarded', async () => {
  const pending = deferred<Response>();
  mock(url => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/logout') return json(200, { ok: true });
    return pending.promise;
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const request = apiRequest('/api/private');
  await tlcApi.logout();
  pending.resolve(json(200, { ok: true, confidential: 'mock only' }));
  const result = await request;
  assert.equal(result.ok, false);
  assert.equal(result.data, undefined);
});

test('transient refresh errors preserve the existing in-memory session', async () => {
  mock(url => url === '/api/auth/login' ? session('a', 'old') : json(503, { ok: false }));
  await tlcApi.login('test@example.invalid', 'mock');
  assert.equal((await restoreSession()).status, 503);
  assert.equal(getInMemoryAccessToken(), 'old');
});

test('logout failure clears local token and reports the failed response', async () => {
  mock(url => url === '/api/auth/login' ? session('a', 'old') : json(503, { ok: false }));
  await tlcApi.login('test@example.invalid', 'mock');
  assert.equal((await tlcApi.logout()).ok, false);
  assert.equal(getInMemoryAccessToken(), null);
});


test('ordinary requests cannot use an old token during a pending account switch', async () => {
  const pending = deferred<Response>();
  let loginCount = 0;
  let privateCalls = 0;
  mock(url => {
    if (url === '/api/auth/login') return ++loginCount === 1 ? session('a', 'old') : pending.promise;
    privateCalls++;
    return json(200, { ok: true });
  });
  await tlcApi.login('a@example.invalid', 'mock');
  const switching = tlcApi.login('b@example.invalid', 'mock');
  const blocked = await apiRequest('/api/private');
  assert.equal(blocked.code, 'AUTH_TRANSITION');
  assert.equal(privateCalls, 0);
  pending.resolve(session('b', 'new'));
  assert.equal((await switching).ok, true);
  assert.equal(getInMemoryAccessToken(), 'new');
});

test('superseded successful sign-in is discarded before a queued failed sign-in', async () => {
  const first = deferred<Response>();
  let logins = 0;
  let revoked = false;
  mock((url, options) => {
    if (url === '/api/auth/login') return ++logins === 1 ? first.promise : json(401, { ok: false });
    assert.equal(url, '/api/auth/logout');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer superseded');
    revoked = true;
    return json(200, { ok: true });
  });
  const a = tlcApi.login('a@example.invalid', 'mock');
  const b = tlcApi.login('b@example.invalid', 'mock');
  first.resolve(session('a', 'superseded'));
  assert.equal((await a).code, 'AUTH_TRANSITION');
  assert.equal((await b).ok, false);
  assert.equal(revoked, true);
  assert.equal(getInMemoryAccessToken(), null);
});

test('tokenless public response is discarded after sign-in', async () => {
  const pending = deferred<Response>();
  mock((url, options) => {
    if (url === '/api/auth/login') return session('a', 'new');
    assert.equal(new Headers(options?.headers).has('Authorization'), false);
    return pending.promise;
  });
  const request = apiRequest('/api/enquiries/public', { method: 'POST', body: '{}' });
  await tlcApi.login('a@example.invalid', 'mock');
  pending.resolve(json(201, { ok: true, enquiryId: 'OLD' }));
  const result = await request;
  assert.equal(result.code, 'AUTH_TRANSITION');
  assert.equal(result.data, undefined);
});

test('tokenless response is discarded after startup session restoration without epoch change', async () => {
  const pending = deferred<Response>();
  mock(url => url === '/api/auth/refresh' ? session('a', 'restored') : pending.promise);
  const request = apiRequest('/api/enquiries/public');
  await restoreSession();
  pending.resolve(json(200, { ok: true, enquiryId: 'OLD' }));
  assert.equal((await request).code, 'AUTH_TRANSITION');
});

test('account A-B-A response is rejected even when principal returns to A', async () => {
  const pending = deferred<Response>();
  mock((url, options) => {
    if (url === '/api/auth/login') {
      const id = JSON.parse(String(options?.body)).email.split('@')[0];
      return session(id, id + '-token');
    }
    return pending.promise;
  });
  await tlcApi.login('a@example.invalid', 'mock');
  const request = apiRequest('/api/enquiries', { method: 'POST', body: '{}' });
  await tlcApi.login('b@example.invalid', 'mock');
  await tlcApi.login('a@example.invalid', 'mock');
  pending.resolve(json(201, { ok: true, enquiry: { id: 'OLD' } }));
  const result = await request;
  assert.equal(result.code, 'AUTH_TRANSITION');
  assert.equal(result.data, undefined);
});

test('tokenless network failure during logout is classified as stale, not current error', async () => {
  let reject!: (error: Error) => void;
  const pending = new Promise<Response>((_, r) => { reject = r; });
  mock(url => url === '/api/auth/logout' ? json(200, { ok: true }) : pending);
  const request = apiRequest('/api/enquiries/public');
  await tlcApi.logout();
  reject(new Error('old request failure'));
  const result = await request;
  assert.equal(result.code, 'AUTH_TRANSITION');
  assert.equal(result.message, undefined);
});

test('unchanged tokenless public response is preserved', async () => {
  mock(() => json(201, { ok: true, enquiryId: 'CURRENT' }));
  const result = await apiRequest<{ enquiryId: string }>('/api/enquiries/public');
  assert.equal(result.ok, true);
  assert.equal(result.data?.enquiryId, 'CURRENT');
});
