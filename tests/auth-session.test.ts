import { reconcileRegistration, type RegistrationEvidence, type ReconciledProfile, type ReconciliationRepository, type ReconciliationTransaction } from '../server/authReconciliation';
import { parseEmailVerificationCommand } from '../server/authEmailVerification';
import { authCallbackUrl } from '../server/authRedirect';
import { parseAuthCallback, parseEmailHashCallback } from '../src/lib/authCallback';
import { verifyLiveSession } from '../server/sessionLiveness';
import { AUTH_COOKIE_LOCK_NAME, withAuthCookieLock, type AuthCookieLock } from '../src/lib/authCookieLock';
import { revokeCurrentSession, type LogoutProvider } from '../server/authLogout';
import { confirmRegistrationProfile } from '../server/authRegistration';
import type { AuthServiceResult, SessionPayload } from '../server/auth';
import type { UserProfileRecord } from '../server/db';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { ServerRuntimeConfig } from '../server/config';
import type { Request, Response as ExpressResponse } from 'express';
import { buildPrincipalFromSupabaseUser, createAuthMiddlewares, createSupabaseAuthService, type AuthService } from '../server/auth';
import type { AuthenticatedPrincipal } from '../server/roles';
import { UserRole } from '../src/types/tlc';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, CROSS_TAB_SESSION_KEY, handleCrossTabSessionSignal, getInMemoryAccessToken, restoreSession, setInMemoryAccessToken, tlcApi } from '../src/lib/apiClient';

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

