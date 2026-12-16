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

import { authCallbackUrl } from '../server/authRedirect';
import { parseAuthCallback, parseEmailHashCallback } from '../src/lib/authCallback';
import { verifyLiveSession } from '../server/sessionLiveness';

const releaseRedirectConfig = { publicHostname: 'https://theleasingcompany.in', resolvedAllowedOrigins: ['https://theleasingcompany.in','https://preview.example.invalid','http://localhost:5173'], isProduction: true };
test('release auth redirects pin production to the configured origin and allow only explicit nonproduction origins', () => {
  for (const origin of ['https://preview.example.invalid','https://evil.invalid','https://theleasingcompany.in.evil.invalid','https://theleasingcompany.in@evil.invalid','https://theleasingcompany.in/path','https://theleasingcompany.in?x=1','http://localhost:5173']) {
    assert.equal(authCallbackUrl(releaseRedirectConfig,'recovery',origin),'https://theleasingcompany.in/auth/reset-callback');
  }
  assert.equal(authCallbackUrl(releaseRedirectConfig,'verify'),'https://theleasingcompany.in/auth/verify-callback');
  const staging = {...releaseRedirectConfig,isProduction:false};
  assert.equal(authCallbackUrl(staging,'recovery','http://localhost:5173'),'http://localhost:5173/auth/reset-callback');
  assert.equal(authCallbackUrl(staging,'recovery','http://localhost:5174'),'https://theleasingcompany.in/auth/reset-callback');
  assert.equal(authCallbackUrl({...releaseRedirectConfig,publicHostname:'https://theleasingcompany.in/path'},'recovery'),null);
});
test('release recovery parser rejects ambiguous, misplaced or unsafe callback credentials', () => {
  assert.deepEqual(parseAuthCallback('/auth/reset-callback','?type=recovery&token_hash=synthetic',''),{kind:'recovery',type:'recovery',tokenHash:'synthetic'});
  assert.deepEqual(parseAuthCallback('/auth/reset-callback','','#type=recovery&access_token=a&refresh_token=b'),{kind:'recovery',type:'recovery',accessToken:'a',refreshToken:'b'});
  assert.equal(parseAuthCallback('/properties/abc','','#type=recovery&access_token=a&refresh_token=b'),null);
  for (const [q,h] of [['?type=recovery&token_hash=a&token_hash=b',''],['?type=recovery&access_token=a&refresh_token=b',''],['?type=signup&token_hash=a',''],['?type=recovery&token_hash=a','#access_token=b&refresh_token=c'],['?type=recovery&error_description=PRIVATE_PROVIDER_ERROR',''],['?token_hash=a','']]) {
    const result=parseAuthCallback('/auth/reset-callback',q,h);
    assert.ok(result && result.kind==='recovery' && result.errorDescription);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PROVIDER_ERROR|accessToken|refreshToken|tokenHash/);
  }
});
test('verification callback parsing does not adopt session credentials or infer verified identity',()=>{
  assert.deepEqual(parseAuthCallback('/auth/verify-callback','','#type=signup&access_token=a&refresh_token=b'),{kind:'verify',errorDescription:undefined});
  const tokenHash='synthetic_token_hash_123';
  assert.deepEqual(parseEmailHashCallback('/auth/verify-callback','?type=email&token_hash='+tokenHash,''),{type:'email',tokenHash});
  assert.equal(parseEmailHashCallback('/auth/verify-callback','?type=email&token_hash='+tokenHash,'#access_token=a'),null);
  assert.equal(parseEmailHashCallback('/auth/verify-callback','?type=email&token_hash='+tokenHash+'&token_hash=other',''),null);
});
const fixtureUser='10000000-0000-4000-8000-000000000001';
const fixtureSession='20000000-0000-4000-8000-000000000002';
function releaseSessionToken(claims:Record<string,unknown>={}) {
  return ['e30',Buffer.from(JSON.stringify({sub:fixtureUser,session_id:fixtureSession,exp:Date.now()/1000+600,...claims})).toString('base64url'),'synthetic'].join('.');
}
test('gated session contract validates provider identity before account-bound liveness lookup',async()=>{
  const token=releaseSessionToken();let lookups=0;
  assert.equal(await verifyLiveSession(token,async candidate=>{assert.equal(candidate,token);return {id:fixtureUser};},async (session,user)=>{lookups++;assert.equal(session,fixtureSession);assert.equal(user,fixtureUser);return true;}),true);
  assert.equal(lookups,1);
  for (const invalid of [releaseSessionToken({sub:'different'}),releaseSessionToken({session_id:'invalid'}),releaseSessionToken({exp:0}),'not-a-token']) {
    assert.equal(await verifyLiveSession(invalid,async()=>({id:fixtureUser}),async()=>{lookups++;return true;}),false);
  }
  assert.equal(await verifyLiveSession(token,async()=>null,async()=>{lookups++;return true;}),false);
  assert.equal(lookups,1);
  assert.equal(await verifyLiveSession(token,async()=>({id:fixtureUser}),async()=>false),false);
  assert.equal(await verifyLiveSession(token,async()=>({id:fixtureUser}),async()=>{throw Error('synthetic DB unavailable');}),false);
});

