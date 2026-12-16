import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicPrice, matchesBudget, priceLabel, isPricePrivate } from '../src/utils/publicPrice.js';
import { primaryAmountForProperty, calculateRateForBasis } from '../src/utils/calculations.js';
import { projectPublicProperty, isVerifiedPublicAvailable, isApprovedPropertyMedia } from '../server/projections.js';
import { uniqueInventoryIdentities } from '../server/confirmedInventory.js';
import { validateProjectShortlist } from '../server/projectShortlist.js';
import { AreaRateBasis, ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem, type PropertyMediaItem } from '../src/types/tlc.js';

const row = {id:'p1',propertyCode:'CP-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  transactionType:'Lease',projectId:'project-1',projectName:'Test Building',location:'Kharadi',
  archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,
  verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',builtUpAreaSqFt:800,
  priceOrRent:40000,rent:40000,priceSale:null,deposit:120000,depositText:'private deposit',
  roiPercent:12,agreementValue:8000000,askingPriceUnit:'INR'} as PropertyItem;
test('recovered pricing policy validates amounts and computes built-up rates',()=>{
  assert.deepEqual(publicPrice(50000,1000,'public'),{priceMode:'public',priceOrRent:50000,builtUpPsf:50});
  for(const v of [0,-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(publicPrice(v,10,'public'),null);
  assert.equal(publicPrice(100,0,'public')?.builtUpPsf,null);
  assert.equal(publicPrice(100,10,undefined),null);
  assert.equal(priceLabel(publicPrice(100,10,'on-request')),'Price on Request');
});
test('confidential inventory remains discoverable without leaking amounts or rates',()=>{
  const privateRow={...row,priceMode:'on-request' as const};
  assert.equal(isVerifiedPublicAvailable(privateRow),true);
  assert.equal(primaryAmountForProperty(privateRow),0);
  assert.equal(calculateRateForBasis(privateRow,AreaRateBasis.BUILT_UP),null);
  const projected=projectPublicProperty(privateRow);
  for(const key of ['priceOrRent','rent','priceSale','deposit','roiPercent','agreementValue'] as const)assert.equal(projected[key],null);
  assert.equal(projected.depositText,undefined);
  const price=publicPrice(40000,800,'on-request');
  assert.equal(matchesBudget(price),true);assert.equal(matchesBudget(price,0,100000),false);
  assert.equal(isPricePrivate({priceMode:'invalid'}),true);
  assert.equal(matchesBudget(publicPrice(40000,800,'public'),40000,40000),true);
  assert.equal(matchesBudget(publicPrice(40000,800,'public'),50000,40000),false);
});
test('commercial identity, publication and duplicate checks apply uniformly',()=>{
  for(const patch of [{tab:InventoryTab.RESIDENTIAL_RENT},{archiveStatus:ArchiveStatus.ARCHIVED},
      {verificationStatus:VerificationStatus.PENDING},{sourceMissingFromMasterSheet:true}])
    assert.equal(isVerifiedPublicAvailable({...row,...patch}),false);
  assert.deepEqual(uniqueInventoryIdentities([row,{...row,id:'p2',propertyCode:' cp-1 '},{...row,id:'p3',propertyCode:'CP-3'}]).map(x=>x.id),['p3']);
  assert.equal(validateProjectShortlist(['p1'],'project-1',[row])?.length,1);
  assert.equal(validateProjectShortlist(['p1'],'other',[row]),null);
  assert.equal(validateProjectShortlist(['p1','p1'],'project-1',[row]),null);
  assert.equal(validateProjectShortlist(['p1'],'project-1',[row,row]),null);
});
test('only approved and associated media appear in public projection',()=>{
  const media={id:'m1',url:'https://example.invalid/photo.png',scope:'UNIT',propertyId:'p1',
    propertyCode:'CP-1',approvedForPublic:true,approvalStatus:'Approved'} as PropertyMediaItem;
  for(const patch of [{propertyId:'other'},{propertyCode:'other'},{approvedForPublic:false},
      {scope:'PROJECT',projectId:'other'},{scope:'TOWER',projectId:'project-1',towerName:'other'}])
    assert.equal(isApprovedPropertyMedia(row,{...media,...patch} as PropertyMediaItem),false);
  assert.equal(isApprovedPropertyMedia(row,media),true);
  assert.deepEqual(projectPublicProperty({...row,mediaItems:[media,{...media,id:'bad',propertyId:'other'}]}).images,[media.url]);
});
