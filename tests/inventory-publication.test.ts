import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { isVerifiedPublicAvailable, isReverificationCandidate } from '../server/projections.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { AvailabilityStatus, VerificationStatus, ArchiveStatus, UserRole, type PropertyItem } from '../src/types/tlc.js';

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
