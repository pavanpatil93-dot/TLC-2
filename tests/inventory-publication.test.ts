import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseInventoryTabRows } from '../server/masterSheet.js';
import { calculateRateForBasis, primaryAmountForProperty } from '../src/utils/calculations.js';
import { proposeInventoryReconciliation } from '../server/inventoryReconciliation.js';
import { isVerifiedPublicAvailable, isReverificationCandidate, projectPublicProperty } from '../server/projections.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { AvailabilityStatus, VerificationStatus, ArchiveStatus, UserRole, InventoryTab, AreaRateBasis, type PropertyItem } from '../src/types/tlc.js';

const fixture = { id: 'synthetic-inventory', propertyCode: 'CP-SYNTHETIC', portfolio: 'Commercial', tab: InventoryTab.OFFICE_LEASE, transactionType:'Lease', projectName: 'Synthetic Tower', location: 'Kharadi', builtUpAreaSqFt: 800, priceOrRent: 40000, verificationStatus: VerificationStatus.PENDING, approvalStatus: 'Pending Review', availabilityStatus: AvailabilityStatus.AVAILABLE, archiveStatus: ArchiveStatus.ACTIVE, ownerName: 'PRIVATE_OWNER', ownerPhone: 'PRIVATE_PHONE', unitNumber: 'PRIVATE_UNIT' } as PropertyItem;

async function attempt(existing: PropertyItem, body: object, mode: 'normal' | 'unpublished' | 'unauthenticated' | 'stale' | 'disputed' = 'normal') {
  let saves = 0, resolutions = 0, audits = 0, sheetCalls = 0;
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => mode === 'unauthenticated' ? null : ({id:'admin-fixture',tokenVerified:true, email:'admin@example.invalid', name:'Fixture Admin', role:UserRole.SUPER_ADMIN, status:'Active'}) },
    db: {
      getPropertyByIdOrCode: async () => existing,
      commitPropertyChange: async (_old: PropertyItem,p: PropertyItem) => { saves++; if(mode === 'stale')return null; if(mode === 'unpublished')return {...p,approvalStatus:'Pending Review'}; resolutions++;audits++;return p; },
      resolveReverificationRequestsForProperty: async () => { resolutions++; },
      recordAuditLog: async () => { audits++; },
    },
    masterSheet: { confirmedInventoryCodes:async()=>new Set(mode==='disputed'?[]:[existing.propertyCode]), writeVerificationUpdate: async () => { sheetCalls++; return {ok:false, message:'Synthetic mock, no sheet write'}; } },
  } as unknown as TlcServerDeps;
  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch('http://127.0.0.1:' + address.port + '/api/admin/reverification/' + fixture.id + '/approve', {
      method:'PATCH', headers:{'Content-Type':'application/json', Authorization:'Bearer synthetic'}, body:JSON.stringify(body)
    });
    return {status:response.status, body:await response.json(), saves, resolutions, audits, sheetCalls};
  } finally { await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())); }
}

test('approved persisted commercial listing succeeds with redacted response', async () => {
  const r = await attempt(fixture, {availabilityStatus:AvailabilityStatus.AVAILABLE});
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.saves, 1);
  assert.equal(r.resolutions, 1);
  assert.equal(r.audits,1);assert.equal(r.sheetCalls,0);
  assert.doesNotMatch(JSON.stringify(r.body), /PRIVATE_/);
});
for (const [name, patch] of Object.entries({
  archived: {archiveStatus:ArchiveStatus.ARCHIVED},
  missingSource: {sourceMissingFromMasterSheet:true},
  residential: {portfolio:'Residential'},
  missingArea: {builtUpAreaSqFt:0, carpetAreaSqFt:0, saleableAreaSqFt:0},
  closed: {availabilityStatus:AvailabilityStatus.LEASED},
  pendingAvailability: {availabilityStatus:AvailabilityStatus.VERIFICATION_PENDING},
})) {
  test('reject ' + name + ' before mutation', async () => {
    const r = await attempt({...fixture, ...patch} as PropertyItem, {});
    assert.equal(r.status, 422);
    assert.equal(r.saves + r.resolutions + r.audits + r.sheetCalls, 0);
  });
}
test('reject invalid asking price', async () => {
  const r = await attempt(fixture, {priceOrRent:-1});
  assert.equal(r.status,400); assert.equal(r.saves,0);
});
test('persisted unpublished record cannot report success', async () => {
  const r = await attempt(fixture, {}, 'unpublished');
  assert.equal(r.status,409); assert.equal(r.body.ok,false);
  assert.equal(r.resolutions + r.audits + r.sheetCalls,0);
});
test('unauthenticated request cannot save', async () => {
  const r = await attempt(fixture, {}, 'unauthenticated');
  assert.equal(r.status,401); assert.equal(r.saves,0);
});

const wa = {...fixture, id:'wa-fixture', propertyCode:'WA-SYNTHETIC', sourceRef:'Commercial Lease Inventory!R2', approvalStatus:'Approved'} as PropertyItem;
test('approved pending WhatsApp listing remains in reverification, never public', () => {
  assert.equal(isVerifiedPublicAvailable(wa),false);
  assert.equal(isReverificationCandidate(wa),true);
  assert.equal(isVerifiedPublicAvailable({...wa, verificationStatus:VerificationStatus.VERIFIED}),true);
  assert.equal(isVerifiedPublicAvailable({...wa, verificationStatus:VerificationStatus.VERIFIED, approvalStatus:'Pending Review'}),false);
});
test('public API excludes approved pending WA and preserves redaction', async () => {
  const verified = {...fixture, id:'verified-fixture', verificationStatus:VerificationStatus.VERIFIED, approvalStatus:'Approved'} as PropertyItem;
  const deps = {
    config:{isProduction:false,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async()=>null},
    db:{listProperties:async()=>[wa,verified]},
    masterSheet:{confirmedInventoryCodes:async()=>new Set([wa.propertyCode,verified.propertyCode])},
  } as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const address=server.address();
    assert.ok(address && typeof address !== 'string');
    const response=await fetch('http://127.0.0.1:'+address.port+'/api/properties/public');
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.count,1);
    assert.equal(body.items[0].id,verified.id);
    assert.doesNotMatch(JSON.stringify(body),/WA-SYNTHETIC|PRIVATE_/);
  } finally { await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve())); }
});

