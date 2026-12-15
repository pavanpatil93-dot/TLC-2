import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { registerOwnerListingsRoute } from '../server/ownerListingsRoute.ts';
import { createOwnerListingsRepository } from '../server/ownerListingsRepository.ts';

const path = '/api/owner/listings';
const nativeFixture = process.env.TLC_OWNER_HTTP_NATIVE_FIXTURE === '1';
const express = nativeFixture ? null : (await import('express')).default;
const owner = id => ({ id, name: 'Same Name', phone: 'synthetic-phone', role: 'Property Owner', status: 'Active', tokenVerified: true });
const property = (id, submittedById, approvalStatus = 'Pending Review') => ({
  id, submittedById, approvalStatus, portfolio: 'Commercial', tab: 'Off Lease',
  ownerName: 'Same Name', ownerPhone: 'synthetic-phone', brokerPhone: 'PRIVATE',
  unitNumber: 'PRIVATE', remarks: 'PRIVATE', source: 'PRIVATE', mediaItems: [{url:'PRIVATE'}],
  verificationStatus: 'Pending', availabilityStatus: 'Not Confirmed', archiveStatus: 'Active',
});

async function fixture(t) {
  const sessions = new Map([['fixture-a', owner('A')], ['fixture-b', owner('B')],
    ['fixture-suspended', {...owner('A'), status:'Suspended'}],
    ['fixture-pending', {...owner('A'), status:'Pending Approval'}],
    ['fixture-broker', {...owner('A'), role:'Broker'}],
    ['fixture-unverified', {...owner('A'), tokenVerified:false}]]);
  const rows = [property('a-draft','A','Draft'), property('a-review','A'),
    property('a-returned','A','Returned for Correction'), property('b-review','B'),
    property('legacy',undefined), {...property('residential','A'), portfolio:'Residential'}];
  const calls = [];
  let unavailable = false;
  // Deliberately over-return rows to verify the second authorization boundary in the real selector.
  const repository = createOwnerListingsRepository(async (sql, params) => {
    calls.push({sql,params});
    if (unavailable) throw Error('PRIVATE database credential detail');
    return rows.map(payload => ({payload}));
  });
  const attachFixturePrincipal = req => {
    const token = /^Bearer ([^ ]+)$/.exec(req.headers.authorization || '')?.[1];
    req.principal = sessions.get(token) ?? null;
  };
  let server;
  if (express) {
    const app = express();
    app.use((req,_res,next) => { attachFixturePrincipal(req); next(); });
    registerOwnerListingsRoute(app, repository);
    server = createServer(app);
  } else {
    // Offline transport fixture only; CI uses real Express. No production middleware emulation claim.
    let handler;
    registerOwnerListingsRoute({get(route, fn) { assert.equal(route,path); handler=fn; }}, repository);
    server = createServer(async (req,res) => {
      if (req.method !== 'GET' || new URL(req.url,'http://localhost').pathname !== path) { res.writeHead(404).end(); return; }
      attachFixturePrincipal(req);
      const response = {
        set(k,v) { res.setHeader(k,v); return this; },
        vary(k) { res.setHeader('Vary',k); return this; },
        status(s) { res.statusCode=s; return this; },
        json(value) { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(value)); return this; },
      };
      try { await handler(req,response); } catch { res.writeHead(500).end(); }
    });
  }
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  async function get(token, query='', extraHeaders={}) {
    const headers = {...extraHeaders, ...(token ? {Authorization:`Bearer ${token}`} : {})};
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}${query}`, {headers});
    assert.match(response.headers.get('cache-control') || '', /\bprivate\b/);
    assert.match(response.headers.get('cache-control') || '', /\bno-store\b/);
    assert.match(response.headers.get('vary') || '', /\bauthorization\b/i);
    return {status:response.status, body:await response.json()};
  }
  return {get,calls,sessions,fail(){unavailable=true;}};
}

test('concurrent authenticated accounts see distinct scopes despite forged query selectors', async t => {
  const f=await fixture(t);
  const [a,b]=await Promise.all([f.get('fixture-a','?accountId=B'),f.get('fixture-b','?accountId=A')]);
  assert.equal(a.status,200); assert.equal(b.status,200);
  assert.deepEqual(a.body.items.map(x=>x.id),['a-draft','a-review','a-returned']);
  assert.deepEqual(b.body.items.map(x=>x.id),['b-review']);
  assert.deepEqual(f.calls.map(x=>x.params[0]).sort(),['A','B']);
});
test('missing, invalid or unverified bearer cannot read even with forged identity headers', async t => {
  const f=await fixture(t);
  for(const token of [null,'unknown','fixture-unverified']) {
    const r=await f.get(token,'?accountId=A',{'X-Account-ID':'A','Cookie':'accountId=A'});
    assert.deepEqual(r,{status:401,body:{ok:false,code:'UNAUTHORIZED'}});
  }
  assert.equal(f.calls.length,0);
});
test('revoked fixture session loses access on next HTTP request', async t => {
  const f=await fixture(t);
  assert.equal((await f.get('fixture-a')).status,200);
  f.sessions.delete('fixture-a');
  assert.equal((await f.get('fixture-a')).status,401);
  assert.equal(f.calls.length,1);
});
test('suspended, pending and broker principals are denied before repository access', async t => {
  const f=await fixture(t);
  for(const token of ['fixture-suspended','fixture-pending','fixture-broker']) {
    assert.deepEqual(await f.get(token),{status:403,body:{ok:false,code:'FORBIDDEN'}});
  }
  assert.equal(f.calls.length,0);
});
test('same token is denied after fixture account suspension', async t => {
  const f=await fixture(t);
  assert.equal((await f.get('fixture-a')).status,200);
  f.sessions.set('fixture-a',{...owner('A'),status:'Suspended'});
  assert.equal((await f.get('fixture-a')).status,403);
  assert.equal(f.calls.length,1);
});
test('draft, review and returned states are preserved without claiming legal ownership', async t => {
  const f=await fixture(t);
  const r=await f.get('fixture-a');
  assert.deepEqual(r.body.items.map(x=>x.approvalStatus),['Draft','Pending Review','Returned for Correction']);
  for(const item of r.body.items) {
    assert.equal(item.verificationStatus,'Pending');
    for(const key of ['ownerName','ownerPhone','brokerPhone','unitNumber','remarks','source','mediaItems','submittedById','ownershipVerified','claimStatus']) assert.ok(!(key in item));
  }
  assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
});
test('matching name and phone never grant access to unclaimed or foreign inventory', async t => {
  const f=await fixture(t);
  const r=await f.get('fixture-a','?propertyId=legacy&ownerPhone=synthetic-phone');
  assert.equal(r.body.count,3);
  assert.ok(!r.body.items.some(x=>['legacy','b-review','residential'].includes(x.id)));
});
test('database failure produces confidential no-store 503, not misleading empty success', async t => {
  const f=await fixture(t); f.fail();
  assert.deepEqual(await f.get('fixture-a'),{status:503,body:{ok:false,code:'OWNER_LISTINGS_UNAVAILABLE'}});
  assert.equal(f.calls.length,1);
});