import { createAuthSessionLookup } from '../server/authSessionRepository';
import { confirmEmailTokenHash, parseEmailVerificationCommand, type EmailVerificationProvider } from '../server/authEmailVerification';

test('session repository uses parameterized account-bound SQL and rejects malformed IDs before query',async()=>{
  let calls=0;
  const lookup=createAuthSessionLookup(async(sql,params)=>{
    calls++;
    assert.equal(sql,'SELECT EXISTS (SELECT 1 FROM auth.sessions WHERE id = $1::uuid AND user_id = $2::uuid) AS live');
    assert.deepEqual(params,[fixtureSession,fixtureUser]);
    return [{live:true}];
  });
  assert.equal(await lookup(fixtureSession,fixtureUser),true);
  assert.equal(await lookup("invalid' OR 1=1",fixtureUser),false);
  assert.equal(await lookup(fixtureSession,'invalid-user'),false);
  assert.equal(calls,1);
  for(const rows of [[],[{live:false}],[{live:'true'}],[{live:true},{live:true}]]) {
    assert.equal(await createAuthSessionLookup(async()=>rows)(fixtureSession,fixtureUser),false);
  }
  assert.equal(await createAuthSessionLookup(async()=>{throw Error('synthetic database unavailable');})(fixtureSession,fixtureUser),false);
});

const emailCommand={tokenHash:'synthetic_token_hash_123',type:'signup'} as const;
const emailUser={id:fixtureUser,email:'verified@example.invalid',email_confirmed_at:'2026-12-16T00:00:00Z'};
function emailProvider(overrides:Partial<EmailVerificationProvider>={}) {
  const token=releaseSessionToken();
  const calls:string[]=[];
  const provider:EmailVerificationProvider={
    exchange:async(hash,type)=>{calls.push('exchange');assert.equal(hash,emailCommand.tokenHash);assert.equal(type,emailCommand.type);return {user:emailUser,accessToken:token};},
    verifyUser:async(candidate)=>{calls.push('verify');assert.equal(candidate,token);return emailUser;},
    revoke:async(candidate)=>{calls.push('revoke');assert.equal(candidate,token);return {};},
    ...overrides,
  };
  return {provider,calls,token};
}
test('email confirmation validates command and never exchanges without trusted session lookup',async()=>{
  const {provider,calls}=emailProvider();
  for(const input of [null,[],{}, {...emailCommand,role:'Admin'}, {...emailCommand,type:'recovery'}, {...emailCommand,tokenHash:'short'}]){
    assert.equal(parseEmailVerificationCommand(input),null);
    assert.equal((await confirmEmailTokenHash(input,provider,async()=>true)).statusCode,400);
  }
  assert.equal((await confirmEmailTokenHash(emailCommand,provider)).statusCode,503);
  assert.deepEqual(calls,[]);
});
test('email confirmation returns only success after matching provider identity, live session and local revocation',async()=>{
  const {provider,calls,token}=emailProvider();
  const result=await confirmEmailTokenHash(emailCommand,provider,async(session,user)=>{calls.push('lookup');assert.equal(session,fixtureSession);assert.equal(user,fixtureUser);return true;});
  assert.deepEqual(calls,['exchange','verify','lookup','revoke']);
  assert.equal(result.code,'EMAIL_CONFIRMED');
  assert.equal(result.ok,true);
  assert.equal(result.data,undefined);
  assert.ok(!JSON.stringify(result).includes(token));
  assert.ok(!JSON.stringify(result).includes(emailUser.email));
});
test('email confirmation fails closed on mismatched identity, missing confirmation, revoked row and cleanup failure',async()=>{
  for(const verified of [{...emailUser,id:fixtureSession},{...emailUser,email:'other@example.invalid'},{...emailUser,email_confirmed_at:null},null]){
    const f=emailProvider({verifyUser:async()=>verified});
    const result=await confirmEmailTokenHash(emailCommand,f.provider,async()=>true);
    assert.equal(result.ok,false);
    assert.equal(result.statusCode,503);
    assert.ok(f.calls.includes('revoke'));
    assert.equal(result.data,undefined);
  }
  const revoked=emailProvider();
  assert.equal((await confirmEmailTokenHash(emailCommand,revoked.provider,async()=>false)).statusCode,503);
  assert.ok(revoked.calls.includes('revoke'));
  const unavailable=emailProvider({revoke:async()=>({error:'PRIVATE_PROVIDER_ERROR'})});
  const failed=await confirmEmailTokenHash(emailCommand,unavailable.provider,async()=>true);
  assert.equal(failed.statusCode,503);
  assert.doesNotMatch(JSON.stringify(failed),/PRIVATE_PROVIDER_ERROR/);
});
test('email confirmation cleans up credentials even if exchange includes malformed user or error',async()=>{
  for(const partial of [{user:null},{user:emailUser,error:'PRIVATE_PROVIDER_ERROR'}]){
    const token=releaseSessionToken();let revocations=0,verifications=0;
    const {provider}=emailProvider({
      exchange:async()=>({...partial,accessToken:token}),
      verifyUser:async()=>{verifications++;return emailUser;},
      revoke:async(candidate)=>{assert.equal(candidate,token);revocations++;return {};},
    });
    const result=await confirmEmailTokenHash(emailCommand,provider,async()=>true);
    assert.equal(result.statusCode,400);
    assert.equal(revocations,1);
    assert.equal(verifications,0);
    assert.equal(result.data,undefined);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PROVIDER_ERROR/);
  }
});

