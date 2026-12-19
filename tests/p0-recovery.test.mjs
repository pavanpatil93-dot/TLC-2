import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCommercialOperationalRows } from '../server/operationalInventoryScope.ts';
import { createPostgresShortsPublicHost } from '../server/tlcShortsPublicHost.mjs';

test('operational inventory reads canonical portfolio, never project/account division', () => {
  const rows = [
    {id:'commercial', portfolio:'Commercial'},
    {id:'residential', portfolio:'Residential', division:'Commercial'},
    {id:'unknown', division:'Commercial'},
    {id:'commercial-2', portfolio:'Commercial', division:'Residential'},
  ];
  assert.deepEqual(selectCommercialOperationalRows(rows).map(row=>row.id), ['commercial','commercial-2']);
});
const key=Buffer.alloc(32,17).toString('base64url');
function fakePool({broken=false}={}) {
  const calls=[];
  const pool={async connect(){return {
    async query(sql){calls.push(sql);if(sql.includes('SELECT id FROM tlc_shorts_p1_video')){if(broken)throw Error('SECRET relation missing');return {rows:[]};}return {rows:[]};},
    release(){calls.push('RELEASE');}
  }}};
  return {pool,calls};
}
test('Shorts is unavailable without explicit configuration and strict key',() => {
  const {pool,calls}=fakePool();
  assert.equal(createPostgresShortsPublicHost(pool,false,key),null);
  assert.equal(createPostgresShortsPublicHost(pool,true,'invalid'),null);
  assert.equal(createPostgresShortsPublicHost(null,true,key),null);
  assert.deepEqual(calls,[]);
});
test('configured Shorts host queries the actual candidate repository and reports cache-safe empty result',async()=>{
  const {pool,calls}=fakePool();
  const handler=createPostgresShortsPublicHost(pool,true,key);
  const response=await handler.handle({method:'GET',target:'/api/public/shorts?limit=12'});
  assert.equal(response.status,200);
  assert.deepEqual(response.body,{items:[],nextCursor:null});
  assert.match(response.headers['cache-control'],/no-store/);
  assert.ok(calls.some(sql=>sql.includes('SELECT id FROM tlc_shorts_p1_video')));
  assert.ok(!calls.some(sql=>/^(INSERT|UPDATE|DELETE) /i.test(sql)));
  assert.equal((await handler.handle({method:'GET',target:'/api/public/shorts?limit=999'})).status,400);
});
test('missing Shorts schema fails closed, rolls back and does not expose errors',async()=>{
  const {pool,calls}=fakePool({broken:true});
  const response=await createPostgresShortsPublicHost(pool,true,key).handle({method:'GET',target:'/api/public/shorts'});
  assert.equal(response.status,503);
  assert.deepEqual(response.body,{error:'shorts-unavailable'});
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!JSON.stringify(response).includes('SECRET'));
});

test('configured Shorts host validates action inputs before DB reads and denies absent videos',async()=>{
  const {pool,calls}=fakePool();
  const host=createPostgresShortsPublicHost(pool,true,key);
  for(const target of ['/api/public/shorts/s1/playback','/api/public/shorts/s1/playback?consent=2','/api/public/shorts/s1/association?type=project&publicRef=../admin']) {
    assert.equal((await host.handle({method:'GET',target})).status,400);
  }
  assert.deepEqual(calls,[]);
  const result=await host.handle({method:'GET',target:'/api/public/shorts/s1/playback?consent=0'});
  assert.equal(result.status,404);
  assert.match(result.headers['cache-control'],/no-store/);
  assert.ok(calls.some(sql=>sql.includes('SELECT record FROM tlc_shorts_p1_video')));
  assert.ok(!calls.some(sql=>/^(INSERT|UPDATE|DELETE) /i.test(sql)));
});