const leaseHeaders = ['Unit ID','Project / Building Name','Location','Asset Type','Total Carpet Area (Sq Ft)','Total Built-Up Area (Sq Ft)','Asking Rent / Month (₹)','Rent / Sq Ft Carpet (₹)','Rent / Sq Ft Built-Up (₹)','Maintenance / Month (₹)','Inventory Status','Verification Status'];
const leaseValues = ['CL-SYNTHETIC','Synthetic Tower','Kharadi','Office','500','800','40000','80','50','6000','Available','Verified'];
const leaseMeta = {tab:InventoryTab.OFFICE_LEASE,portfolio:'Commercial' as const,transactionType:'Lease',propertyType:'Office'};
function leaseRow(patch:Record<number,string> = {}) {
  const row=leaseValues.map((v,i)=>patch[i]??v);
  return parseInventoryTabRows('Commercial Lease Inventory',[leaseHeaders,row],leaseMeta);
}
test('canonical lease asking amount cannot fall back to PSF or maintenance',()=>{
  const r=leaseRow({6:''});
  assert.equal(r.items.length,0);
  assert.ok(r.incompleteRecords[0].missingFields.includes('Monthly Rent'));
});
test('negative and ambiguous asking amounts are not fabricated',()=>{
  for(const amount of ['-40000','40,000-50,000','40 lakh']) {
    const r=leaseRow({6:amount});
    assert.equal(r.items.length,0,amount);
    assert.ok(r.incompleteRecords[0].missingFields.includes('Monthly Rent'));
  }
});
test('commercial availability does not promote ambiguous text or falsely close negated status',()=>{
  for(const label of ['Availability to Confirm','Not yet leased','Available / Sold','Not sold']) {
    const r=leaseRow({10:label});
    assert.equal(r.closedRecords.length,0,label);
    assert.equal(r.items[0].availabilityStatus,AvailabilityStatus.NOT_CONFIRMED,label);
    assert.equal(isVerifiedPublicAvailable(r.items[0]),false,label);
  }
});
test('canonical pending and closed status remain distinct',()=>{
  assert.equal(leaseRow({10:'Verification Pending'}).items[0].availabilityStatus,AvailabilityStatus.VERIFICATION_PENDING);
  assert.equal(leaseRow({10:'Sold'}).closedRecords[0].availabilityStatus,AvailabilityStatus.SOLD);
});
test('built-up PSF uses asking rent only, with no carpet or PSF fallback',()=>{
  const valid=leaseRow().items[0];
  assert.equal(valid.rent,40000);
  assert.equal(calculateRateForBasis(valid,AreaRateBasis.BUILT_UP),50);
  const missing=leaseRow({5:''}).items[0];
  assert.equal(missing.builtUpAreaSqFt,null);
  assert.equal(calculateRateForBasis(missing,AreaRateBasis.BUILT_UP),null);
});
const resaleHeaders=['Unit ID','Project / Building Name','Location','Asset Type','Total Carpet Area (Sq Ft)','Total Built-Up Area (Sq Ft)','Current Monthly Rent (₹)','Base / Agreement Value (₹)','Rate / Sq Ft Built-Up (₹)','Total All-In Landing Cost (₹)','Inventory Status','Verification Status','Pre-Leased Status'];
const resaleMeta={tab:InventoryTab.OFFICE_OUTRIGHT,portfolio:'Commercial' as const,transactionType:'Sale',propertyType:'Office'};
test('pre-leased resale requires sale quotation, not monthly rent, rate or all-in cost',()=>{
  const row=['CS-SYNTHETIC','Synthetic Tower','Kharadi','Office','500','800','40000','','10000','8500000','Available','Verified','Yes'];
  const r=parseInventoryTabRows('Commercial Resale Inventory',[resaleHeaders,row],resaleMeta);
  assert.equal(r.items.length,0);
  assert.ok(r.incompleteRecords[0].missingFields.includes('Asking Price'));
  row[7]='8000000';
  const valid=parseInventoryTabRows('Commercial Resale Inventory',[resaleHeaders,row],resaleMeta).items[0];
  assert.equal(valid.priceSale,8000000);
  assert.equal(valid.rent,40000);
  assert.equal(calculateRateForBasis(valid,AreaRateBasis.BUILT_UP),10000);
});

const sourceSheet='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const identity={code:'CL-TEST-A',sourceRef:'Commercial Lease Inventory!R2',projectId:'CP-TEST',projectName:'Synthetic Tower',location:'Test locality',unit:'101',tower:'A',tab:'Off Lease'};
const stored={...identity,id:'stored-a'};
const decision=(source:Parameters<typeof proposeInventoryReconciliation>[1],staging:Parameters<typeof proposeInventoryReconciliation>[2])=>proposeInventoryReconciliation(sourceSheet,source,staging).map(r=>r.decision);
test('reconciliation rejects unauthorized sheet',()=>assert.throws(()=>proposeInventoryReconciliation('wrong',[identity],[stored])));
test('reconciliation recognizes unique exact code and source ref',()=>assert.deepEqual(decision([identity],[stored]),['exact-match']));
test('reconciliation does not infer identity from same unit',()=>assert.deepEqual(decision([{...identity,code:'CL-TEST-B',sourceRef:'Commercial Lease Inventory!R3'}],[stored]),['unit-review']));
test('reused row and moved code are conflicts rather than updates',()=>{
  assert.deepEqual(decision([{...identity,code:'CL-TEST-B'}],[stored]),['identity-conflict']);
  assert.deepEqual(decision([{...identity,sourceRef:'Commercial Lease Inventory!R3'}],[stored]),['identity-conflict']);
});
test('duplicate source codes and repeated refs are quarantined symmetrically',()=>{
  assert.deepEqual(decision([identity,{...identity,code:'cl-test-a',sourceRef:'Commercial Lease Inventory!R3'}],[stored]),['source-duplicate','source-duplicate']);
  assert.deepEqual(decision([identity,{...identity,code:'CL-TEST-B'}],[stored]),['source-duplicate','source-duplicate']);
});
test('conflicting project, tower and duplicate staging candidates block match',()=>{
  assert.deepEqual(decision([identity],[{...stored,projectId:'CP-OTHER'}]),['identity-conflict']);
  assert.deepEqual(decision([identity],[{...stored,tower:'B'}]),['identity-conflict']);
  assert.deepEqual(decision([identity],[stored,{...stored,id:'stored-b'}]),['identity-conflict']);
});
test('source unit collision blocks exact match and leaves sibling for review',()=>assert.deepEqual(decision([identity,{...identity,code:'CL-TEST-B',sourceRef:'Commercial Lease Inventory!R3'}],[stored]),['identity-conflict','unit-review']));
test('new source without sufficient identity remains review only',()=>{
  assert.deepEqual(decision([{...identity,code:'CL-NEW',sourceRef:'Commercial Lease Inventory!R4',unit:''}],[stored]),['unmatched-review']);
  assert.deepEqual(decision([{...identity,sourceRef:'Residential Rentals!R2'}],[]),['invalid-source']);
});
const saleFixture={...fixture,tab:InventoryTab.OFFICE_OUTRIGHT,transactionType:'Sale',approvalStatus:'Approved',verificationStatus:VerificationStatus.VERIFIED,priceSale:1.25,priceOrRent:1.25} as PropertyItem;
test('unmarked commercial sale amount is never expanded into guessed crore',()=>{
  assert.equal(primaryAmountForProperty(saleFixture),0);
  assert.equal(calculateRateForBasis(saleFixture,AreaRateBasis.BUILT_UP),null);
  assert.equal(isVerifiedPublicAvailable(saleFixture),false);
});
test('explicit INR and ordinary commercial sale amounts are not multiplied',()=>{
  assert.equal(primaryAmountForProperty({...saleFixture,askingPriceUnit:'INR'}),1.25);
  assert.equal(primaryAmountForProperty({...saleFixture,priceSale:8000000,priceOrRent:8000000}),8000000);
  assert.equal(leaseRow().items[0].askingPriceUnit,'INR');
});
test('price unit safeguard does not alter historical residential calculation',()=>{
  assert.equal(primaryAmountForProperty({...saleFixture,portfolio:'Residential',tab:InventoryTab.RESIDENTIAL_RESALE}),12500000);
});