test('revoked session clears the token without retrying a private request', async () => {
  let privateCalls = 0;
  mock(url => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/refresh') return json(401, { ok: false });
    privateCalls++;
    return json(401, { ok: false });
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const result = await apiRequest('/api/private');
  assert.equal(result.ok, false);
  assert.equal(privateCalls, 1);
  assert.equal(getInMemoryAccessToken(), null);
});

test('a refreshed inactive account cannot retry its prior private request', async () => {
  let privateCalls = 0;
  mock(url => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/refresh') return json(200, { ok: true, data: { accessToken: 'changed', principal: { id: 'a', role: 'Broker', status: 'Suspended' } } });
    privateCalls++;
    return json(401, { ok: false });
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const result = await apiRequest('/api/private');
  assert.equal(result.ok, false);
  assert.equal(privateCalls, 1);
  assert.equal(getInMemoryAccessToken(), null);
});

function permissionFixture(status: AuthenticatedPrincipal['status'] | null, role: UserRole = UserRole.ADMIN) {
  const principal: AuthenticatedPrincipal | null = status ? {
    id: 'synthetic-user', email: 'synthetic@example.invalid', name: 'Synthetic',
    phone: '', role, status, division: 'All Businesses', authProvider: 'email',
    tokenVerified: true,
  } : null;
  const req = { principal } as Request;
  let statusCode = 200;
  let body: { code?: string } = {};
  let nextCalls = 0;
  let predicateCalls = 0;
  const res = {
    status(code: number) { statusCode = code; return this; },
    json(payload: { code?: string }) { body = payload; return this; },
  } as unknown as ExpressResponse;
  const { requirePermission } = createAuthMiddlewares({} as AuthService);
  const guard = requirePermission(p => { predicateCalls++; return p.role === UserRole.ADMIN; });
  guard(req, res, () => { nextCalls++; });
  return { statusCode, code: body.code, nextCalls, predicateCalls };
}

test('permission middleware denies suspended admin before evaluating role-only predicate', () => {
  assert.deepEqual(permissionFixture('Suspended'), {
    statusCode: 403, code: 'ACCOUNT_SUSPENDED', nextCalls: 0, predicateCalls: 0,
  });
});

test('permission middleware denies unauthenticated requests before evaluating predicate', () => {
  assert.deepEqual(permissionFixture(null), {
    statusCode: 401, code: 'UNAUTHORIZED', nextCalls: 0, predicateCalls: 0,
  });
});

test('permission middleware preserves role denial for active unauthorized account', () => {
  assert.deepEqual(permissionFixture('Active', UserRole.CLIENT), {
    statusCode: 403, code: 'FORBIDDEN', nextCalls: 0, predicateCalls: 1,
  });
});

test('permission middleware allows an active authorized admin', () => {
  assert.deepEqual(permissionFixture('Active'), {
    statusCode: 200, code: undefined, nextCalls: 1, predicateCalls: 1,
  });
});

function syntheticAuthUser(userMetadata: Record<string, unknown> = {}, appMetadata: Record<string, unknown> = {}, email = 'synthetic@example.invalid'): User {
  return {
    id: 'synthetic-auth-uuid', aud: 'authenticated', email,
    email_confirmed_at: '2026-12-15T00:00:00Z', created_at: '2026-12-15T00:00:00Z',
    user_metadata: userMetadata, app_metadata: appMetadata,
  };
}

test('editable metadata cannot assign external portal roles or approval', async () => {
  for (const role of [UserRole.OWNER, UserRole.BROKER, UserRole.DEVELOPER, UserRole.ADMIN]) {
    const principal = await buildPrincipalFromSupabaseUser(syntheticAuthUser({role, account_status: 'Active'}), async () => null);
    assert.equal(principal.role, UserRole.CLIENT);
    assert.equal(principal.status, 'Active');
  }
});

test('server-validated external registration preserves pending approval', async () => {
  for (const role of [UserRole.OWNER, UserRole.BROKER, UserRole.DEVELOPER]) {
    const principal = await buildPrincipalFromSupabaseUser(syntheticAuthUser({role: UserRole.ADMIN, account_status: 'Active'}), async () => null, role);
    assert.equal(principal.role, role);
    assert.equal(principal.status, 'Pending Approval');
  }
});

test('authoritative database role and suspension override both metadata sources', async () => {
  const principal = await buildPrincipalFromSupabaseUser(
    syntheticAuthUser({role: UserRole.DEVELOPER, account_status: 'Active'}, {role: UserRole.BROKER, status: 'Active'}),
    async (id) => {
      assert.equal(id, 'synthetic-auth-uuid');
      return {role: UserRole.OWNER, status: 'Suspended'};
    },
    UserRole.BROKER,
  );
  assert.equal(principal.role, UserRole.OWNER);
  assert.equal(principal.status, 'Suspended');
});

test('approved database profile retains legitimate portal access', async () => {
  const principal = await buildPrincipalFromSupabaseUser(syntheticAuthUser({role: UserRole.CLIENT}), async () => ({role: UserRole.BROKER, status: 'Active'}));
  assert.equal(principal.role, UserRole.BROKER);
  assert.equal(principal.status, 'Active');
});

test('trusted app role without approval cannot inherit editable active status', async () => {
  const principal = await buildPrincipalFromSupabaseUser(syntheticAuthUser({account_status: 'Active'}, {role: UserRole.DEVELOPER}), async () => null);
  assert.equal(principal.role, UserRole.DEVELOPER);
  assert.equal(principal.status, 'Pending Approval');
});

test('staff role with pending, missing or malformed trusted status fails closed', async () => {
  for (const status of [undefined, 'Pending Approval', 'Invalid']) {
    const principal = await buildPrincipalFromSupabaseUser(syntheticAuthUser({account_status: 'Active'}, {role: UserRole.ADMIN, status}, 'synthetic@theleasingcompany.in'), async () => null);
    assert.equal(principal.role, UserRole.ADMIN);
    assert.equal(principal.status, 'Suspended');
  }
});

const registrationPrincipal: AuthenticatedPrincipal = {
  id: 'synthetic-registration', name: 'Synthetic', email: 'synthetic@example.invalid',
  phone: '', role: UserRole.OWNER, status: 'Pending Approval', division: 'External Portal',
  authProvider: 'email', tokenVerified: true,
};
function registrationResult(): AuthServiceResult<Partial<SessionPayload>> {
  return { ok: true, statusCode: 201, message: 'Registered', data: {
    principal: registrationPrincipal, accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh',
  } };
}
test('registration rejects a null persisted profile and suppresses both tokens', async () => {
  const r = await confirmRegistrationProfile(registrationResult(), async () => null);
  assert.equal(r.statusCode, 503);
  assert.equal(r.ok, false);
  assert.equal(r.data, undefined);
});
test('registration hides persistence exceptions and session data', async () => {
  const r = await confirmRegistrationProfile(registrationResult(), async () => { throw new Error('synthetic-private-error'); });
  assert.equal(r.code, 'REGISTRATION_PROFILE_NOT_CONFIRMED');
  assert.equal(r.data, undefined);
  assert.ok(!r.message.includes('synthetic-private-error'));
});
test('registration rejects conflicting authoritative identity or approval', async () => {
  for (const patch of [{userId: 'different-id'}, {email: 'different@example.invalid'}, {role: UserRole.BROKER}, {status: 'Active' as const}, {status: 'Suspended' as const}]) {
    const r = await confirmRegistrationProfile(registrationResult(), async p => ({...p, ...patch}));
    assert.equal(r.ok, false);
    assert.equal(r.data, undefined);
  }
});
test('registration returns session only after a matching stored profile', async () => {
  const result = registrationResult();
  let captured: UserProfileRecord | undefined;
  const r = await confirmRegistrationProfile(result, async p => { captured = p; return p; });
  assert.equal(captured?.userId, registrationPrincipal.id);
  assert.equal(captured?.status, 'Pending Approval');
  assert.equal(r, result);
});
test('obfuscated duplicate signup without principal or tokens does not persist a profile', async () => {
  let calls = 0;
  const result = {ok: true, statusCode: 201, message: 'Check email'};
  assert.equal(await confirmRegistrationProfile(result, async () => { calls++; return null; }), result);
  assert.equal(calls, 0);
});
test('registration without immediate session still requires confirmed profile', async () => {
  const result = {ok: true, statusCode: 201, message: 'Check email', data: {principal: registrationPrincipal}};
  assert.equal((await confirmRegistrationProfile(result, async () => null)).ok, false);
  assert.equal(await confirmRegistrationProfile(result, async p => p), result);
});
test('registration rejects malformed success with tokens but no principal', async () => {
  const r = await confirmRegistrationProfile({ok: true, statusCode: 201, message: 'Invalid', data: {accessToken: 'synthetic'}}, async () => null);
  assert.equal(r.ok, false);
  assert.equal(r.data, undefined);
});

function logoutFixture(refreshResult: {accessToken?: string; error?: unknown} = {accessToken: 'synthetic-renewed'}, revokeResult: {error?: unknown} = {}) {
  const calls: string[][] = [];
  const provider: LogoutProvider = {
    async refresh(token) { calls.push(['refresh', token]); return refreshResult; },
    async revoke(token, scope) { calls.push(['revoke', token, scope]); return revokeResult; },
  };
  return {calls, provider};
}
test('logout revokes only the current bearer session when no cookie exists', async () => {
  const {calls, provider} = logoutFixture();
  const r = await revokeCurrentSession(provider, 'synthetic-bearer');
  assert.equal(r.code, 'SESSION_REVOKED');
  assert.deepEqual(calls, [['revoke', 'synthetic-bearer', 'local']]);
  assert.equal(r.data, undefined);
});
test('cookie-only logout renews privately and revokes current session', async () => {
  const {calls, provider} = logoutFixture();
  const r = await revokeCurrentSession(provider, undefined, 'synthetic-cookie');
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [['refresh', 'synthetic-cookie'], ['revoke', 'synthetic-renewed', 'local']]);
  assert.equal(r.data, undefined);
});
test('logout prioritizes browser cookie over potentially stale bearer identity', async () => {
  const {calls, provider} = logoutFixture();
  const r = await revokeCurrentSession(provider, 'synthetic-stale', 'synthetic-cookie');
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [['refresh', 'synthetic-cookie'], ['revoke', 'synthetic-renewed', 'local']]);
});
test('logout does not claim revocation when provider rejects refresh or returns no token', async () => {
  for (const refresh of [{error: new Error('synthetic-secret')}, {}]) {
    const {calls, provider} = logoutFixture(refresh);
    const r = await revokeCurrentSession(provider, 'synthetic-stale', 'synthetic-cookie');
    assert.equal(r.statusCode, 503);
    assert.equal(r.code, 'LOGOUT_UNCONFIRMED');
    assert.equal(r.data, undefined);
    assert.deepEqual(calls, [['refresh', 'synthetic-cookie']]);
    assert.ok(!r.message.includes('synthetic-secret'));
  }
});
test('logout treats provider revocation error as unconfirmed', async () => {
  const {provider} = logoutFixture(undefined, {error: new Error('synthetic-secret')});
  const r = await revokeCurrentSession(provider, 'synthetic-bearer');
  assert.equal(r.ok, false);
  assert.equal(r.statusCode, 503);
  assert.ok(!r.message.includes('synthetic-secret'));
});
test('logout treats provider exceptions as unconfirmed', async () => {
  const provider: LogoutProvider = {
    async refresh() { throw new Error('synthetic-secret'); },
    async revoke() { throw new Error('synthetic-secret'); },
  };
  for (const cookie of [undefined, 'synthetic-cookie']) {
    const r = await revokeCurrentSession(provider, 'synthetic-bearer', cookie);
    assert.equal(r.code, 'LOGOUT_UNCONFIRMED');
    assert.equal(r.data, undefined);
  }
});
test('logout distinguishes absent credentials from unavailable provider', async () => {
  assert.equal((await revokeCurrentSession(null)).code, 'NO_LOCAL_SESSION');
  assert.equal((await revokeCurrentSession(null, 'synthetic-bearer')).code, 'LOGOUT_UNCONFIRMED');
  assert.equal((await revokeCurrentSession(null, undefined, 'synthetic-cookie')).code, 'LOGOUT_UNCONFIRMED');
});

