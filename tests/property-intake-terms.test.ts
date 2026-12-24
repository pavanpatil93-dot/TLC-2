import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeUnitConflict, validateIntakeTerms, parseMaintenance, parseParking } from '../src/utils/propertyIntakeTerms.js';
import { projectPublicProperty } from '../server/projections.js';
import { matchProjectForProperty } from '../src/utils/projectMedia.js';
import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, type PropertyItem, type DirectoryProject } from '../src/types/tlc.js';
const unit={id:'a',projectName:'Business Park',location:'Kharadi',projectId:'project-a',unitNumber:'102',towerName:'A',
  portfolio:'Commercial',transactionType:'Lease',tab:InventoryTab.OFFICE_LEASE,archiveStatus:ArchiveStatus.ACTIVE,
  availabilityStatus:AvailabilityStatus.AVAILABLE,furnishing:FurnishingType.FURNISHED} as PropertyItem;

import { calculateBuiltUpFromCarpet, calculateCarpetFromBuiltUp, calculatePsfFromTotal, calculateTotalFromPsf } from '../src/utils/calculations';

test('GST applicability and inclusion validate independently and clear on not applicable',()=>{
  assert.deepEqual(validateIntakeTerms({gstApplicable:true,gstIncluded:false}),{ok:true,patch:{gstApplicable:true,gstIncluded:false}});
  assert.equal(validateIntakeTerms({gstApplicable:false,gstIncluded:true}).ok,false);
  assert.deepEqual(validateIntakeTerms({gstApplicable:false},{...unit,gstApplicable:true,gstIncluded:true}),{ok:true,patch:{gstApplicable:false,gstIncluded:undefined}});
});

test('approved loading conversion and PSF rate helpers compute exact carpet/built-up and totals',()=>{
  assert.equal(calculateBuiltUpFromCarpet(1000, 35), 1350);
  assert.equal(calculateCarpetFromBuiltUp(1350, 35), 1000);
  assert.equal(calculateTotalFromPsf(1350, 100), 135000);
  assert.equal(calculatePsfFromTotal(135000, 1350), 100);
  assert.equal(calculateBuiltUpFromCarpet(0, 35), null);
  assert.equal(calculateTotalFromPsf(1000, -5), null);
});
test('maintenance accepts recorded numeric amount, rejects malformed, missing and conflicting amounts',()=>{
  assert.equal(parseMaintenance('Per sq.ft.: ₹8.50').maintenanceAmount,8.5);
  assert.equal(validateIntakeTerms({maintenanceBasis:'Per sq.ft.',maintenanceAmount:null},undefined,true).ok,true);
  for(const input of [{maintenanceBasis:'Per sq.ft.',maintenanceAmount:null},{maintenanceText:'Fixed monthly amount: xyz'},
    {maintenanceBasis:'Fixed monthly amount',maintenanceAmount:-20},{maintenanceBasis:'Included',maintenanceAmount:12},
    {maintenanceText:'Per sq.ft.: 8',maintenanceBasis:'Per sq.ft.',maintenanceAmount:9}])
    assert.equal(validateIntakeTerms(input as Partial<PropertyItem>).ok,false);
  const result=validateIntakeTerms({maintenanceText:'Old source says extra; confirm'});
  assert.ok(result.ok);assert.equal(result.patch.maintenanceText,'Old source says extra; confirm');
});
test('parking persists zero and bounded integer counts; no-parking conflicts are rejected',()=>{
  assert.deepEqual(parseParking('0; Two-wheelers: 3; Charges: Included'),{carParkingCount:0,twoWheelerParkingCount:3,parkingCharges:'Included'});
  for(const input of [{carParkingCount:-1},{twoWheelerParkingCount:51},{carParkingCount:1.5},{carParkingCount:2,parkingCharges:'Not available'}])
    assert.equal(validateIntakeTerms(input as Partial<PropertyItem>).ok,false);
  const validated=validateIntakeTerms({carParkingCount:0,twoWheelerParkingCount:3,parkingCharges:'Included'});
  assert.ok(validated.ok);assert.equal(validated.patch.parking,'0; Two-wheelers: 3; Charges: Included');
});
test('bare shell and retail clear hidden office fitout counts, including on editing',()=>{
  const result=validateIntakeTerms({furnishing:FurnishingType.BARE_SHELL},{...unit,workstations:40,cabins:2,conferenceRooms:1});
  assert.ok(result.ok);assert.equal(result.patch.workstations,null);assert.equal(result.patch.cabins,null);
  assert.equal(validateIntakeTerms({workstations:1.5},unit).ok,false);
  const retail=validateIntakeTerms({tab:InventoryTab.SHOP_LEASE,workstations:8});
  assert.ok(retail.ok);assert.equal(retail.patch.workstations,null);
});
test('exact physical unit and same transaction conflicts; archived, closed, other tower and lease/sale remain independent',()=>{
  const b={...unit,id:'b',unitNumber:' 102 '};
  assert.equal(activeUnitConflict(unit,b),true);
  for (const other of [{towerName:'B'},{unitNumber:''},{projectId:'project-b'},{transactionType:'Sale'},
    {archiveStatus:ArchiveStatus.ARCHIVED},{availabilityStatus:AvailabilityStatus.LEASED}])
    assert.equal(activeUnitConflict(unit,{...b,...other}),false);
});
test('canonical project identity wins, stale link cannot inherit foreign media',()=>{
  const one={id:'project-a',officialName:'Business Park',division:'Commercial',developerName:'Real developer'} as DirectoryProject;
  const two={...one,id:'project-b'};
  assert.equal(matchProjectForProperty(unit,[two,one])?.id,'project-a');
  assert.equal(matchProjectForProperty({...unit,projectId:'missing'},[one]),null);
  assert.equal(matchProjectForProperty({...unit,projectName:'Unrelated'},[one]),null);
});
test('price on request hides maintenance amounts and public projection removes private source details',()=>{
  const projected=projectPublicProperty({...unit,priceMode:'on-request',priceOrRent:40000,maintenanceBasis:'Per sq.ft.',maintenanceAmount:8,
    maintenanceText:'Per sq.ft.: 8',ownerPhone:'9999999999',gstApplicable:true,gstIncluded:false,images:[]});
  assert.equal(projected.maintenanceAmount,undefined);assert.equal(projected.ownerPhone,'');assert.equal(projected.unitNumber,'');
  assert.equal(projected.gstApplicable,true);assert.equal(projected.gstIncluded,undefined);
});