import { buildInventoryRetentionPlan, recordInventoryRetentionAudit, INVENTORY_EVIDENCE_MAX_AGE_MS, type InventoryEvidence, type InventoryAuditRepository, type InventoryAuditTransaction, type InventoryAuditRecord, type SourceEvidence, type StagingEvidence } from '../server/inventoryReconciliationContract.js';
const now=1700000000000;
const sourceRow:SourceEvidence={...identity,disposition:'eligible',rowDigest:'a'.repeat(64)};
const stagedRow:StagingEvidence={...stored,portfolio:'Commercial',version:'v1',payloadDigest:'b'.repeat(64)};
function evidence(source:SourceEvidence[]=[sourceRow],staging:StagingEvidence[]=[stagedRow]):InventoryEvidence {
  return {sheetId:sourceSheet,revisionBefore:'rev1',revisionAfter:'rev1',sourceCapturedAt:now-100,stagingCapturedAt:now-100,
    fullSourcePopulation:true,fullStagingPopulation:true,expectedLeaseCount:source.filter(s=>s.sourceRef.startsWith('Commercial Lease')).length,
    expectedResaleCount:source.filter(s=>s.sourceRef.startsWith('Commercial Resale')).length,
    expectedStagingCount:staging.length,source,staging};
}
test('retention requires authorized full-population counts and nonduplicated staging IDs',()=>{
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),expectedLeaseCount:2},now),/Population count/);
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),expectedStagingCount:0},now),/Population count/);
  assert.throws(()=>buildInventoryRetentionPlan(evidence([sourceRow],[stagedRow,stagedRow]),now),/repeated staging/);
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),sheetId:'wrong'},now),/authorized/);
});
test('stale, future and torn source snapshots fail closed',()=>{
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),sourceCapturedAt:now-INVENTORY_EVIDENCE_MAX_AGE_MS-1},now),/Stale/);
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),stagingCapturedAt:now+1},now),/future/);
  assert.throws(()=>buildInventoryRetentionPlan({...evidence(),revisionAfter:'rev2'},now),/revision changed/);
});
test('excluded source rows are retained instead of incorrectly marked missing',()=>{
  for(const disposition of ['incomplete','duplicate','closed','unverified','invalid'] as const) {
    const plan=buildInventoryRetentionPlan(evidence([{...sourceRow,disposition}]),now);
    assert.equal(plan.staging[0].decision,'retain-excluded');
  }
});
test('absent and noncommercial rows remain intact and review-only',()=>{
  const other={...stagedRow,id:'residential',portfolio:'Residential' as const,sourceRef:'Residential Inventory!R2'};
  const plan=buildInventoryRetentionPlan(evidence([],[stagedRow,other]),now);
  assert.deepEqual(plan.staging.map(s=>s.decision),['retain-absent','retain-out-of-scope']);
});
test('unit-only collision cannot replace existing identity or cause source-missing',()=>{
  const other={...sourceRow,code:'CL-TEST-B',sourceRef:'Commercial Lease Inventory!R3'};
  const plan=buildInventoryRetentionPlan(evidence([other]),now);
  assert.equal(plan.source[0].decision,'unit-review');
  assert.equal(plan.staging[0].decision,'retain-conflict');
});
test('canonical project-unit aliases and slug collisions detected across full population',()=>{
  const alias={...stagedRow,id:'alias',code:'CL-OTHER',sourceRef:'Commercial Lease Inventory!R9',projectName:'Different spelling'};
  const plan=buildInventoryRetentionPlan(evidence([sourceRow],[stagedRow,alias]),now);
  assert.equal(plan.source[0].decision,'identity-conflict');
  assert.deepEqual(plan.staging.map(s=>s.decision),['retain-conflict','retain-conflict']);
  const slugCollision={...stagedRow,id:'slug-conflict',code:'CL_TEST_A',sourceRef:'Commercial Lease Inventory!R10',unit:'999',projectId:'CP-OTHER'};
  assert.equal(buildInventoryRetentionPlan(evidence([sourceRow],[stagedRow,slugCollision]),now).source[0].decision,'identity-conflict');
});
test('cross-portfolio exact identity cannot be considered safe',()=>{
  const plan=buildInventoryRetentionPlan(evidence([sourceRow],[{...stagedRow,portfolio:'Residential'}]),now);
  assert.equal(plan.source[0].decision,'identity-conflict');
  assert.equal(plan.staging[0].decision,'retain-out-of-scope');
});
function fakeAuditRepository(options:{before?:InventoryEvidence;after?:InventoryEvidence;revisions?:string[];failAppend?:boolean}={}) {
  let journal:InventoryAuditRecord[]=[];
  const repo:InventoryAuditRepository={async transaction<T>(fn:(tx:InventoryAuditTransaction)=>Promise<T>) {
    const pending=[...journal];let reads=0,revisions=0;
    const result=await fn({
      async readLockedEvidence(){return structuredClone(++reads===1?(options.before??evidence()):(options.after??options.before??evidence()));},
      async readCurrentSourceRevision(){return options.revisions?.[revisions++]??'rev1';},
      async appendAuditOnce(record){
        if(options.failAppend)throw Error('Synthetic journal failure');
        if(pending.some(r=>r.evidenceDigest===record.evidenceDigest))return 'already-present';
        pending.push(structuredClone(record));return 'inserted';
      }
    });
    journal=pending;return result;
  }};
  return {repo,journal:()=>journal};
}
test('transaction records aggregate retention audit once with no property mutation',async()=>{
  const f=fakeAuditRepository();
  const first=await recordInventoryRetentionAudit(f.repo,evidence(),()=>now);
  const retry=await recordInventoryRetentionAudit(f.repo,evidence(),()=>now);
  assert.equal(first.journal,'inserted');assert.equal(retry.journal,'already-present');
  assert.equal(f.journal().length,1);assert.equal(first.record.retainedCount,1);
  assert.doesNotMatch(JSON.stringify(first.record),/stored-a|CL-TEST-A|Synthetic Tower/);
});
test('concurrent property payload or version drift blocks journal before commit',async()=>{
  for(const patch of [{version:'v2'},{payloadDigest:'c'.repeat(64)}]){
    const f=fakeAuditRepository({before:evidence([sourceRow],[{...stagedRow,...patch}])});
    await assert.rejects(()=>recordInventoryRetentionAudit(f.repo,evidence(),()=>now),/changed before/);
    assert.equal(f.journal().length,0);
  }
});
test('phantom row or missing record during transaction forces rollback',async()=>{
  for(const staging of [[],[stagedRow,{...stagedRow,id:'new-row',code:'NEW'}]]){
    const f=fakeAuditRepository({after:evidence([sourceRow],staging)});
    await assert.rejects(()=>recordInventoryRetentionAudit(f.repo,evidence(),()=>now),/rollback required/);
    assert.equal(f.journal().length,0);
  }
});
test('source row digest changes or external revision drift force rollback',async()=>{
  const a=fakeAuditRepository({after:evidence([{...sourceRow,rowDigest:'d'.repeat(64)}])});
  await assert.rejects(()=>recordInventoryRetentionAudit(a.repo,evidence(),()=>now),/rollback required/);
  const b=fakeAuditRepository({revisions:['rev1','rev2']});
  await assert.rejects(()=>recordInventoryRetentionAudit(b.repo,evidence(),()=>now),/rollback required/);
  assert.equal(a.journal().length+b.journal().length,0);
});
test('failed journal persistence does not commit retention audit',async()=>{
  const f=fakeAuditRepository({failAppend:true});
  await assert.rejects(()=>recordInventoryRetentionAudit(f.repo,evidence(),()=>now),/journal failure/);
  assert.equal(f.journal().length,0);
});