test('targeted superseded cleanup preserves explicit bearer and omits shared cookie', async () => {
  setInMemoryAccessToken('synthetic-new-session');
  mock((url, options) => {
    assert.equal(url, '/api/auth/logout/superseded');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer synthetic-old-session');
    assert.equal(options?.credentials, 'omit');
    return json(200, {ok: true, code: 'SESSION_REVOKED'});
  });
  const result = await apiRequest('/api/auth/logout/superseded', {
    method: 'POST', headers: {'X-Requested-With': 'TLC-Session', Authorization: 'Bearer synthetic-old-session'},
  }, false);
  assert.equal(result.ok, true);
  assert.equal(getInMemoryAccessToken(), 'synthetic-new-session');
});
test('targeted cleanup never falls back to ambient bearer when target is missing', async () => {
  setInMemoryAccessToken('synthetic-new-session');
  mock((_url, options) => {
    assert.equal(new Headers(options?.headers).get('Authorization'), null);
    assert.equal(options?.credentials, 'omit');
    return json(401, {ok: false, code: 'SESSION_TARGET_REQUIRED'});
  });
  const result = await apiRequest('/api/auth/logout/superseded', {method: 'POST'}, false);
  assert.equal(result.code, 'SESSION_TARGET_REQUIRED');
  assert.equal(getInMemoryAccessToken(), 'synthetic-new-session');
});
test('unrelated and malformed storage events never invalidate local auth', () => {
  setInMemoryAccessToken('synthetic-session');
  for (const [key, value] of [['other', 'v1:123:abc'], [CROSS_TAB_SESSION_KEY, null], [CROSS_TAB_SESSION_KEY, 'invalid']]) {
    assert.equal(handleCrossTabSessionSignal(key, value), false);
    assert.equal(getInMemoryAccessToken(), 'synthetic-session');
  }
});
test('remote account transition discards pending private data and blocks silent restore', async () => {
  const pending = deferred<Response>();
  let refreshes = 0;
  mock(url => {
    if (url === '/api/auth/login') return session('a', 'old');
    if (url === '/api/auth/refresh') { refreshes++; return session('b', 'foreign'); }
    return pending.promise;
  });
  await tlcApi.login('test@example.invalid', 'mock');
  const request = apiRequest('/api/private');
  assert.equal(handleCrossTabSessionSignal(CROSS_TAB_SESSION_KEY, 'v1:123:abc'), true);
  pending.resolve(json(200, {ok: true, confidential: 'synthetic'}));
  assert.equal((await request).data, undefined);
  assert.equal(getInMemoryAccessToken(), null);
  assert.equal((await restoreSession()).code, 'SESSION_IDENTITY_CHANGED');
  assert.equal(refreshes, 0);
  assert.equal((await tlcApi.login('test@example.invalid', 'mock')).ok, true);
});
test('remote transition during login cleans up only its late bearer without adopting it', async () => {
  const pending = deferred<Response>();
  const cleanup: string[] = [];
  mock((url, options) => {
    if (url === '/api/auth/login') return pending.promise;
    assert.equal(url, '/api/auth/logout/superseded');
    assert.equal(options?.credentials, 'omit');
    cleanup.push(new Headers(options?.headers).get('Authorization') || '');
    return json(200, {ok: true});
  });
  const login = tlcApi.login('test@example.invalid', 'mock');
  handleCrossTabSessionSignal(CROSS_TAB_SESSION_KEY, 'v1:124:def');
  pending.resolve(session('a', 'late-bearer'));
  assert.equal((await login).code, 'AUTH_TRANSITION');
  assert.equal(getInMemoryAccessToken(), null);
  assert.deepEqual(cleanup, ['Bearer late-bearer']);
  mock(() => session('b', 'fresh'));
  assert.equal((await tlcApi.login('test@example.invalid', 'mock')).ok, true);
});
test('queued account transition invalidated remotely cannot issue a new login', async () => {
  const pending = deferred<Response>();
  let logins = 0;
  mock((url) => {
    if (url === '/api/auth/login') { logins++; return pending.promise; }
    assert.equal(url, '/api/auth/logout/superseded');
    return json(200, {ok: true});
  });
  const first = tlcApi.login('first@example.invalid', 'mock');
  const second = tlcApi.login('second@example.invalid', 'mock');
  handleCrossTabSessionSignal(CROSS_TAB_SESSION_KEY, 'v1:125:ghi');
  pending.resolve(session('a', 'late-first'));
  assert.equal((await first).ok, false);
  assert.equal((await second).ok, false);
  assert.equal(logins, 1);
  mock(() => session('b', 'fresh'));
  assert.equal((await tlcApi.login('test@example.invalid', 'mock')).ok, true);
});

const liveUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const liveSessionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function syntheticSessionJwt(patch: Record<string, unknown> = {}) {
  const payload = {sub: liveUserId, session_id: liveSessionId, exp: Math.floor(Date.now()/1000)+600, ...patch};
  return 'synthetic.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.synthetic';
}
test('live session check verifies exact bearer before querying immutable account and session pair', async () => {
  const jwt = syntheticSessionJwt();
  const calls: string[] = [];
  assert.equal(await verifyLiveSession(jwt, async token => {
    assert.equal(token, jwt); calls.push('verified'); return {id: liveUserId};
  }, async (sessionId, userId) => {
    assert.equal(sessionId, liveSessionId); assert.equal(userId, liveUserId);
    calls.push('lookup'); return true;
  }), true);
  assert.deepEqual(calls, ['verified','lookup']);
});
test('live session check never trusts claims after provider rejects token', async () => {
  let calls = 0;
  assert.equal(await verifyLiveSession(syntheticSessionJwt(), async () => null, async () => {calls++; return true;}), false);
  assert.equal(calls, 0);
});
test('live session check rejects malformed, missing, foreign and expired claims before lookup', async () => {
  let calls = 0;
  for (const token of ['invalid', syntheticSessionJwt({sub: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'}), syntheticSessionJwt({session_id: null}), syntheticSessionJwt({session_id:'not-uuid'}), syntheticSessionJwt({exp:1})]) {
    assert.equal(await verifyLiveSession(token, async () => ({id: liveUserId}), async () => {calls++; return true;}), false);
  }
  assert.equal(calls, 0);
});
test('revoked or unknown session fails closed even for provider-authenticated user', async () => {
  assert.equal(await verifyLiveSession(syntheticSessionJwt(), async () => ({id: liveUserId}), async () => false), false);
});
test('provider or session repository outage fails closed', async () => {
  assert.equal(await verifyLiveSession(syntheticSessionJwt(), async () => {throw Error('provider');}, async () => true), false);
  assert.equal(await verifyLiveSession(syntheticSessionJwt(), async () => ({id: liveUserId}), async () => {throw Error('database');}), false);
});
test('cookie lock serializes concurrent operations using one exclusive origin lock', async () => {
  let queue: Promise<unknown> = Promise.resolve();
  const locks: AuthCookieLock = {request<T>(name: string, options: {mode:'exclusive'}, callback: () => Promise<T>) {
    assert.equal(name, AUTH_COOKIE_LOCK_NAME);
    assert.equal(options.mode, 'exclusive');
    const next = queue.then(callback);
    queue = next.catch(() => {});
    return next;
  }};
  const gate = deferred<void>();
  const order: string[] = [];
  const a = withAuthCookieLock(async () => {order.push('refresh-start'); await gate.promise; order.push('refresh-end');}, locks);
  const b = withAuthCookieLock(async () => {order.push('logout');}, locks);
  await Promise.resolve();
  assert.deepEqual(order, ['refresh-start']);
  gate.resolve();
  await Promise.all([a,b]);
  assert.deepEqual(order, ['refresh-start','refresh-end','logout']);
});
test('cookie lock acquisition failure does not repeat operation outside lock', async () => {
  let runs = 0;
  const locks: AuthCookieLock = {async request() {throw Error('lock unavailable');}};
  await assert.rejects(withAuthCookieLock(async () => {runs++;}, locks));
  assert.equal(runs, 0);
});
test('cookie operation error releases coordinator without unlocked retry', async () => {
  let runs = 0;
  const locks: AuthCookieLock = {request(_name, _options, callback) {return callback();}};
  await assert.rejects(withAuthCookieLock(async () => {runs++; throw Error('operation failed');}, locks));
  assert.equal(runs, 1);
});

type IssuanceMethod = 'password' | 'refresh' | 'otp' | 'signup';
type IssuanceScenario = 'live' | 'revoked' | 'foreign-provider-user' | 'provider-error' | 'repository-error' | 'missing-lookup';
function issuanceService(scenario: IssuanceScenario, options: { noSession?: boolean; staffDisabled?: boolean; staff?: boolean } = {}) {
  const accessToken = syntheticSessionJwt();
  const providerUser = {
    ...syntheticAuthUser({}, {}, options.staff ? 'synthetic@theleasingcompany.in' : 'synthetic@example.invalid'),
    id: liveUserId, identities: [{id: 'synthetic-identity'}],
  };
  const returnedSession = options.noSession ? null : {access_token: accessToken, refresh_token: 'synthetic-refresh', expires_at: Math.floor(Date.now()/1000)+600};
  const calls: string[] = [];
  const issue = async () => ({data: {user: providerUser, session: returnedSession}, error: null});
  const provider = {
    auth: {
      signInWithPassword: issue, refreshSession: issue, verifyOtp: issue, signUp: issue,
      async getUser(token: string) {
        calls.push('provider');
        assert.equal(token, accessToken);
        if (scenario === 'provider-error') return {data: {user: null}, error: new Error('synthetic private failure')};
        return {data: {user: scenario === 'foreign-provider-user'
          ? {...providerUser, id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'} : providerUser}, error: null};
      },
    },
  } as unknown as SupabaseClient;
  const config = {
    supabaseUrl: 'https://synthetic.example.invalid', supabaseAnonKey: 'synthetic-key',
    supabaseProjectMatchesExpected: true, staffSignInEnabled: !options.staffDisabled,
    publicHostname: 'https://synthetic.example.invalid', resolvedAllowedOrigins: [], isProduction: true,
  } as ServerRuntimeConfig;
  const auth = createSupabaseAuthService(config,
    async id => {calls.push('profile'); assert.equal(id, liveUserId); return options.staff ? {role: UserRole.ADMIN, status: 'Active'} : null;},
    scenario === 'missing-lookup' ? undefined : async (sessionId, userId) => {
      calls.push('repository'); assert.equal(sessionId, liveSessionId); assert.equal(userId, liveUserId);
      if (scenario === 'repository-error') throw new Error('synthetic database failure');
      return scenario !== 'revoked';
    }, () => provider);
  return {auth, calls, accessToken};
}
function issueVia(auth: AuthService, method: IssuanceMethod) {
  switch (method) {
    case 'password': return auth.signInWithPassword('synthetic@example.invalid', 'synthetic-password', false);
    case 'refresh': return auth.refreshSession('synthetic-refresh');
    case 'otp': return auth.verifyPhoneOtp('9000000000', '123456');
    case 'signup': return auth.registerUser({name:'Synthetic', email:'synthetic@example.invalid', phone:'9000000000', password:'synthetic-password', role:UserRole.OWNER});
  }
}
for (const method of ['password', 'refresh', 'otp', 'signup'] as const) {
  test('actual auth service ' + method + ' issues credentials only after verified live account/session lookup', async () => {
    const good = issuanceService('live');
    const result = await issueVia(good.auth, method);
    assert.equal(result.ok, true);
    assert.equal(result.data?.accessToken, good.accessToken);
    assert.equal(result.data?.principal?.id, liveUserId);
    assert.deepEqual(good.calls, ['provider','repository','profile']);
    for (const scenario of ['revoked','foreign-provider-user','provider-error','repository-error','missing-lookup'] as const) {
      const bad = issuanceService(scenario);
      const denied = await issueVia(bad.auth, method);
      assert.equal(denied.ok, false, scenario);
      assert.equal(denied.statusCode, 503, scenario);
      assert.equal(denied.code, 'SESSION_LIVENESS_UNCONFIRMED', scenario);
      assert.equal(denied.data, undefined, scenario);
      assert.ok(!bad.calls.includes('profile'), scenario);
      if (scenario === 'foreign-provider-user' || scenario === 'provider-error') assert.deepEqual(bad.calls, ['provider']);
      if (scenario === 'missing-lookup') assert.deepEqual(bad.calls, []);
    }
  });
}
test('signup awaiting email confirmation preserves pending enrollment without issuing session', async () => {
  const {auth, calls} = issuanceService('missing-lookup', {noSession: true});
  const result = await issueVia(auth, 'signup');
  assert.equal(result.ok, true);
  assert.equal(result.data?.principal?.status, 'Pending Approval');
  assert.equal(result.data?.accessToken, undefined);
  assert.equal(result.data?.refreshToken, undefined);
  assert.deepEqual(calls, ['profile']);
});
test('staff disable flag rejects ordinary password, OTP and refresh issuance', async () => {
  for (const method of ['password','otp','refresh'] as const) {
    const {auth} = issuanceService('live', {staff:true, staffDisabled:true});
    const result = await issueVia(auth, method);
    assert.equal(result.ok, false, method);
    assert.equal(result.statusCode, 403, method);
    assert.equal(result.data, undefined, method);
  }
});
test('actual bearer service rejects revoked, foreign and unavailable sessions before profile resolution', async () => {
  for (const scenario of ['revoked','foreign-provider-user','provider-error','repository-error','missing-lookup'] as const) {
    const {auth, accessToken, calls} = issuanceService(scenario);
    assert.equal(await auth.verifyAccessToken(accessToken), null, scenario);
    assert.ok(!calls.includes('profile'), scenario);
  }
  const good = issuanceService('live');
  assert.equal((await good.auth.verifyAccessToken(good.accessToken))?.id, liveUserId);
  assert.deepEqual(good.calls, ['provider','repository','profile']);
});

const redirectConfig = { publicHostname:'https://theleasingcompany.in', resolvedAllowedOrigins:['https://theleasingcompany.in','https://synthetic-preview.example.invalid','http://localhost:5173'], isProduction:true };
test('production authentication redirects use canonical origin and fixed callback path', () => {
  for (const candidate of ['https://evil.example.invalid','https://synthetic-preview.example.invalid','https://theleasingcompany.in@evil.example.invalid','https://theleasingcompany.in/path','//evil.example.invalid','http://localhost:5173']) {
    assert.equal(authCallbackUrl(redirectConfig,'recovery',candidate),'https://theleasingcompany.in/auth/reset-callback');
  }
  assert.equal(authCallbackUrl(redirectConfig,'verify'),'https://theleasingcompany.in/auth/verify-callback');
});
test('development callback allows exact approved origin only and invalid canonical fails closed', () => {
  const config = {...redirectConfig,isProduction:false};
  assert.equal(authCallbackUrl(config,'recovery','http://localhost:5173'),'http://localhost:5173/auth/reset-callback');
  assert.equal(authCallbackUrl(config,'recovery','http://localhost:5174'),'https://theleasingcompany.in/auth/reset-callback');
  for(const publicHostname of ['http://theleasingcompany.in','https://example.invalid/path','https://example.invalid@evil.invalid','https://*.example.invalid','https://example.invalid?foo=bar']) {
    assert.equal(authCallbackUrl({...redirectConfig,publicHostname},'verify'),null);
  }
});
test('verification callback never returns URL credentials or asserts verified identity', () => {
  assert.deepEqual(parseAuthCallback('/auth/verify-callback','','#type=signup&access_token=synthetic&refresh_token=synthetic'),{kind:'verify',errorDescription:undefined});
  const result = parseAuthCallback('/auth/verify-callback','','#type=recovery&access_token=synthetic');
  assert.ok(result?.errorDescription);
  assert.equal(JSON.stringify(result).includes('synthetic'),false);
});
test('recovery callback accepts only unambiguous recovery token hash or fragment pair', () => {
  assert.deepEqual(parseAuthCallback('/auth/reset-callback','?type=recovery&token_hash=synthetic',''),{kind:'recovery',type:'recovery',tokenHash:'synthetic'});
  assert.deepEqual(parseAuthCallback('/auth/reset-callback','','#type=recovery&access_token=a&refresh_token=b'),{kind:'recovery',type:'recovery',accessToken:'a',refreshToken:'b'});
  assert.equal(parseAuthCallback('/properties/abc','','#type=recovery&access_token=a&refresh_token=b'),null);
});
test('recovery callback rejects duplicate mixed query credentials and sanitizes provider errors', () => {
  for (const [q,h] of [['?type=recovery&token_hash=a','#token_hash=b'],['?type=recovery&access_token=a','#refresh_token=b'],['?type=recovery&token_hash=a','#access_token=a&refresh_token=b'],['','#type=recovery&access_token=a'],['?type=signup&token_hash=a',''],['?type=recovery&error_description=private-provider-error','']]) {
    const result = parseAuthCallback('/auth/reset-callback',q,h);
    assert.ok(result?.errorDescription);
    assert.equal(JSON.stringify(result).includes('private-provider-error'),false);
    assert.equal(result?.kind === 'recovery' && result.accessToken,undefined);
  }
});
function recoveryFixture(mode: 'live'|'foreign'|'other-session'|'revoked'|'provider-error') {
  const initial = syntheticSessionJwt();
  const afterId = mode === 'foreign' ? 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' : liveUserId;
  const afterSession = mode === 'other-session' ? 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' : liveSessionId;
  const renewed = syntheticSessionJwt({sub:afterId,session_id:afterSession});
  const user = {...syntheticAuthUser({}, {}, 'synthetic@example.invalid'),id:liveUserId};
  let updates=0; let refreshes=0; let otp=0;
  const provider = {auth:{
    async getUser(token:string) { return {data:{user: token === renewed && mode === 'foreign' ? {...user,id:afterId}:user},error:null}; },
    async refreshSession() { refreshes++; return {data:{user:{...user,id:afterId},session:{access_token:renewed}},error:mode==='provider-error'?new Error('private'):null}; },
    async verifyOtp(args:{type:string}) {otp++; assert.equal(args.type,'recovery'); return {data:{user,session:{access_token:initial}},error:null};},
    async updateUser() {updates++; return {error:null};}
  }} as unknown as SupabaseClient;
  const auth = createSupabaseAuthService({...redirectConfig,supabaseUrl:'https://synthetic.example.invalid',supabaseAnonKey:'synthetic',supabaseProjectMatchesExpected:true} as ServerRuntimeConfig,undefined,async()=>mode!=='revoked',()=>provider);
  return {auth,initial,counts:()=>({updates,refreshes,otp})};
}
test('recovery provider exchange refuses foreign account/session and revoked or unavailable session',async()=>{
  for(const mode of ['foreign','other-session','revoked','provider-error'] as const) {
    const f=recoveryFixture(mode);
    const result=await f.auth.completePasswordReset({type:'recovery',accessToken:f.initial,refreshToken:'synthetic-refresh',newPassword:'synthetic-password'});
    assert.equal(result.ok,false,mode); assert.equal(f.counts().updates,0,mode);
  }
});
test('matching live recovery pair or provider-verified recovery hash updates only intended account',async()=>{
  const pair=recoveryFixture('live');
  assert.equal((await pair.auth.completePasswordReset({type:'recovery',accessToken:pair.initial,refreshToken:'synthetic-refresh',newPassword:'synthetic-password'})).ok,true);
  assert.deepEqual(pair.counts(),{updates:1,refreshes:1,otp:0});
  const hash=recoveryFixture('live');
  assert.equal((await hash.auth.completePasswordReset({type:'recovery',tokenHash:'synthetic-hash',newPassword:'synthetic-password'})).ok,true);
  assert.deepEqual(hash.counts(),{updates:1,refreshes:0,otp:1});
});
test('ambiguous and access-only recovery requests never reach password mutation',async()=>{
  const f=recoveryFixture('live');
  for(const payload of [{accessToken:f.initial},{tokenHash:'synthetic',accessToken:f.initial},{tokenHash:'synthetic',type:'signup'}]) {
    assert.equal((await f.auth.completePasswordReset({type:'recovery',newPassword:'synthetic-password',...payload})).ok,false);
  }
  assert.deepEqual(f.counts(),{updates:0,refreshes:0,otp:0});
});

const verificationHash = 'synthetic_hash_1234567890';
function emailConfirmationFixture(mode:'live'|'foreign'|'unconfirmed'|'revoked'|'revoke-error'|'replayed'|'provider-error'|'no-lookup') {
  const token = syntheticSessionJwt();
  const user = {...syntheticAuthUser({}, {}, 'synthetic@example.invalid'),id:liveUserId,email_confirmed_at:'2026-01-01T00:00:00Z'};
  let exchanges=0; let verifications=0; let revocations=0;
  const provider={auth:{
    async verifyOtp(args:{token_hash:string;type:string}) {
      exchanges++; assert.equal(args.token_hash,verificationHash); assert.equal(args.type,'email');
      if(mode==='provider-error') throw Error('private provider error');
      return mode==='replayed' && exchanges>1 ? {data:{user:null,session:null},error:Error('consumed')} : {data:{user,session:{access_token:token}},error:null};
    },
    async getUser(candidate:string) {verifications++;assert.equal(candidate,token);return {data:{user:{...user,id:mode==='foreign'?'cccccccc-cccc-4ccc-8ccc-cccccccccccc':liveUserId,email_confirmed_at:mode==='unconfirmed'?null:user.email_confirmed_at}},error:null};},
    admin:{async signOut(candidate:string,scope:string) {revocations++;assert.equal(candidate,token);assert.equal(scope,'local');return {error:mode==='revoke-error'?Error('private'):null};}}
  }} as unknown as SupabaseClient;
  const auth=createSupabaseAuthService({...redirectConfig,supabaseUrl:'https://synthetic.example.invalid',supabaseAnonKey:'synthetic',supabaseProjectMatchesExpected:true} as ServerRuntimeConfig,undefined,mode==='no-lookup'?undefined:async()=>mode!=='revoked',()=>provider);
  return {auth,counts:()=>({exchanges,verifications,revocations})};
}
test('email hash callback parses only exact verification path and unambiguous confirmation command',()=>{
  assert.deepEqual(parseEmailHashCallback('/auth/verify-callback','?type=email&token_hash='+verificationHash,''),{type:'email',tokenHash:verificationHash});
  for(const [path,q,h] of [['/auth/reset-callback','?type=email&token_hash='+verificationHash,''],['/auth/verify-callback','?type=recovery&token_hash='+verificationHash,''],['/auth/verify-callback','?type=email&token_hash='+verificationHash+'&token_hash=other',''],['/auth/verify-callback','?type=email&token_hash='+verificationHash,'#access_token=secret']]) assert.equal(parseEmailHashCallback(path,q,h),null);
});
test('email verification service rejects unknown fields and unsupported token types before provider exchange',async()=>{
  const f=emailConfirmationFixture('live');
  for(const input of [null,{type:'recovery',tokenHash:verificationHash},{type:'email',tokenHash:'short'},{type:'email',tokenHash:verificationHash,role:'Admin'}]) {
    assert.equal(parseEmailVerificationCommand(input),null);
    assert.equal((await f.auth.confirmEmailVerification(input)).ok,false);
  }
  assert.deepEqual(f.counts(),{exchanges:0,verifications:0,revocations:0});
});
test('provider-confirmed email hash returns confirmation only and revokes isolated session',async()=>{
  const f=emailConfirmationFixture('live');
  const result=await f.auth.confirmEmailVerification({type:'email',tokenHash:verificationHash});
  assert.equal(result.ok,true);assert.equal(result.code,'EMAIL_CONFIRMED');assert.equal(result.data,undefined);
  assert.deepEqual(f.counts(),{exchanges:1,verifications:1,revocations:1});
});
test('email confirmation rejects foreign identity, unconfirmed email and revoked session with cleanup',async()=>{
  for(const mode of ['foreign','unconfirmed','revoked','revoke-error'] as const){
    const f=emailConfirmationFixture(mode);const result=await f.auth.confirmEmailVerification({type:'email',tokenHash:verificationHash});
    assert.equal(result.ok,false,mode);assert.equal(result.data,undefined);assert.equal(f.counts().revocations,1);
  }
});
test('email hash replay and provider outage cannot establish a session',async()=>{
  const f=emailConfirmationFixture('replayed');const input={type:'email',tokenHash:verificationHash};
  assert.equal((await f.auth.confirmEmailVerification(input)).ok,true);
  assert.equal((await f.auth.confirmEmailVerification(input)).ok,false);
  for(const mode of ['provider-error','no-lookup'] as const){
    const result=await emailConfirmationFixture(mode).auth.confirmEmailVerification(input);
    assert.equal(result.ok,false);assert.equal(result.data,undefined);assert.equal(result.message.includes('private'),false);
  }
});
const reconciliationIdentity={id:liveUserId,email:'synthetic@example.invalid',emailConfirmed:true};
const reconciliationEvidence:RegistrationEvidence={id:'synthetic-reviewed-evidence',userId:liveUserId,email:reconciliationIdentity.email,role:UserRole.OWNER,version:1,state:'Approved'};
function reconciliationFixture(evidence:RegistrationEvidence|null=reconciliationEvidence,initial:ReconciledProfile|null=null,fail=false){
  let stored=initial;let audits=0;let attempts=0;let queue:Promise<unknown>=Promise.resolve();
  const repo:ReconciliationRepository={transaction<T>(userId:string,action:(tx:ReconciliationTransaction)=>Promise<T>):Promise<T>{
    const next=queue.then(async()=>{
      assert.equal(userId,liveUserId);
      const before=stored;const beforeAudits=audits;
      try{
        return await action({
          async getExistingProfile(){return stored;},async getApprovedEvidence(){return evidence;},
          async insertIfAbsentWithAudit(profile,id,version){
            attempts++;assert.equal(id,evidence?.id);assert.equal(version,evidence?.version);
            if(stored)return null;stored=profile;audits++;
            if(fail)throw Error('synthetic transaction failure');return stored;
          }
        }) as T;
      }catch(e){stored=before;audits=beforeAudits;throw e;}
    });
    queue=next.catch(()=>{});return next;
  }};
  return {repo,state:()=>({stored,audits,attempts})};
}
test('registration reconciliation requires confirmed provider identity and reviewed UUID-bound external evidence',async()=>{
  for(const evidence of [null,{...reconciliationEvidence,userId:'foreign'},{...reconciliationEvidence,email:'foreign@example.invalid'},{...reconciliationEvidence,state:'Revoked' as const},{...reconciliationEvidence,role:UserRole.ADMIN},{...reconciliationEvidence,version:0}]){
    const f=reconciliationFixture(evidence);assert.equal((await reconcileRegistration(async()=>reconciliationIdentity,f.repo)).ok,false);assert.equal(f.state().attempts,0);
  }
  const f=reconciliationFixture();assert.equal((await reconcileRegistration(async()=>({...reconciliationIdentity,emailConfirmed:false}),f.repo)).ok,false);assert.equal(f.state().attempts,0);
});
test('concurrent registration reconciliation creates one pending external profile and one audit',async()=>{
  const f=reconciliationFixture();const results=await Promise.all([reconcileRegistration(async()=>reconciliationIdentity,f.repo),reconcileRegistration(async()=>reconciliationIdentity,f.repo)]);
  assert.deepEqual(results.map(x=>x.code).sort(),['PROFILE_EXISTS','PROFILE_RECONCILED']);
  assert.equal(f.state().stored?.status,'Pending Approval');assert.equal(f.state().audits,1);assert.equal(f.state().attempts,1);
});
test('reconciliation preserves existing suspended profile and never overwrites access',async()=>{
  const existing:ReconciledProfile={userId:liveUserId,email:reconciliationIdentity.email,role:UserRole.BROKER,status:'Suspended'};
  const f=reconciliationFixture(reconciliationEvidence,existing);
  assert.equal((await reconcileRegistration(async()=>reconciliationIdentity,f.repo)).code,'PROFILE_EXISTS');
  assert.deepEqual(f.state(),{stored:existing,audits:0,attempts:0});
});
test('reconciliation rolls back synthetic profile and audit on transaction failure',async()=>{
  const f=reconciliationFixture(reconciliationEvidence,null,true);
  assert.equal((await reconcileRegistration(async()=>reconciliationIdentity,f.repo)).code,'RECONCILIATION_UNCONFIRMED');
  assert.equal(f.state().stored,null);assert.equal(f.state().audits,0);
});
