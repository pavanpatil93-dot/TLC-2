import test from 'node:test';
import assert from 'node:assert/strict';
import { registerOwnerListingsRoute } from '../server/ownerListingsRoute.ts';
const owner = { id: 'A', role: 'Property Owner', status: 'Active', tokenVerified: true };
const unit = { id: '1', submittedById: 'A', portfolio: 'Commercial', tab: 'Off Lease', ownerPhone: 'SECRET', approvalStatus: 'Pending Review' };
async function invoke(principal, rows = [unit], fail = false) {
  let handler, reads = 0, status = 200, body;
  const accountIds = [];
  const headers = {};
  registerOwnerListingsRoute({ get(path, fn) { assert.equal(path, '/api/owner/listings'); handler = fn; } }, {
    async listOwnerProperties(id) { reads++; accountIds.push(id); if (fail) throw Error('SECRET database detail'); return rows; }
  });
  const res = { set(k,v) { headers[k] = v; return this; }, vary(k) { headers.Vary = k; return this; }, status(s) { status = s; return this; }, json(v) { body = v; return this; } };
  await handler({ principal, query: { accountId: 'B' }, body: { submittedById: 'B' } }, res);
  assert.equal(headers['Cache-Control'], 'private, no-store, max-age=0');
  assert.equal(headers.Vary, 'Authorization');
  return { status, body, reads, accountIds };
}
test('missing or unverified session denied before DB read', async () => {
  for (const p of [null, {...owner, tokenVerified:false}]) { const r = await invoke(p); assert.equal(r.status,401); assert.equal(r.reads,0); }
});
test('non-owner and inactive owner denied before DB read', async () => {
  for (const p of [{...owner,role:'Broker'}, {...owner,role:'Super Administrator'}, {...owner,status:'Suspended'}, {...owner,status:'Pending Approval'}, {...owner,id:' '}]) { const r = await invoke(p); assert.equal(r.status,403); assert.equal(r.reads,0); }
});
test('two accounts isolated; forged account selectors ignored', async () => {
  const rows = [unit, {...unit,id:'2',submittedById:'B'}, {...unit,id:'3',submittedById:undefined}];
  const a = await invoke(owner,rows), b = await invoke({...owner,id:'B'},rows);
  assert.deepEqual(a.accountIds,['A']); assert.deepEqual(b.accountIds,['B']);
  assert.deepEqual(a.body.items.map(x=>x.id),['1']); assert.deepEqual(b.body.items.map(x=>x.id),['2']);
});
test('private fields redacted and pending status preserved', async () => {
  const r = await invoke(owner); assert.equal(r.status,200); assert.equal(r.body.count,1); assert.equal(r.body.items[0].approvalStatus,'Pending Review'); assert.ok(!JSON.stringify(r.body).includes('SECRET')); assert.ok(!('submittedById' in r.body.items[0]));
});
test('empty scope returns empty results; residential excluded', async () => {
  const r = await invoke(owner,[{...unit,portfolio:'Residential'}]); assert.deepEqual(r.body,{ok:true,count:0,items:[]});
});
test('database outage is explicit and does not leak details', async () => {
  const r = await invoke(owner,[],true); assert.equal(r.status,503); assert.deepEqual(r.body,{ok:false,code:'OWNER_LISTINGS_UNAVAILABLE'});
});
test('missing scoped repository method fails closed without unscoped fallback', async () => {
  let handler, status, reads = 0;
  registerOwnerListingsRoute({get(_path,fn) { handler=fn; }}, {async listProperties() { reads++; return [unit]; }});
  const res={set(){return this;},vary(){return this;},status(s){status=s;return this;},json(){return this;}};
  await handler({principal:owner},res); assert.equal(status,503); assert.equal(reads,0);
});