import { validateCommercialAskingPrice, evaluateCommercialBudget, type PriceDecision } from '../server/inventoryPricingPolicy.js';
test('trusted lease INR synchronizes monthly rent and excludes sale price',()=>{
  assert.deepEqual(validateCommercialAskingPrice('lease',{priceOrRent:45000},'INR'),{ok:true,amounts:{priceOrRent:45000,rent:45000,priceSale:null,askingPriceUnit:'INR'}});
});
test('trusted sale INR synchronizes price and excludes rent',()=>{
  assert.deepEqual(validateCommercialAskingPrice('sale',{priceOrRent:9000000,priceSale:9000000,rent:null},'INR'),{ok:true,amounts:{priceOrRent:9000000,priceSale:9000000,rent:null,askingPriceUnit:'INR'}});
});
test('pre-leased purchase consideration remains distinct from tenant rent',()=>{
  const r=validateCommercialAskingPrice('pre-leased',{priceOrRent:9000000,rent:50000},'INR');
  assert.equal(r.ok,true);
  assert.equal(evaluateCommercialBudget('pre-leased','pre-leased',r,null,100000),'outside-budget');
  assert.equal(evaluateCommercialBudget('pre-leased','pre-leased',r,8000000,9500000),'within-budget');
});
test('server rejects forged INR provenance and unresolved units',()=>{
  assert.deepEqual(validateCommercialAskingPrice('sale',{priceOrRent:90,askingPriceUnit:'INR'},'INR'),{ok:false,reason:'client-unit-marker'});
  assert.equal(validateCommercialAskingPrice('sale',{priceOrRent:90},'unresolved').ok,false);
  const known=validateCommercialAskingPrice('sale',{priceOrRent:90},'INR');
  assert.equal(known.ok&&known.amounts.priceSale,90);
});
test('transaction-specific conflicting fields fail closed',()=>{
  for(const [kind,raw] of [
    ['lease',{priceOrRent:40000,rent:45000}],
    ['lease',{priceOrRent:40000,priceSale:8000000}],
    ['sale',{priceOrRent:9000000,priceSale:8500000}],
    ['sale',{priceOrRent:9000000,rent:45000}],
    ['pre-leased',{priceOrRent:9000000,rent:-1}],
  ] as const)assert.equal(validateCommercialAskingPrice(kind,raw,'INR').ok,false);
});
test('nonfinite, negative, unsafe and string amounts fail closed',()=>{
  for(const priceOrRent of [0,-1,NaN,Infinity,'9000000',Number.MAX_SAFE_INTEGER+1,null])
    assert.equal(validateCommercialAskingPrice('sale',{priceOrRent},'INR').ok,false);
});
test('unknown prices and inconsistent persisted fields cannot qualify for a budget',()=>{
  const bad=validateCommercialAskingPrice('sale',{priceOrRent:90},'unresolved');
  assert.equal(evaluateCommercialBudget('sale','sale',bad,1,10000000),'unknown-price');
  const inconsistent:PriceDecision={ok:true,amounts:{priceOrRent:9000000,priceSale:8000000,rent:null,askingPriceUnit:'INR'}};
  assert.equal(evaluateCommercialBudget('sale','sale',inconsistent,null,10000000),'unknown-price');
});
test('budget bounds and transaction mismatch are explicit, including inclusive endpoints',()=>{
  const lease=validateCommercialAskingPrice('lease',{priceOrRent:45000},'INR');
  assert.equal(evaluateCommercialBudget('lease','lease',lease,45000,45000),'within-budget');
  assert.equal(evaluateCommercialBudget('lease','lease',lease,46000,null),'outside-budget');
  assert.equal(evaluateCommercialBudget('lease','lease',lease,50000,40000),'invalid-budget');
  assert.equal(evaluateCommercialBudget('lease','lease',lease,null,null),'invalid-budget');
  assert.equal(evaluateCommercialBudget('sale','lease',lease,null,10000000),'transaction-mismatch');
});

import { validateTrustedMapping, type CanonicalDirectorySnapshot, type TrustedInventoryReader } from '../server/inventoryTrustedEvidence.js';
import { preparePriceSubmission, preparePricePatch, confirmsPersistedPrice, type StoredPriceIdentity, type TrustedPriceContext } from '../server/inventoryPriceMutation.js';
const dir:CanonicalDirectorySnapshot={sheetId:sourceSheet,revisionBefore:'rev1',revisionAfter:'rev1',capturedAt:now-100,complete:true,expectedCount:1,projects:[{id:'CP-TEST',portfolio:'Commercial',status:'Active',version:'p1'}]};
const mapEvidence=evidence([sourceRow],[{...stagedRow,projectId:undefined}]);
const target={propertyId:stagedRow.id,expectedVersion:'v1',projectId:'CP-TEST'};
function directoryReader(snapshots:CanonicalDirectorySnapshot[]=[dir],revisions=['rev1','rev1']):TrustedInventoryReader{
  let d=0,r=0;
  return {async readSourceRevision(){return revisions[Math.min(r++,revisions.length-1)];},
    async readCanonicalDirectory(){return structuredClone(snapshots[Math.min(d++,snapshots.length-1)]);}};
}
test('trusted mapping validates exact identity and canonical active commercial directory',async()=>{
  const p=await validateTrustedMapping(directoryReader(),mapEvidence,target,()=>now);
  assert.equal(p.propertyId,stagedRow.id);assert.equal(p.projectId,'CP-TEST');assert.equal(p.directoryDigest.length,64);
});
test('trusted mapping rejects mismatched external revision before or after read',async()=>{
  for(const revisions of [['rev2'],['rev1','rev2']])
    await assert.rejects(()=>validateTrustedMapping(directoryReader([dir],revisions),mapEvidence,target,()=>now),/revision changed|changed during/);
});
test('trusted mapping rejects stale partial and unauthorized directory snapshots',async()=>{
  for(const patch of [{capturedAt:now-INVENTORY_EVIDENCE_MAX_AGE_MS-1},{expectedCount:2},{sheetId:'wrong'},{revisionAfter:'rev2'}])
    await assert.rejects(()=>validateTrustedMapping(directoryReader([{...dir,...patch}]),mapEvidence,target,()=>now),/directory evidence/);
});
test('trusted mapping rejects duplicated canonical IDs including case variants',async()=>{
  const duplicate={...dir,expectedCount:2,projects:[dir.projects[0],{...dir.projects[0],id:'cp-test'}]};
  await assert.rejects(()=>validateTrustedMapping(directoryReader([duplicate]),mapEvidence,target,()=>now),/Duplicate/);
});
test('trusted mapping rejects archived residential or missing canonical project',async()=>{
  for(const projects of [[{...dir.projects[0],status:'Archived' as const}],[{...dir.projects[0],portfolio:'Residential' as const}],[]])
    await assert.rejects(()=>validateTrustedMapping(directoryReader([{...dir,projects,expectedCount:projects.length}]),mapEvidence,target,()=>now),/active commercial/);
});
test('trusted mapping rejects directory drift with unchanged revision',async()=>{
  const changed={...dir,projects:[{...dir.projects[0],version:'p2'}]};
  await assert.rejects(()=>validateTrustedMapping(directoryReader([dir,changed]),mapEvidence,target,()=>now),/changed during/);
});
test('trusted mapping rejects stale version, conflicting target and nonexact identity',async()=>{
  await assert.rejects(()=>validateTrustedMapping(directoryReader(),mapEvidence,{...target,expectedVersion:'v2'},()=>now),/identity or version/);
  await assert.rejects(()=>validateTrustedMapping(directoryReader(),evidence([{...sourceRow,projectId:'CP-WRONG'}],[{...stagedRow,projectId:undefined}]),target,()=>now),/differs from source/);
  const conflict=evidence([{...sourceRow,code:'OTHER',sourceRef:'Commercial Lease Inventory!R3'}],[{...stagedRow,projectId:undefined}]);
  await assert.rejects(()=>validateTrustedMapping(directoryReader(),conflict,target,()=>now),/identity or version/);
});
const priceCtx:TrustedPriceContext={active:true,canEdit:true,canReverify:true,kind:'sale',explicitINR:true};
const storedPrice:StoredPriceIdentity={id:'price-fixture',propertyCode:'PRICE-FIXTURE',version:'v1',kind:'sale',priceOrRent:8000000,priceSale:8000000,rent:null,askingPriceUnit:'INR'};
test('submission fixture requires trusted INR and disallows forged marker and identity',()=>{
  assert.equal(preparePriceSubmission(priceCtx,{priceOrRent:9000000}).ok,true);
  for(const patch of [{askingPriceUnit:'INR'},{id:'forged'},{propertyCode:'forged'},{kind:'lease'},{approvalStatus:'Approved'}])
    assert.equal(preparePriceSubmission(priceCtx,{priceOrRent:9000000,...patch}).ok,false);
  assert.equal(preparePriceSubmission({...priceCtx,explicitINR:false},{priceOrRent:90}).ok,false);
});
test('reverification fixture synchronizes old sale price to new primary amount',()=>{
  const result=preparePricePatch(priceCtx,storedPrice,'v1',{priceOrRent:9000000},'reverify');
  assert.ok(result.ok);assert.equal(result.price.amounts.priceSale,9000000);
  assert.equal(confirmsPersistedPrice(result,{...storedPrice,...result.price.amounts,version:'v2'},'sale'),true);
  assert.equal(confirmsPersistedPrice(result,{...storedPrice,priceOrRent:9000000,version:'v2'},'sale'),false);
  assert.equal(confirmsPersistedPrice(result,{...storedPrice,...result.price.amounts,version:'v1'},'sale'),false);
});
test('patch blocks unauthorized actor, stale version, identity and unit marker',()=>{
  for(const ctx of [{...priceCtx,active:false},{...priceCtx,canEdit:false},{...priceCtx,canReverify:false}])
    assert.equal(preparePricePatch(ctx,storedPrice,'v1',{priceOrRent:9000000},'reverify').ok,false);
  assert.equal(preparePricePatch(priceCtx,storedPrice,'v0',{priceOrRent:9000000},'edit').ok,false);
  for(const raw of [{id:'other'},{propertyCode:'other'},{askingPriceUnit:'INR'},{priceSale:9000000}])
    assert.equal(preparePricePatch(priceCtx,storedPrice,'v1',raw,'edit').ok,false);
});
test('patch requires explicit primary correction for unresolved legacy or contradictory amounts',()=>{
  assert.equal(preparePricePatch(priceCtx,{...storedPrice,askingPriceUnit:undefined},'v1',{},'reverify').ok,false);
  assert.equal(preparePricePatch(priceCtx,{...storedPrice,priceSale:7000000},'v1',{},'reverify').ok,false);
  assert.equal(preparePricePatch(priceCtx,storedPrice,'v1',{priceOrRent:9000000,priceSale:8000000},'edit').ok,false);
  assert.equal(preparePricePatch({...priceCtx,explicitINR:false},storedPrice,'v1',{priceOrRent:90},'edit').ok,false);
});
test('lease patch updates both monthly amounts and preleased patch preserves tenant rent',()=>{
  const lease=preparePricePatch({...priceCtx,kind:'lease'},{...storedPrice,kind:'lease',priceOrRent:40000,priceSale:null,rent:40000},'v1',{priceOrRent:45000},'edit');
  assert.ok(lease.ok);assert.equal(lease.price.amounts.rent,45000);
  const investment=preparePricePatch({...priceCtx,kind:'pre-leased'},{...storedPrice,kind:'pre-leased',rent:50000},'v1',{priceOrRent:9000000},'reverify');
  assert.ok(investment.ok);assert.equal(investment.price.amounts.rent,50000);
  assert.equal(evaluateCommercialBudget('pre-leased','pre-leased',investment.price,null,100000),'outside-budget');
});
test('persisted price fixture rejects wrong record and stale primary mirror for CRM qualification',()=>{
  const p=preparePricePatch(priceCtx,storedPrice,'v1',{priceOrRent:9000000},'edit');assert.ok(p.ok);
  assert.equal(confirmsPersistedPrice(p,{...storedPrice,...p.price.amounts,id:'other',version:'v2'},'sale'),false);
  assert.equal(confirmsPersistedPrice(p,{...storedPrice,...p.price.amounts,propertyCode:'other',version:'v2'},'sale'),false);
  const invalid:PriceDecision={ok:true,amounts:{...p.price.amounts,priceSale:8000000}};
  assert.equal(evaluateCommercialBudget('sale','sale',invalid,null,10000000),'unknown-price');
});

