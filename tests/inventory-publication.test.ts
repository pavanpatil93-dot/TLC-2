import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseInventoryTabRows } from '../server/masterSheet.js';
import { calculateRateForBasis } from '../src/utils/calculations.js';
import { isVerifiedPublicAvailable, isReverificationCandidate } from '../server/projections.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { AvailabilityStatus, VerificationStatus, ArchiveStatus, UserRole, InventoryTab, AreaRateBasis, type PropertyItem } from '../src/types/tlc.js';

const fixture = { id: 'synthetic-inventory', propertyCode: 'CP-SYNTHETIC', portfolio: 'Commercial', tab: 'Commercial Lease', projectName: 'Synthetic Tower', location: 'Kharadi', builtUpAreaSqFt: 800, priceOrRent: 40000, verificationStatus: VerificationStatus.PENDING, approvalStatus: 'Pending Review', availabilityStatus: AvailabilityStatus.AVAILABLE, archiveStatus: ArchiveStatus.ACTIVE, ownerName: 'PRIVATE_OWNER', ownerPhone: 'PRIVATE_PHONE', unitNumber: 'PRIVATE_UNIT' } as PropertyItem;

async function attempt(existing: PropertyItem, body: object, mode: 'normal' | 'unpublished' | 'unauthenticated' = 'normal') {
  let saves = 0, resolutions = 0, audits = 0, sheetCalls = 0;
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => mode === 'unauthenticated' ? null : ({id:'admin-fixture', email:'admin@example.invalid', name:'Fixture Admin', role:UserRole.SUPER_ADMIN, status:'Active'}) },
    db: {
      getPropertyByIdOrCode: async () => existing,
      upsertProperty: async (p: PropertyItem) => { saves++; return mode === 'unpublished' ? {...p, approvalStatus:'Pending Review'} : p; },
      resolveReverificationRequestsForProperty: async () => { resolutions++; },
      recordAuditLog: async () => { audits++; },
    },
    masterSheet: { writeVerificationUpdate: async () => { sheetCalls++; return {ok:false, message:'Synthetic mock, no sheet write'}; } },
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
    masterSheet:{},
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
