import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Pool,PoolClient} from 'pg';
import {createOperationalInventoryReader,type PersistedCommercialPriceEvidence} from '../server/superAdminCanonicalInventoryReader.js';
import {assembleOperationalSources} from '../server/superAdminOperationalAssembler.js';
import {UserRole,InventoryTab,ArchiveStatus,AvailabilityStatus,VerificationStatus,type PropertyItem} from '../src/types/tlc.js';
import type {AuthenticatedPrincipal} from '../server/roles.js';

const stamp='2026-12-15T19:00:00.123456Z',version='2026-12-15T18:00:00.000001Z';
const scope={actorId:'admin-a',segment:'Commercial',coverage:'commercial-management'} as const;
const principal:AuthenticatedPrincipal={id:scope.actorId,email:'fixture@theleasingcompany.in',name:'Fixture',phone:'',
  role:UserRole.SUPER_ADMIN,status:'Active',division:'Commercial',authProvider:'staff',tokenVerified:true};
const p={id:'property-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectName:'Tower',
  location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,verificationStatus:VerificationStatus.VERIFIED,
  availabilityStatus:AvailabilityStatus.AVAILABLE,approvalStatus:'Approved',lastVerifiedDate:'2026-12-01',
  builtUpAreaSqFt:800,priceOrRent:40000,rent:40000,priceSale:null,ownerPhone:'PRIVATE_CONTACT'} as unknown as PropertyItem;
const row={id:p.id,property_code:p.propertyCode,verification_status:p.verificationStatus,availability_status:p.availabilityStatus,
  version,observed_at:stamp,payload:p};
const price:PersistedCommercialPriceEvidence={propertyId:p.id,propertyCode:p.propertyCode,version,currency:'INR',kind:'lease',
  priceOrRent:40000,rent:40000,priceSale:null};
function fixture(opts:{rows?:unknown[];actor?:unknown;error?:boolean}={}){
  const calls:Array<{sql:string;params?:unknown[]}>=[];let releases=0;
  const client={query:async(sql:string,params?:unknown[])=>{
    calls.push({sql,params});
    if(sql.includes('FROM tlc_user_profiles'))return {rows:opts.actor===null?[]:[opts.actor??{user_id:scope.actorId,email:principal.email,role:principal.role,status:'Active'}]};
    if(sql.includes('FROM tlc_properties')){if(opts.error)throw Error('PRIVATE_DB');return {rows:opts.rows??[row]};}
    if(sql.startsWith('SELECT to_char'))return {rows:[{observed_at:stamp}]};
    return {rows:[]};
  },release:()=>{releases++;}} as unknown as PoolClient;
  const pool={connect:async()=>client} as Pick<Pool,'connect'>;
  return {pool,calls,releases:()=>releases,client};
}
const read=(f:ReturnType<typeof fixture>,prices:PersistedCommercialPriceEvidence[]=[price])=>
  createOperationalInventoryReader(f.pool,{readPriceEvidence:async(client,ids)=>{
    assert.equal(client,f.client);assert.deepEqual(ids.map(v=>v.version),[version]);return prices;
  }})(scope);