test('actual runtime reverification uses CAS and refuses stale record before audit',async()=>{
  const r=await attempt(fixture,{},'stale');
  assert.equal(r.status,409);assert.equal(r.resolutions+r.audits+r.sheetCalls,0);
});
test('actual runtime INR price revision synchronizes sale and preleased tenant rent',async()=>{
  const r=await attempt({...fixture,tab:InventoryTab.PRE_LEASED,transactionType:'Pre-Leased Sale',priceOrRent:8000000,priceSale:8000000,rent:50000,askingPriceUnit:'INR'}, {priceOrRent:9000000});
  assert.equal(r.status,200);assert.equal(r.body.item.priceOrRent,9000000);assert.equal(r.body.item.priceSale,9000000);assert.equal(r.body.item.rent,50000);
});
test('public runtime refuses contradictory primary asking amount and sale mirror',()=>{
  assert.equal(isVerifiedPublicAvailable({...fixture,tab:InventoryTab.OFFICE_OUTRIGHT,transactionType:'Sale',priceOrRent:9000000,priceSale:8000000,askingPriceUnit:'INR',approvalStatus:'Approved',verificationStatus:VerificationStatus.VERIFIED}),false);
});
test('actual runtime sync write interlock prevents all importer calls',async()=>{
  let calls=0;
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>({id:'admin-fixture',tokenVerified:true,role:UserRole.SUPER_ADMIN,status:'Active'})},
    db:{listProperties:async()=>{calls++;throw Error('unexpected read');},bulkUpsertProperties:async()=>{calls++;throw Error('unexpected write');}},
    masterSheet:{isAuthorizedSheet:()=>true,syncAll:async()=>{calls++;throw Error('unexpected sync');}}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');
    const r=await fetch('http://127.0.0.1:'+a.port+'/api/admin/sync/master-sheet',{method:'POST',headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'},body:'{}'});
    assert.equal(r.status,503);assert.equal((await r.json()).code,'INVENTORY_SYNC_WRITE_DISABLED');assert.equal(calls,0);
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});

test('shared commercial pricing rejects conflicting mirrors across CRM and OG consumers',()=>{
  const sale={...fixture,tab:InventoryTab.OFFICE_OUTRIGHT,transactionType:'Sale',priceOrRent:9000000,priceSale:8000000,askingPriceUnit:'INR'} as PropertyItem;
  assert.equal(primaryAmountForProperty(sale),0);
  assert.equal(primaryAmountForProperty({...fixture,priceOrRent:45000,rent:40000}),0);
  assert.equal(primaryAmountForProperty({...fixture,priceOrRent:45000,rent:-1}),0);
  assert.equal(primaryAmountForProperty({...fixture,priceOrRent:0,rent:45000}),0);
  assert.equal(primaryAmountForProperty({...sale,priceSale:9000000}),9000000);
});
test('shared commercial price helper preserves valid preleased asking amount and legacy absent mirror',()=>{
  const p={...fixture,tab:InventoryTab.PRE_LEASED,transactionType:'Pre-Leased Sale',priceOrRent:9000000,priceSale:9000000,rent:50000,askingPriceUnit:'INR'} as PropertyItem;
  assert.equal(primaryAmountForProperty(p),9000000);
  assert.equal(primaryAmountForProperty({...p,priceSale:null}),9000000);
  assert.equal(primaryAmountForProperty({...fixture,rent:null}),40000);
});

test('runtime recovery interlock refuses unsafe incomplete imports without accessing repository',async()=>{
  let calls=0;
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>({id:'admin-fixture',tokenVerified:true,role:UserRole.SUPER_ADMIN,status:'Active'})},
    db:{getIncompleteInventoryState:async()=>{calls++;throw Error('unexpected read');},upsertProperty:async()=>{calls++;throw Error('unexpected write');}},masterSheet:{}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');
    const r=await fetch('http://127.0.0.1:'+a.port+'/api/admin/incomplete-inventory/fixture/complete',{method:'POST',headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'},body:'{}'});
    assert.equal(r.status,503);assert.equal((await r.json()).code,'INCOMPLETE_IMPORT_WRITE_DISABLED');assert.equal(calls,0);
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});

async function inventoryMutationHttp(method:string,route:string,body:unknown,role:UserRole,status:'Active'|'Pending Approval'|'Suspended'='Active',existing:PropertyItem=fixture,publish=false,inventory:PropertyItem[]=[]){
  let writes=0;let candidate:PropertyItem|undefined;let companion:PropertyItem|undefined;
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>({id:'actor-fixture',tokenVerified:true,email:'actor@example.invalid',name:'Fixture Actor',role,status})},
    db:{listProperties:async()=>inventory,getPropertyByIdOrCode:async()=>existing,createPropertyWithAudit:async(p:PropertyItem,_audit:unknown,second?:PropertyItem)=>{writes++;candidate=p;companion=second;return p;},commitPropertyChange:async(_old:PropertyItem,p:PropertyItem)=>{writes++;candidate=p;return p;}},masterSheet:{confirmedInventoryCodes:async()=>new Set()}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');
    const r=await fetch('http://127.0.0.1:'+a.port+route,{method,headers:{Authorization:'Bearer synthetic','Content-Type':'application/json',...(publish?{'X-TLC-Publish':'1'}:{})},body:JSON.stringify(body)});
    return {status:r.status,body:await r.json(),writes,candidate,companion};
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
}
test('runtime create is insert-only with server identity and no forged source or unit markers',async()=>{
  const r=await inventoryMutationHttp('POST','/api/properties',{...fixture,askingPriceUnit:'INR',sourceRef:'forged',sourceMissingFromMasterSheet:true,projectId:'forged',rent:40000,priceSale:null},UserRole.OWNER);
  assert.equal(r.status,201);assert.equal(r.writes,1);assert.notEqual(r.candidate?.id,fixture.id);
  assert.equal(r.candidate?.sourceRef,undefined);assert.equal(r.candidate?.projectId,undefined);
  assert.equal(r.candidate?.sourceMissingFromMasterSheet,undefined);assert.equal(r.candidate?.askingPriceUnit,'INR');
  assert.equal(r.candidate?.approvalStatus,'Pending Review');
});
test('runtime create rejects pending staff and nonadmin publish before persistence',async()=>{
  const a=await inventoryMutationHttp('POST','/api/properties',{...fixture,rent:40000,priceSale:null},UserRole.ADMIN,'Pending Approval');
  assert.equal(a.status,403);assert.equal(a.writes,0);
  const b=await inventoryMutationHttp('POST','/api/properties',{...fixture,rent:40000,priceSale:null},UserRole.OWNER,'Active',fixture,true);
  assert.equal(b.status,422);assert.equal(b.writes,0);
  const c=await inventoryMutationHttp('POST','/api/properties',{...fixture,tab:InventoryTab.OFFICE_OUTRIGHT,transactionType:'Lease',rent:40000,priceSale:null},UserRole.ADMIN);
  assert.equal(c.status,422);assert.equal(c.writes,0);
});
test('runtime edit protects canonical identity and rejects conflicting primary INR mirrors',async()=>{
  const route='/api/properties/'+fixture.id;
  const a=await inventoryMutationHttp('PATCH',route,{propertyCode:'REPLACEMENT'},UserRole.ADMIN);
  assert.equal(a.status,409);assert.equal(a.writes,0);
  const b=await inventoryMutationHttp('PATCH',route,{priceOrRent:45000,rent:40000},UserRole.ADMIN);
  assert.equal(b.status,422);assert.equal(b.writes,0);
  const c=await inventoryMutationHttp('PATCH',route,{priceOrRent:45000},UserRole.ADMIN);
  assert.equal(c.status,200);assert.equal(c.candidate?.rent,45000);assert.equal(c.candidate?.propertyCode,fixture.propertyCode);
});
test('runtime external availability update cannot reactivate closed approved listing',async()=>{
  const existing={...fixture,submittedById:'actor-fixture',availabilityStatus:AvailabilityStatus.LEASED,approvalStatus:'Approved' as const,verificationStatus:VerificationStatus.VERIFIED};
  const r=await inventoryMutationHttp('PATCH','/api/properties/'+fixture.id,{availabilityStatus:AvailabilityStatus.AVAILABLE},UserRole.OWNER,'Active',existing);
  assert.equal(r.status,200);assert.equal(r.candidate?.verificationStatus,VerificationStatus.PENDING);assert.equal(r.candidate?.approvalStatus,'Pending Review');
});
test('runtime source-missing publish cannot erase provenance through reconfirmation',async()=>{
  const existing={...fixture,sourceMissingFromMasterSheet:true};
  const r=await inventoryMutationHttp('POST','/api/admin/properties/'+fixture.id+'/reconfirm',{action:'publish'},UserRole.ADMIN,'Active',existing);
  assert.equal(r.status,409);assert.equal(r.body.code,'SOURCE_EVIDENCE_REQUIRED');assert.equal(r.writes,0);
});

test('public inventory projection never exposes unknown persisted fields, unreviewed legacy images or cross-property media',()=>{
  const p={...fixture,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved' as const,projectId:'prj-cp-0197',images:['https://fixture.invalid/PRIVATE_LEGACY'],
    privateExtension:'PRIVATE_EXTENSION',mediaItems:[
      {id:'approved',url:'https://fixture.invalid/reviewed.png',category:'Cover',scope:'UNIT',propertyId:fixture.id,propertyCode:fixture.propertyCode,approvedForPublic:true,approvalStatus:'Approved',watermarked:true,addedAt:'2026-01-01',privateExtension:'PRIVATE_MEDIA'},
      {id:'wrong',url:'https://fixture.invalid/PRIVATE_WRONG',category:'Cover',scope:'UNIT',propertyId:'another-property',approvedForPublic:true,approvalStatus:'Approved',watermarked:true,addedAt:'2026-01-01'},
      {id:'pending',url:'https://fixture.invalid/PRIVATE_PENDING',category:'Cover',scope:'UNIT',approvedForPublic:true,approvalStatus:'Pending Review',watermarked:true,addedAt:'2026-01-01'}
    ]} as unknown as PropertyItem;
  const result=projectPublicProperty(p);
  assert.deepEqual(result.images,['https://fixture.invalid/reviewed.png']);assert.equal(result.mediaItems?.length,1);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
  assert.deepEqual(projectPublicProperty({...p,mediaItems:undefined}).images,[]);
});
test('actual public property photo endpoint rejects unrelated approved media and pending listings',async()=>{
  const valid={id:'media-valid',url:'data:image/png;base64,YQ==',category:'Cover',scope:'UNIT',propertyId:fixture.id,propertyCode:fixture.propertyCode,approvedForPublic:true,approvalStatus:'Approved',watermarked:true,addedAt:'2026-01-01'};
  let p={...fixture,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',mediaItems:[valid,{...valid,id:'media-other',propertyId:'unrelated'}]} as unknown as PropertyItem;
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>null},db:{getPropertyByIdOrCode:async()=>p,listProperties:async()=>[p]},masterSheet:{confirmedInventoryCodes:async()=>new Set([fixture.propertyCode])}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');const url='http://127.0.0.1:'+a.port+'/api/public/photos/'+fixture.id+'/';
    const approved=await fetch(url+'media-valid');assert.equal(approved.status,200);assert.equal(approved.headers.get('cache-control'),'private, no-store');await approved.arrayBuffer();
    const other=await fetch(url+'media-other');assert.equal(other.status,404);await other.text();
    p={...p,verificationStatus:VerificationStatus.PENDING};
    const pending=await fetch(url+'media-valid');assert.equal(pending.status,404);await pending.text();
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
test('actual public property detail blocks pending inventory even for active staff and filters unrelated central photos',async()=>{
  let p={...fixture,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved' as const,projectId:'prj-cp-0197'};
  const media={id:'good',scope:'UNIT',propertyId:fixture.id,propertyCode:fixture.propertyCode,url:'https://fixture.invalid/reviewed.png',category:'Cover',approvedForPublic:true,approvalStatus:'Approved'};
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async(token:string)=>token==='synthetic'?({id:'staff',role:UserRole.SUPER_ADMIN,status:'Active',tokenVerified:true}):token==='suspended'?({id:'staff',role:UserRole.SUPER_ADMIN,status:'Suspended',tokenVerified:true}):token==='unverified'?({id:'staff',role:UserRole.SUPER_ADMIN,status:'Active',tokenVerified:false}):null},
    db:{getPropertyByIdOrCode:async()=>p,listProperties:async()=>[p],listProjects:async()=>[],listCentralMedia:async()=>[media,{...media,id:'other',propertyId:'another',url:'https://fixture.invalid/PRIVATE_OTHER'}]},masterSheet:{confirmedInventoryCodes:async()=>new Set([fixture.propertyCode])}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');const url='http://127.0.0.1:'+a.port+'/api/public/properties/'+fixture.id;
    const guest=await fetch(url);assert.equal(guest.status,401);assert.equal((await guest.json()).property,undefined);
    for (const token of ['suspended','unverified']) {
      const denied=await fetch(url,{headers:{Authorization:'Bearer '+token}});assert.equal(denied.status,403);assert.equal((await denied.json()).property,undefined);
    }
    const ok=await fetch(url,{headers:{Authorization:'Bearer synthetic'}});assert.equal(ok.status,200);const body=await ok.json();assert.equal(body.centralMediaLibrary.length,1);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_/);
    p={...p,verificationStatus:VerificationStatus.PENDING};
    const denied=await fetch(url,{headers:{Authorization:'Bearer synthetic'}});assert.equal(denied.status,404);await denied.json();
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});

import { confirmPropertyPublication } from '../server/superAdminPublicationPolicy.js';
test('publication confirmation rejects changed canonical identity and commercial values even if eligibility remains unchanged',()=>{
  const intended:PropertyItem={...fixture,projectId:'canonical-project',submittedById:'actor-fixture',sourceRef:'Commercial Lease Inventory!R12',verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',askingPriceUnit:'INR',rent:40000,priceSale:null,carpetAreaSqFt:550};
  assert.deepEqual(confirmPropertyPublication(intended,{...intended}),{ok:true,publicEligible:true});
  for(const patch of [
    {projectId:'another-project'},{submittedById:'another-actor'},{sourceRef:'Commercial Lease Inventory!R99'},
    {transactionType:'Sale'},{askingPriceUnit:undefined},{priceOrRent:45000,rent:45000},
    {rent:42000},{priceSale:10000000},{carpetAreaSqFt:600},{builtUpAreaSqFt:900},{saleableAreaSqFt:950},
  ]) {
    assert.equal(confirmPropertyPublication(intended,{...intended,...patch} as PropertyItem).ok,false,JSON.stringify(patch));
  }
  const hidden:PropertyItem={...intended,approvalStatus:'Pending Review'};
  assert.deepEqual(confirmPropertyPublication(hidden,{...hidden}),{ok:true,publicEligible:false});
  assert.equal(confirmPropertyPublication(hidden,{...hidden,projectId:'other'}).ok,false);
});
test('actual inventory create and edit deny read-only, suspended and pending staff without persistence',async()=>{
  for(const [role,status] of [
    [UserRole.READ_ONLY,'Active'],[UserRole.ADMIN,'Suspended'],
    [UserRole.SUPER_ADMIN,'Pending Approval'],[UserRole.SALES_EXECUTIVE,'Pending Approval'],
  ] as const) {
    for(const method of ['POST','PATCH']) {
      const route=method==='POST'?'/api/properties':'/api/properties/'+fixture.id;
      const result=await inventoryMutationHttp(method,route,{...fixture,rent:40000,priceSale:null},role,status);
      assert.equal(result.status,403,method+' '+role+' '+status);
      assert.equal(result.writes,0);
    }
  }
});

test('public inventory never falls back to stale approvals on a sheet outage',async()=>{
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>null},
    db:{listProperties:async()=>[{...fixture,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved'}]},
    masterSheet:{confirmedInventoryCodes:async()=>{throw Error('PRIVATE_PROVIDER_DETAIL');}}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try {
    await once(server,'listening'); const addr=server.address(); assert.ok(addr&&typeof addr!=='string');
    const response=await fetch('http://127.0.0.1:'+addr.port+'/api/properties/public');
    assert.equal(response.status,503);
    assert.match(response.headers.get('cache-control')||'',/no-store/);
    const payload=await response.json();
    assert.equal(payload.code,'INVENTORY_VERIFICATION_UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_|CP-SYNTHETIC/);
  } finally {server.close();server.closeAllConnections();}
});

import { generateKeyPairSync } from 'node:crypto';
import { createMasterSheetService } from '../server/masterSheet.js';
import { AUTHORIZED_MASTER_SHEET_ID, type ServerRuntimeConfig } from '../server/config.js';
test('release sheet adapter reads only six verification columns and requests read-only access',async()=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const config={masterSheetId:AUTHORIZED_MASTER_SHEET_ID,googleServiceAccountEmail:'fixture@example.invalid',
    googlePrivateKey:privateKey.export({type:'pkcs8',format:'pem'}).toString()} as ServerRuntimeConfig;
  const original=globalThis.fetch;
  let calls=0;
  try {
    globalThis.fetch=async(input,init)=>{
      calls++;
      const url=new URL(String(input));
      if(url.hostname==='oauth2.googleapis.com'){
        const token=new URLSearchParams(String(init?.body)).get('assertion')!;
        const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
        assert.equal(claims.scope,'https://www.googleapis.com/auth/spreadsheets.readonly');
        return Response.json({access_token:'fixture-token'});
      }
      assert.equal(url.hostname,'sheets.googleapis.com');
      assert.equal(url.pathname,'/v4/spreadsheets/'+AUTHORIZED_MASTER_SHEET_ID+'/values:batchGet');
      assert.equal(init?.method??'GET','GET');
      assert.deepEqual(url.searchParams.getAll('ranges'),[
        "'Commercial Lease Inventory'!A:A","'Commercial Lease Inventory'!AI:AI","'Commercial Lease Inventory'!AF:AF",
        "'Commercial Resale Inventory'!A:A","'Commercial Resale Inventory'!AH:AH","'Commercial Resale Inventory'!AI:AI"
      ]);
      const tab=(code:string,verification:string)=>[
        {values:[['Unit ID'],[code]]},{values:[['Verification Status'],[verification]]},{values:[['Inventory Status'],['Available']]}];
      return Response.json({spreadsheetId:AUTHORIZED_MASTER_SHEET_ID,valueRanges:[
        ...tab('A','Confirmed / Verified'),...tab('B','Availability to Confirm')]});
    };
    const sheet=createMasterSheetService(config);
    assert.deepEqual([...await sheet.confirmedInventoryCodes!()],['A']);
    await sheet.confirmedInventoryCodes!();
    assert.equal(calls,2);
  }finally{globalThis.fetch=original;}
});

test('disputed code blocks approval, direct publication and republishing before writes',async()=>{
  const approval=await attempt(fixture,{availabilityStatus:AvailabilityStatus.AVAILABLE},'disputed');
  assert.equal(approval.status,409);
  assert.equal(approval.body.code,'SHEET_CONFIRMATION_REQUIRED');
  assert.deepEqual([approval.saves,approval.resolutions,approval.audits,approval.sheetCalls],[0,0,0,0]);
  const live={...fixture,approvalStatus:'Approved',verificationStatus:VerificationStatus.VERIFIED,rent:40000,priceSale:null};
  for(const [method,route] of [['POST','/api/properties'],['PATCH','/api/properties/'+fixture.id]]){
    const r=await inventoryMutationHttp(method,route,live,UserRole.ADMIN,'Active',fixture,true);
    assert.equal(r.body.code,'SHEET_CONFIRMATION_REQUIRED');
    assert.equal(r.status,409);assert.equal(r.writes,0);
  }
});
test('owner and broker paired posting keeps both listings private and submits only one write',async()=>{
  for(const role of [UserRole.OWNER,UserRole.BROKER]) {
    const input={...fixture,rent:40000,priceSale:null,secondListing:{amount:8500000,negotiable:'Yes'}};
    const r=await inventoryMutationHttp('POST','/api/properties',input,role);
    assert.equal(r.status,201,JSON.stringify(r.body));assert.equal(r.writes,1);
    assert.ok(r.candidate&&r.companion);
    assert.notEqual(r.candidate.id,r.companion.id);
    assert.equal(r.candidate.rent,40000);assert.equal(r.companion.priceSale,8500000);
    for(const saved of [r.candidate,r.companion]){
      assert.equal(saved.submittedById,'actor-fixture');
      assert.equal(saved.approvalStatus,'Pending Review');
      assert.equal(saved.verificationStatus,VerificationStatus.PENDING);
      assert.equal(isVerifiedPublicAvailable(saved),false);
    }
    assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_/);
    const bad=await inventoryMutationHttp('POST','/api/properties',{...input,secondListing:{amount:0}},role);
    assert.equal(bad.status,422);assert.equal(bad.writes,0);
  }
});

import {isPublicDiscoveryRow} from '../src/utils/publicPropertySearch.js';
import {formatPropertyForWhatsApp,formatShortlistForWhatsApp} from '../src/utils/whatsapp.js';
import {matchesBudget,publicPrice} from '../src/utils/publicPrice.js';
test('private prices stay searchable without budget and remain private in direct and shortlist shares',()=>{
  const raw:PropertyItem={...fixture,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',
    priceMode:'on-request',rent:40000,deposit:120000,depositText:'PRIVATE_DEPOSIT',maintenanceText:'PRIVATE_COST',agreementValue:8000000,roiPercent:11};
  const row=projectPublicProperty(raw);
  assert.equal(isPublicDiscoveryRow(row),true);
  assert.equal(isPublicDiscoveryRow({...row,priceOrRent:40000}),false);
  assert.equal(primaryAmountForProperty(row),0);
  assert.equal(matchesBudget(publicPrice(raw.priceOrRent,800,raw.priceMode),null,80000),false);
  assert.equal(projectPublicProperty({...raw,priceMode:'invalid' as any}).priceOrRent,null);
  for(const output of [JSON.stringify(row),formatPropertyForWhatsApp(raw),formatShortlistForWhatsApp([raw])]){
    assert.doesNotMatch(output,/PRIVATE_|40,?000|120000|8000000|₹|Indicative Rate/);
  }
});
test('public inventory and detail HTTP responses redact every price mirror',async()=>{
  const p:PropertyItem={...fixture,approvalStatus:'Approved',verificationStatus:VerificationStatus.VERIFIED,priceMode:'on-request',rent:40000,depositText:'PRIVATE_DEPOSIT'};
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>({id:'client',role:UserRole.CLIENT,status:'Active',tokenVerified:true})},db:{listProperties:async()=>[p],getPropertyByIdOrCode:async()=>p,listProjects:async()=>[],listCentralMedia:async()=>[]},masterSheet:{confirmedInventoryCodes:async()=>new Set([p.propertyCode])}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr==='object');
    for(const path of ['/api/properties/public','/api/public/properties/'+p.id]){
      const res=await fetch('http://127.0.0.1:'+addr.port+path,{headers:{Authorization:'Bearer synthetic'}});assert.equal(res.status,200);
      const body=await res.json();const row=body.property??body.items[0];
      assert.equal(row.priceMode,'on-request');assert.equal(row.priceOrRent,null);
      assert.doesNotMatch(JSON.stringify(body),/40000|PRIVATE_/);
    }
  }finally{server.close()}
});

test('price visibility is controlled by approval staff and defaults to private on creation',async()=>{
  const input={...fixture,rent:40000,priceSale:null,priceMode:'public'};
  const owner=await inventoryMutationHttp('POST','/api/properties',input,UserRole.OWNER);
  assert.equal(owner.status,201);assert.equal(owner.candidate?.priceMode,'on-request');
  const admin=await inventoryMutationHttp('POST','/api/properties',input,UserRole.ADMIN);
  assert.equal(admin.status,201);assert.equal(admin.candidate?.priceMode,'public');
  const existing={...fixture,submittedById:'actor-fixture',priceMode:'on-request' as const};
  const forged=await inventoryMutationHttp('PATCH','/api/properties/'+fixture.id,{priceMode:'public'},UserRole.OWNER,'Active',existing);
  assert.equal(forged.candidate?.priceMode,'on-request');
  const invalid=await inventoryMutationHttp('PATCH','/api/properties/'+fixture.id,{priceMode:'invalid'},UserRole.ADMIN);
  assert.equal(invalid.status,400);assert.equal(invalid.writes,0);
});


test('broker quota denies eleventh active listing and paired posting with one slot left',async()=>{
  const active=Array.from({length:10},(_,i)=>({...fixture,id:'quota-'+i,propertyCode:'QUOTA-'+i,submittedById:'actor-fixture'}));
  const input={...fixture,rent:40000,priceSale:null};
  const denied=await inventoryMutationHttp('POST','/api/properties',input,UserRole.BROKER,'Active',fixture,false,active);
  assert.equal(denied.status,403);assert.equal(denied.body.code,'BROKER_FREE_LISTING_LIMIT_REACHED');assert.equal(denied.writes,0);
  const paired=await inventoryMutationHttp('POST','/api/properties',{...input,secondListing:{amount:8500000,negotiable:'Yes'}},UserRole.BROKER,'Active',fixture,false,active.slice(0,9));
  assert.equal(paired.status,403);assert.equal(paired.writes,0);
  const allowed=await inventoryMutationHttp('POST','/api/properties',input,UserRole.BROKER,'Active',fixture,false,active.slice(0,9));
  assert.equal(allowed.status,201);assert.equal(allowed.writes,1);
});

test('unchanged review preserves publication and rejects unauthorized or stale confirmations',async()=>{
  const item:PropertyItem={...fixture,verificationStatus:VerificationStatus.VERIFIED,
    lastVerifiedDate:'2001-01-01',verifiedBy:'Previous reviewer',availabilityStatus:AvailabilityStatus.UNDER_NEGOTIATION};
  const route='/api/admin/reverification/'+item.id+'/confirm';
  const {propertyCode,availabilityStatus,lastVerifiedDate,priceOrRent}=item;
  const body={confirmed:true,propertyCode,availabilityStatus,lastVerifiedDate,priceOrRent};
  for(const role of [UserRole.BROKER,UserRole.READ_ONLY,UserRole.CLIENT]){
    const r=await inventoryMutationHttp('PATCH',route,body,role,'Active',item);
    assert.equal(r.status,403);assert.equal(r.writes,0);
  }
  const stale=await inventoryMutationHttp('PATCH',route,{...body,priceOrRent:50000},UserRole.ADMIN,'Active',item);
  assert.equal(stale.status,409);assert.equal(stale.writes,0);
  const ok=await inventoryMutationHttp('PATCH',route,body,UserRole.SALES_EXECUTIVE,'Active',item);
  assert.equal(ok.status,200);assert.equal(ok.writes,1);
  assert.equal(ok.candidate?.availabilityStatus,availabilityStatus);
  assert.equal(ok.candidate?.approvalStatus,item.approvalStatus);
  assert.equal(ok.candidate?.databasePublicationApprovedAt,item.databasePublicationApprovedAt);
  assert.notEqual(ok.candidate?.lastVerifiedDate,lastVerifiedDate);
});
