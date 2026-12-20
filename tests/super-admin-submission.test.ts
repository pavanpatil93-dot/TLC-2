import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeNonAdminPropertyPayload } from '../server/superAdminSubmissionPolicy.js';
import { UserRole, InventoryTab, AvailabilityStatus, VerificationStatus, ArchiveStatus, type PropertyItem, type PropertyMediaItem } from '../src/types/tlc.js';

const context={mode:'create' as const,propertyId:'server-id',propertyCode:'SERVER-CODE',actorName:'Authenticated actor',actorRole:UserRole.OWNER,today:'2026-12-15'};
const existing={id:context.propertyId,propertyCode:context.propertyCode,portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',sourceRef:'Commercial Lease Inventory!R12',sourceMissingFromMasterSheet:true,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',archiveStatus:ArchiveStatus.ACTIVE,submittedById:'real-owner',projectId:'canonical-project'} as PropertyItem;
const patchContext={...context,mode:'patch' as const,existing};
function success(raw:unknown,ctx:Parameters<typeof sanitizeNonAdminPropertyPayload>[1]=context) {
  const r=sanitizeNonAdminPropertyPayload(raw,ctx);assert.equal(r.ok,true);
  if(!r.ok)throw new Error(r.field);
  return r;
}
test('whole-form commercial draft keeps editable fields but not authority',()=>{
  const r=success({id:'forged',propertyCode:'PROPOSED',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
    transactionType:'Lease',projectName:' Tower ',location:'Kharadi',builtUpAreaSqFt:800,priceOrRent:40000,
    deposit:null,ownerPhone:'synthetic',availabilityStatus:AvailabilityStatus.AVAILABLE,approvalStatus:'Draft',
    source:'fake',verifiedBy:'fake',lastVerifiedDate:'fake',submittedById:'fake',images:['legacy']});
  assert.equal(r.patch.projectName,'Tower');assert.equal(r.patch.priceOrRent,40000);
  assert.equal(r.patch.deposit,null);assert.equal(r.requestedPropertyCode,'PROPOSED');assert.equal(r.draftRequested,true);
  for(const key of ['id','propertyCode','approvalStatus','source','verifiedBy','lastVerifiedDate','submittedById','images'])
    assert.equal(Object.hasOwn(r.patch,key),false);
});
test('patch preserves canonical provenance and identity by omitting forged fields',()=>{
  const r=success({id:'other',propertyCode:'other',projectId:'other-project',sourceRef:'forged',
    sourceMissingFromMasterSheet:false,sourceMissingDetectedAt:'fake',source:'forged',approvalNote:'fake',
    approvalStatus:'Approved',verificationStatus:'Verified',archiveStatus:'Active',submittedById:'other',
    adminFollowUpAt:'fake',lastUpdated:'fake',unknownPrivateField:'secret',priceOrRent:45000},patchContext);
  const merged={...existing,...r.patch};
  for(const key of ['id','propertyCode','projectId','sourceRef','sourceMissingFromMasterSheet','submittedById'] as const)
    assert.equal(merged[key],existing[key]);
  assert.deepEqual(r.patch,{priceOrRent:45000});assert.equal(r.requestedProjectId,'other-project');
  assert.equal(r.draftRequested,false);
});
test('availability-only patch remains distinguishable from ignored authority fields',()=>{
  const r=success({availabilityStatus:AvailabilityStatus.LEASED},patchContext);
  assert.deepEqual(r.patch,{availabilityStatus:AvailabilityStatus.LEASED});
});
test('invalid scalar fields, enums, body and residential classification fail closed',()=>{
  for(const raw of [null,[],{priceOrRent:NaN},{priceOrRent:-1},{priceOrRent:'40000'},{projectName:{}},
    {availabilityStatus:'made-up'},{portfolio:'Residential'},{tab:InventoryTab.RESIDENTIAL_RENT},
    {gstApplicable:'true'},{gstIncluded:'yes'},{gstApplicable:false,gstIncluded:true},
    {googleMapsUrl:'javascript:alert(1)'},{videoUrl:'http://example.invalid'}])
    assert.equal(sanitizeNonAdminPropertyPayload(raw,context).ok,false);
  assert.equal(sanitizeNonAdminPropertyPayload({tab:InventoryTab.SHOP_LEASE},patchContext).ok,false);
  assert.equal(sanitizeNonAdminPropertyPayload({}, {...patchContext,propertyId:'wrong'}).ok,false);
});
test('gstIncluded, maintenanceText, and parking validate and clear cleanly on edit',()=>{
  const created=success({gstApplicable:true,gstIncluded:true,maintenanceText:' ₹10/sq.ft. ',parking:' 2 Covered '});
  assert.equal(created.patch.gstApplicable,true);assert.equal(created.patch.gstIncluded,true);
  assert.equal(created.patch.maintenanceText,'₹10/sq.ft.');assert.equal(created.patch.parking,'2 Covered');
  const cleared=success({gstApplicable:false,maintenanceText:'   ',parking:null},{...patchContext,existing:{...existing,gstApplicable:true,gstIncluded:true,maintenanceText:'₹10/sq.ft.',parking:'2 Covered'}});
  assert.equal(cleared.patch.gstApplicable,false);assert.equal(cleared.patch.gstIncluded,undefined);
  assert.equal(cleared.patch.maintenanceText,undefined);assert.equal(cleared.patch.parking,undefined);
});
test('prototype-shaped unknown keys are not copied',()=>{
  const r=success(JSON.parse('{"projectName":"Tower","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}'));
  assert.deepEqual(r.patch,{projectName:'Tower'});assert.equal(Object.hasOwn(r.patch,'__proto__'),false);
});
test('new media always has server identity, pending unit scope and actor provenance',()=>{
  const r=success({mediaItems:[{id:'other-media',url:'https://example.invalid/photo.jpg',category:'Office Floor',
    propertyId:'other',propertyCode:'other',projectId:'other',scope:'PROJECT',isProjectCover:true,
    approvedForPublic:true,approvalStatus:'Approved',approvedBy:'fake',approvedAt:'fake',
    watermarked:true,uploadedBy:'fake',uploadedByRole:UserRole.SUPER_ADMIN,usageRights:'Developer Official Asset',
    checksum:'fake',unknown:'private'}]});
  const m=r.patch.mediaItems![0];
  assert.notEqual(m.id,'other-media');assert.equal(m.propertyId,context.propertyId);
  assert.equal(m.propertyCode,context.propertyCode);assert.equal(m.scope,'UNIT');assert.equal(m.approvedForPublic,false);
  assert.equal(m.approvalStatus,'Pending Review');assert.equal(m.uploadedBy,context.actorName);
  assert.equal(m.uploadedByRole,context.actorRole);assert.equal(m.watermarked,false);
  for(const key of ['projectId','approvedBy','approvedAt','isProjectCover','usageRights','checksum','unknown'])
    assert.equal(Object.hasOwn(m,key),false);
});
test('canonical existing media retains trusted provenance, new content gets a new pending identity',()=>{
  const saved:PropertyMediaItem={id:'trusted',url:'https://example.invalid/original.jpg',category:'Office Floor',scope:'UNIT',
    propertyId:context.propertyId,propertyCode:context.propertyCode,approvedForPublic:true,approvalStatus:'Approved',
    uploadedBy:'original',approvedBy:'reviewer',watermarked:true,addedAt:'2026-11-20'};
  const ctx={...patchContext,existing:{...existing,mediaItems:[saved]}};
  const retained=success({mediaItems:[{...saved,approvedBy:'forged',uploadedBy:'forged',projectId:'other'}]},ctx).patch.mediaItems![0];
  assert.equal(retained.approvedBy,'reviewer');assert.equal(retained.uploadedBy,'original');
  assert.equal(retained.projectId,undefined);
  const replacement=success({mediaItems:[{...saved,url:'https://example.invalid/new.jpg'}]},ctx).patch.mediaItems![0];
  assert.notEqual(replacement.id,saved.id);assert.equal(replacement.approvedForPublic,false);
  assert.equal(replacement.approvedBy,undefined);
  assert.equal(success({priceOrRent:42000},ctx).patch.mediaItems,undefined);
});
test('reject malformed media, duplicate canonical IDs and edits to shared media',()=>{
  for(const item of [{url:'javascript:alert(1)',category:'Office Floor'},{url:'data:image/svg+xml;base64,AAAA',category:'Office Floor'},
    {url:'https://user:pass@example.invalid/a.jpg',category:'Office Floor'},{url:'https://example.invalid/a.jpg',category:'invalid'},null])
    assert.equal(sanitizeNonAdminPropertyPayload({mediaItems:[item]},context).ok,false);
  const saved:PropertyMediaItem={id:'shared',url:'https://example.invalid/a.jpg',category:'Building Elevation',scope:'PROJECT',
    approvedForPublic:true,approvalStatus:'Approved',watermarked:false,addedAt:context.today};
  const ctx={...patchContext,existing:{...existing,mediaItems:[saved]}};
  assert.equal(sanitizeNonAdminPropertyPayload({mediaItems:[saved,saved]},ctx).ok,false);
  assert.equal(sanitizeNonAdminPropertyPayload({mediaItems:[{...saved,url:'https://example.invalid/b.jpg'}]},ctx).ok,false);
  assert.equal(success({mediaItems:[{url:'data:image/jpeg;base64,/9j/AA==',category:'Office Floor'}]}).patch.mediaItems?.length,1);
});
