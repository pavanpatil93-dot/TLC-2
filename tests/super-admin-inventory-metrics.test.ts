import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOperationalInventoryReport } from '../server/superAdminInventoryMetrics.js';
import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const base = {portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectName:'Synthetic tower',location:'Kharadi',
  archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,
  verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',lastVerifiedDate:'2026-12-01',
  builtUpAreaSqFt:800,priceOrRent:40000,ownerPhone:'PRIVATE_OWNER',brokerPhone:'PRIVATE_BROKER',unitNumber:'PRIVATE_UNIT'} as PropertyItem;
const p=(id:string,patch:Partial<PropertyItem>={}):PropertyItem=>({...base,id,propertyCode:'CP-'+id,...patch});
const report=(records:PropertyItem[],date='2026-12-15',days=60)=>buildOperationalInventoryReport({state:'complete',records,observedAt:'2026-12-15T10:00:00Z'},date,days);
function ready(records:PropertyItem[],date?:string,days?:number){
  const r=report(records,date,days);assert.equal(r.state,'ready');if(r.state!=='ready')throw Error(r.reason);return r;
}
test('complete empty dataset has genuine zero; unavailable and partial never produce counts',()=>{
  const r=ready([]);assert.equal(r.metrics.commercialTotal,0);assert.deepEqual(r.queue,[]);
  for(const state of ['unavailable','partial'] as const){
    const missing=buildOperationalInventoryReport({state,reason:'incomplete-scope'},'2026-12-15');
    assert.deepEqual(missing,{state:'unavailable',reason:'incomplete-scope',metrics:null,queue:null});
  }
});
test('commercial metrics exclude residential and dummy records; closed history remains separate',()=>{
  const r=ready([p('a'),p('res',{portfolio:'Residential',tab:InventoryTab.RESIDENTIAL_RENT}),
    p('dummy',{propertyCode:'TEST-99'}),p('closed',{availabilityStatus:AvailabilityStatus.SOLD}),
    p('archived',{archiveStatus:ArchiveStatus.ARCHIVED})]);
  assert.equal(r.metrics.commercialTotal,3);assert.equal(r.metrics.active,1);assert.equal(r.metrics.closedOrArchived,2);
  assert.equal(r.metrics.excludedResidential,1);assert.equal(r.metrics.excludedTest,1);assert.equal(r.metrics.publicEligible,1);
});
test('available lease, sale and preleased buckets are disjoint and exclude hold/negotiation/token',()=>{
  const r=ready([p('lease'),p('shop',{tab:InventoryTab.SHOP_LEASE}),p('sale',{tab:InventoryTab.OFFICE_OUTRIGHT}),
    p('pre',{tab:InventoryTab.PRE_LEASED}),p('hold',{availabilityStatus:AvailabilityStatus.ON_HOLD}),
    p('neg',{availabilityStatus:AvailabilityStatus.UNDER_NEGOTIATION}),p('token',{availabilityStatus:AvailabilityStatus.TOKEN_RECEIVED})]);
  assert.equal(r.metrics.publicEligible,7);assert.equal(r.metrics.availableLease,2);
  assert.equal(r.metrics.availableSale,1);assert.equal(r.metrics.availablePreLeased,1);
});
test('verified but incomplete or source-missing listings are not public',()=>{
  const r=ready([p('area',{builtUpAreaSqFt:0,carpetAreaSqFt:0,saleableAreaSqFt:0}),
    p('price',{priceOrRent:0}),p('source',{sourceMissingFromMasterSheet:true})]);
  assert.equal(r.metrics.publicEligible,0);assert.equal(r.metrics.verifiedUnpublished,3);assert.equal(r.metrics.sourceMissing,1);
  assert.equal(r.queue[0].propertyId,'source');
});
test('pending WhatsApp source remains nonpublic under DEV1 strict publication policy',()=>{
  const r=ready([p('wa',{propertyCode:'WA-SYNTHETIC',sourceRef:'Commercial Lease Inventory!R12',verificationStatus:VerificationStatus.PENDING})]);
  assert.equal(r.metrics.verifiedPublicEligible,0);assert.equal(r.metrics.availableLease,0);
  assert.equal(r.metrics.pendingVerificationPublicEligible,0);assert.equal(r.metrics.publicEligible,0);
  assert.equal(r.metrics.pendingVerification,1);
});
test('review queues deduplicate a listing with several reasons and never expose contacts',()=>{
  const r=ready([p('multi',{approvalStatus:'Pending Review',verificationStatus:VerificationStatus.PENDING,
    availabilityStatus:AvailabilityStatus.NOT_CONFIRMED,sourceMissingFromMasterSheet:true}),p('closed',{availabilityStatus:AvailabilityStatus.LEASED,verificationStatus:VerificationStatus.PENDING})]);
  assert.equal(r.metrics.pendingSubmissions,1);assert.equal(r.metrics.pendingVerification,1);
  assert.equal(r.queue.length,1);assert.deepEqual(r.queue[0].reasons,['source-missing','pending-submission','verification-required','availability-unconfirmed']);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);
});
test('staleness is inclusive at threshold; missing, impossible and future dates are distinct',()=>{
  const r=ready([p('boundary',{lastVerifiedDate:'2026-10-16'}),p('current',{lastVerifiedDate:'2026-10-17'}),
    p('missing',{lastVerifiedDate:''}),p('invalid',{lastVerifiedDate:'2026-02-30'}),p('future',{lastVerifiedDate:'2026-12-16'})]);
  assert.equal(r.metrics.staleVerification,1);assert.equal(r.metrics.missingVerificationDate,3);
  assert.equal(r.queue.filter(x=>x.reasons.includes('verification-overdue')).length,1);
});
test('duplicate identity or code prevents authoritative counts',()=>{
  for(const rows of [[p('x'),p('x')],[p('a'),p('b',{propertyCode:' cp-A '})]]){
    const r=report(rows);assert.equal(r.state,'unavailable');assert.equal(r.metrics,null);
    if(r.state==='unavailable')assert.equal(r.reason,'duplicate-identity');
  }
});
test('invalid input and inconsistent commercial classification fail closed',()=>{
  for(const r of [report([p('bad',{tab:InventoryTab.RESIDENTIAL_RENT})]),report([p('bad',{id:''})]),
    report([],'2026-02-30'),report([],'2026-12-15',0),buildOperationalInventoryReport({state:'complete',records:[],observedAt:'bad'},'2026-12-15')]){
    assert.equal(r.state,'unavailable');assert.equal(r.metrics,null);
  }
});
test('independent state totals reconcile without treating queue overlap as unique properties',()=>{
  const r=ready([p('live'),p('pending',{approvalStatus:'Pending Review',verificationStatus:VerificationStatus.PENDING}),
    p('closed',{archiveStatus:ArchiveStatus.ARCHIVED}),p('hold',{availabilityStatus:AvailabilityStatus.ON_HOLD})]);
  const m=r.metrics;assert.equal(m.commercialTotal,m.active+m.closedOrArchived);
  assert.equal(m.active,m.publicEligible+m.unpublishedActive);
  assert.equal(m.publicEligible,m.verifiedPublicEligible+m.pendingVerificationPublicEligible);
});
