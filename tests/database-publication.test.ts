import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { databasePublicEligible, databasePublicRows, stampDatabaseApproval, clearDatabaseApproval } from '../server/databasePublication.js';
import { confirmPropertyPublication } from '../server/superAdminPublicationPolicy.js';
import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const row = {id:'p1',propertyCode:'CP-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  transactionType:'Lease',projectId:'project-1',projectName:'Fixture Building',location:'Kharadi',
  archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,
  verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',builtUpAreaSqFt:800,
  priceOrRent:40000,rent:40000,priceSale:null,askingPriceUnit:'INR',priceMode:'public',
  verifiedBy:'Legacy verifier',lastVerifiedDate:'2026-12-01'} as PropertyItem;
const approved = () => {const r={...row}; assert.equal(stampDatabaseApproval(r,'Authorized staff',new Date('2026-12-19T12:00:00Z')),true);return r;};
test('legacy verified records need a new database approval; explicit approval stamps server values',()=>{
  assert.equal(databasePublicEligible(row),false);
  const r=approved();assert.equal(databasePublicEligible(r),true);
  assert.equal(r.verifiedBy,'Authorized staff');assert.equal(r.lastVerifiedDate,'2026-12-19');
  assert.equal(confirmPropertyPublication(r,{...r,databasePublicationApprovedAt:undefined}).ok,false);
  clearDatabaseApproval(r);assert.equal(databasePublicEligible(r),false);
});
test('archived, incomplete, unverified, withdrawn and source-missing listings cannot be approved',()=>{
  for(const patch of [{archiveStatus:ArchiveStatus.ARCHIVED},{verificationStatus:VerificationStatus.PENDING},
    {approvalStatus:'Pending Review' as const},{availabilityStatus:AvailabilityStatus.WITHDRAWN},
    {sourceMissingFromMasterSheet:true},{builtUpAreaSqFt:0},{priceOrRent:0}]){
    const r={...approved(),...patch};
    assert.equal(databasePublicEligible(r),false);assert.equal(stampDatabaseApproval(r,'Staff'),false);
  }
});
test('duplicate identities and malformed approval timestamps never publish',()=>{
  const r=approved();assert.deepEqual(databasePublicRows([r,{...r,id:'p2',propertyCode:' cp-1 '}]),[]);
  assert.equal(databasePublicEligible({...r,databasePublicationApprovedAt:'invalid'}),false);
});
test('database authority public API does not call Sheets and hides archived and unstamped inventory',async()=>{
  const original=process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY='1';
  let calls=0;
  const app=createTlcApiApp({
    config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},
    authService:{},
    db:{isConfigured:()=>true,listProperties:async()=>[approved(),{...row,id:'legacy',propertyCode:'CP-2'},{...approved(),id:'archived',propertyCode:'CP-3',archiveStatus:ArchiveStatus.ARCHIVED}]},
    masterSheet:{confirmedInventoryCodes:async()=>{calls++;throw Error('sheet offline');}}
  } as unknown as TlcServerDeps);
  const server=app.listen(0,'127.0.0.1');
  try{
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No test listener');
    const response=await fetch('http://127.0.0.1:'+address.port+'/api/properties/public');
    assert.equal(response.status,200);const data=await response.json();
    assert.equal(data.count,1);assert.equal(data.items[0].id,'p1');
    assert.equal(data.items[0].databasePublicationApprovedAt,undefined);assert.equal(calls,0);
  }finally{
    if(original===undefined)delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;else process.env.TLC_DATABASE_PROPERTY_AUTHORITY=original;
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