test('read-only repeatable-read snapshot checks exact actor, uses bound commercial scope, preserves native version for evidence',async()=>{
  const f=fixture(),r=await read(f);assert.equal(r.state,'complete');
  if(r.state!=='complete')throw Error('fixture failed');
  assert.equal(r.observedAt,stamp);assert.equal(r.records.length,1);
  assert.equal(r.records[0].ownerPhone,undefined);
  assert.deepEqual(f.calls.find(c=>c.sql.includes('FROM tlc_user_profiles'))?.params,[scope.actorId]);
  assert.deepEqual(f.calls.find(c=>c.sql.includes('FROM tlc_properties'))?.params,['Commercial',5001]);
  assert.equal(f.calls[0].sql,'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  assert.equal(f.calls.at(-1)?.sql,'COMMIT');assert.equal(f.releases(),1);
});
test('empty complete inventory is zero without needing price evidence',async()=>{
  const f=fixture({rows:[]}),r=await createOperationalInventoryReader(f.pool)(scope);
  assert.equal(r.state,'complete');if(r.state==='complete')assert.deepEqual(r.records,[]);
});
test('no source price evidence means unavailable, never count unverified legacy amount as public',async()=>{
  const f=fixture();assert.equal((await createOperationalInventoryReader(f.pool)(scope)).state,'unavailable');
  assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');assert.equal(f.releases(),1);
});
test('unknown unit, inconsistent rent, stale native version and duplicate evidence fail closed',async()=>{
  for(const prices of [[{...price,currency:'USD'}],[{...price,rent:39999}],
    [{...price,version:'2026-12-15T18:00:00.000002Z'}],[price,price],[]]){
    const f=fixture();assert.equal((await read(f,prices as PersistedCommercialPriceEvidence[])).state,'unavailable');
    assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');
  }
});
test('row identity, status, classification and microsecond version mismatch fail closed',async()=>{
  for(const bad of [{...row,id:'other'},{...row,availability_status:'Sold'},{...row,version:'2026-12-15T19:00:00.123457Z'},
    {...row,version:'2026-12-15T18:00:00.000Z'},{...row,payload:{...p,portfolio:'Residential'}}]){
    const f=fixture({rows:[bad]});assert.equal((await read(f)).state,'unavailable');
    assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');
  }
});
test('duplicate canonical codes and capped population withhold all metrics',async()=>{
  const duplicate={...row,id:'property-b',payload:{...p,id:'property-b'}};
  const f=fixture({rows:[row,duplicate]});assert.equal((await read(f)).state,'unavailable');
  const capped=fixture({rows:[row,duplicate]});
  assert.equal((await createOperationalInventoryReader(capped.pool,{maxRows:1})(scope)).state,'unavailable');
  assert.deepEqual(capped.calls.find(c=>c.sql.includes('FROM tlc_properties'))?.params,['Commercial',2]);
});
test('revoked, absent or non-authoritative persisted staff cannot read inventory',async()=>{
  for(const actor of [null,{user_id:scope.actorId,email:principal.email,role:principal.role,status:'Suspended'},
    {user_id:scope.actorId,email:'fixture@example.invalid',role:principal.role,status:'Active'},
    {user_id:'other',email:principal.email,role:principal.role,status:'Active'}]){
    const f=fixture({actor});assert.equal((await read(f)).state,'unavailable');
    assert.equal(f.calls.some(c=>c.sql.includes('FROM tlc_properties')),false);
  }
});
test('query failure and invalid scope are isolated without raw database error',async()=>{
  const f=fixture({error:true});assert.deepEqual(await read(f),{state:'unavailable',reason:'read-failed'});
  assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');assert.equal(f.releases(),1);
  const g=fixture();assert.equal((await createOperationalInventoryReader(g.pool)({...scope,actorId:'PUBLIC-WEB'})).state,'unavailable');
  assert.equal(g.calls.length,0);
});
test('pool acquisition timeout releases late connection without issuing any SQL',async()=>{
  const f=fixture();let resolve!:(c:PoolClient)=>void;
  const pool={connect:()=>new Promise<PoolClient>(r=>{resolve=r;})} as Pick<Pool,'connect'>;
  const result=await createOperationalInventoryReader(pool,{connectTimeoutMs:5})(scope);
  assert.equal(result.state,'unavailable');resolve(f.client);await new Promise(r=>setTimeout(r,0));
  assert.equal(f.releases(),1);assert.equal(f.calls.length,0);
});
test('snapshot acquired after request start is valid only within trusted completion clock',async()=>{
  const reader={readInventory:createOperationalInventoryReader(fixture().pool,{readPriceEvidence:async()=>[price]})};
  const start=new Date('2026-12-15T19:00:00.000Z'),end=new Date('2026-12-15T19:00:00.200Z');
  const r=await assembleOperationalSources(reader,principal,{now:start,observationClock:()=>end});
  assert.equal(r.inventory.state,'ready');
  const stale=await assembleOperationalSources(reader,principal,{now:start});
  assert.equal(stale.inventory.state,'unavailable');
});
