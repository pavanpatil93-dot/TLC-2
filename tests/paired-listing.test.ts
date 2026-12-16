import test from 'node:test';
import assert from 'node:assert/strict';
import {pairedListing} from '../server/pairedListing.ts';
import type {PropertyItem} from '../src/types/tlc.js';

const lease={id:'first',propertyCode:'TLC-unit-L',approvalStatus:'Pending Review',
  portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',priceOrRent:50000,
  rent:50000,deposit:150000,lockInMonths:12,unitNumber:'811',remarks:'private lease note',
  mediaItems:[{id:'old',url:'sample',approvedForPublic:true}]} as unknown as PropertyItem;
test('second sale uses shared unit, new review identity and independent terms',()=>{
  const sale=pairedListing(lease,{amount:9000000,negotiable:'Yes'})!;
  assert.equal(sale.tab,'Off Out');assert.equal(sale.propertyCode,'TLC-unit-S');
  assert.equal(sale.unitNumber,'811');assert.notEqual(sale.id,lease.id);
  assert.equal(sale.priceSale,9000000);assert.equal(sale.rent,null);
  assert.equal(sale.deposit,null);assert.equal(sale.lockInMonths,undefined);
  assert.equal(sale.remarks,'Negotiable: Yes');
  assert.equal(sale.mediaItems![0].propertyId,sale.id);
  assert.equal(sale.mediaItems![0].approvedForPublic,false);
  assert.equal(lease.mediaItems![0].approvedForPublic,true);
});
test('shop sale to lease',()=>{
  const rent=pairedListing({...lease,tab:'Shop Out' as PropertyItem['tab'],transactionType:'Sale',propertyCode:'TLC-unit-S'},
    {amount:45000,lockInMonths:'12',depositText:'3 months'})!;
  assert.equal(rent.tab,'Shop Lease');assert.equal(rent.priceSale,null);
  assert.equal(rent.rent,45000);assert.equal(rent.lockInMonths,12);
  assert.equal(rent.depositText,'3 months');
});
test('rejects pre-leased, approval changes, wrong terms and invalid prices',()=>{
  assert.equal(pairedListing({...lease,tab:'Pre - Leased' as PropertyItem['tab']},{amount:1000000}),null);
  for(const input of [{amount:0},{amount:90},{amount:-1000},{amount:'9000000'},
    {amount:9000000,approvalStatus:'Approved'},{amount:9000000,depositText:'3 months'},
    {amount:9000000,submittedById:'someone'}])assert.equal(pairedListing(lease,input),null);
});