import { confirmRegistrationProfile } from '../server/authRegistration';
import { UserRole } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';
import type { UserProfileRecord } from '../server/db';

test('registration profile confirmation never releases credentials after missing or mismatched persistence',async()=>{
  const principal:AuthenticatedPrincipal={id:fixtureUser,email:'new@example.invalid',name:'Synthetic',phone:'9000000000',role:UserRole.OWNER,status:'Pending Approval',division:'External Portal',authProvider:'email',tokenVerified:true};
  const signup={ok:true,statusCode:201,message:'Synthetic',data:{principal,accessToken:'PRIVATE_ACCESS',refreshToken:'PRIVATE_REFRESH'}};
  for(const persist of [
    async(_p:UserProfileRecord)=>null,
    async(p:UserProfileRecord)=>({...p,userId:fixtureSession}),
    async(p:UserProfileRecord)=>({...p,email:'other@example.invalid'}),
    async(p:UserProfileRecord)=>({...p,role:UserRole.ADMIN}),
    async(p:UserProfileRecord)=>({...p,status:'Active' as const}),
    async(p:UserProfileRecord)=>({...p,status:'Suspended' as const}),
    async(_p:UserProfileRecord)=>{throw Error('PRIVATE_DB_ERROR');},
  ]) {
    const failed=await confirmRegistrationProfile(signup,persist);
    assert.equal(failed.statusCode,503);
    assert.equal(failed.data,undefined);
    assert.doesNotMatch(JSON.stringify(failed),/PRIVATE_/);
  }
  assert.deepEqual(await confirmRegistrationProfile(signup,async p=>p),signup);
});
test('duplicate signup without credentials does not mutate a profile',async()=>{
  const result={ok:true,statusCode:200,message:'Check email'};
  assert.deepEqual(await confirmRegistrationProfile(result,async()=>{throw Error('unexpected write');}),result);
  const malformed={...result,data:{accessToken:'PRIVATE_ACCESS'}};
  assert.equal((await confirmRegistrationProfile(malformed,async()=>null)).statusCode,503);
});

import { revokeCurrentSession, type LogoutProvider } from '../server/authLogout';

test('logout revokes only cookie-bound session when stale bearer belongs to a different account',async()=>{
  const calls:string[]=[];
  const provider:LogoutProvider={
    refresh:async(cookie)=>{calls.push('refresh:'+cookie);return {accessToken:'COOKIE_ACCESS'};},
    revoke:async(token,scope)=>{calls.push(scope+':'+token);return {};},
  };
  const result=await revokeCurrentSession(provider,'STALE_ACCESS','CURRENT_COOKIE');
  assert.deepEqual(calls,['refresh:CURRENT_COOKIE','local:COOKIE_ACCESS']);
  assert.equal(result.code,'SESSION_REVOKED');assert.equal(result.data,undefined);
  assert.doesNotMatch(JSON.stringify(result),/COOKIE_ACCESS|CURRENT_COOKIE|STALE_ACCESS/);
  calls.length=0;
  assert.equal((await revokeCurrentSession(provider,'CURRENT_ACCESS')).ok,true);
  assert.deepEqual(calls,['local:CURRENT_ACCESS']);
});
test('logout fails closed without fallback to stale bearer or leaking provider errors',async()=>{
  let revocations=0;
  for(const refresh of [async()=>({error:'PRIVATE_PROVIDER_ERROR'}),async()=>({accessToken:''}),async()=>{throw Error('PRIVATE_PROVIDER_ERROR');}]){
    const result=await revokeCurrentSession({refresh,revoke:async()=>{revocations++;return {}; }},'STALE_ACCESS','COOKIE');
    assert.equal(result.statusCode,503);assert.equal(result.code,'LOGOUT_UNCONFIRMED');
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PROVIDER_ERROR|STALE_ACCESS|COOKIE/);
  }
  assert.equal(revocations,0);
  for(const revoke of [async()=>({error:'PRIVATE_PROVIDER_ERROR'}),async()=>{throw Error('PRIVATE_PROVIDER_ERROR');}]){
    const result=await revokeCurrentSession({refresh:async()=>({accessToken:'SYNTHETIC'}),revoke},'BEARER');
    assert.equal(result.statusCode,503);assert.equal(result.data,undefined);
  }
  assert.equal((await revokeCurrentSession(null,'BEARER')).statusCode,503);
  assert.equal((await revokeCurrentSession(null)).code,'NO_LOCAL_SESSION');
});
