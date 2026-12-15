// Run with Node 22: node --experimental-strip-types --test tests/brokerPartnerMatch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPartnerOpportunityMessage, matchPartnerProperties, matchPropertyPartners, normalizePartnerMarket, normalizePartnerSpecialisation } from '../src/utils/brokerPartnerMatch.ts';

const broker = { workingLocations: ['Kharadi', 'Hinjewadi'], specializations: ['Office Lease'], accessStatus: 'Active' };
const property = { id: 'fixture', propertyCode: 'TEST-1', portfolio: 'Commercial', propertyType: 'Office', location: 'Kharadi', transactionType: 'Lease', tab: 'Off Lease', archiveStatus: 'Active', availabilityStatus: 'Available', verificationStatus: 'Verified', approvalStatus: 'Approved' };
test('matches exact commercial leasing tags and documented spelling aliases', () => {
  assert.equal(normalizePartnerMarket('Hinjewadi'), 'hinjawadi');
  assert.equal(normalizePartnerSpecialisation('Office Lease'), 'office leasing');
  assert.equal(matchPartnerProperties(broker, [property, {...property, location:'Hinjawadi'}]).length, 2);
});
test('excludes ineligible or irrelevant records', () => {
  const cases = [
    {portfolio:'Residential'}, {archiveStatus:'Archived'}, {availabilityStatus:'On Hold'},
    {availabilityStatus:'Under Negotiation'}, {availabilityStatus:'Leased'},
    {verificationStatus:'Pending'}, {approvalStatus:'Pending Review'}, {approvalStatus:undefined},
    {sourceMissingFromMasterSheet:true}, {propertyCode:''}, {location:'Baner'},
    {location:'Kharadi Extension'}, {propertyType:'Shop'}, {transactionType:'Sale',tab:'Off Out'},
    {tab:'Pre - Leased',transactionType:'Pre-Leased Sale'}
  ];
  for (const patch of cases) assert.equal(matchPartnerProperties(broker, [{...property,...patch}]).length,0,JSON.stringify(patch));
});
test('never guesses missing tags or matches inactive partners', () => {
  for (const patch of [{workingLocations:[]},{specializations:[]},{accessStatus:'Suspended'}]) {
    assert.equal(matchPartnerProperties({...broker,...patch},[property]).length,0);
  }
});
test('matches pre-leased investors and retail specialists separately', () => {
  assert.equal(matchPartnerProperties({...broker,specializations:['Pre-Leased Investment']},[{...property,tab:'Pre - Leased',transactionType:'Pre-Leased Sale'}]).length,1);
  assert.equal(matchPartnerProperties({...broker,specializations:['Showroom Leasing']},[{...property,propertyType:'Showroom',tab:'Shop Lease'}]).length,1);
});

test('reverse matching ranks verified partners, deduplicates, and excludes residential or suspended profiles', () => {
  const a = {...broker,id:'a',name:'Zed',directorySheet:'Commercial Brokers',verificationStatus:'Unclaimed'};
  const b = {...broker,id:'b',name:'Ava',directorySheet:'Commercial Brokers',verificationStatus:'Verified'};
  const c = {...broker,id:'c',name:'Other',directorySheet:'Residential Brokers',verificationStatus:'Verified'};
  const d = {...broker,id:'d',name:'Inactive',accessStatus:'Suspended',directorySheet:'Commercial Brokers'};
  assert.deepEqual(matchPropertyPartners(property,[a,b,b,c,d]).map(x=>x.id),['b','a']);
  assert.deepEqual(matchPropertyPartners({...property,approvalStatus:'Pending Review'},[a,b]),[]);
});
test('rejects contradictory lease versus sale classifications', () => {
  assert.deepEqual(matchPartnerProperties(broker,[{...property,transactionType:'Sale'}]),[]);
});

test('targeted invitation includes only public listing and generic campaign, never confidential fields or broker identity', () => {
  const partner = {...broker,id:'PRIVATE-BROKER-ID',name:'PRIVATE-BROKER-NAME',phone:'9876543210',directorySheet:'Commercial Brokers',verificationStatus:'Verified'};
  const listing = {...property,ownerName:'PRIVATE-OWNER',ownerPhone:'9999999999',unitNumber:'PRIVATE-UNIT',remarks:'PRIVATE-NOTE'};
  const message = buildPartnerOpportunityMessage(listing, partner, 'https://www.theleasingcompany.in/properties/test-1?ref=PRIVATE-TOKEN#private');
  assert.ok(message.includes('office leasing specialisation in Kharadi'));
  assert.ok(message.includes('utm_source=whatsapp&utm_medium=broker_partner&utm_campaign=tlc_connect'));
  assert.ok(message.includes('Post Your Property for Free'));
  for (const value of ['PRIVATE-', '9876543210', '9999999999', '#private', 'ref=']) assert.ok(!message.includes(value), value);
});
test('invitation fails closed for unrelated brokers, invalid links and contradictory pre-leased inventory', () => {
  const partner = {...broker,id:'b',name:'Partner',directorySheet:'Commercial Brokers'};
  const valid = 'https://www.theleasingcompany.in/properties/test-1';
  for (const url of ['not a URL','https://example.org/properties/test-1','https://www.theleasingcompany.in/properties/wrong','https://user@www.theleasingcompany.in/properties/test-1']) {
    assert.equal(buildPartnerOpportunityMessage(property,partner,url),null);
  }
  assert.equal(buildPartnerOpportunityMessage(property,{...partner,workingLocations:['Baner']},valid),null);
  assert.equal(buildPartnerOpportunityMessage({...property,availabilityStatus:'Leased'},partner,valid),null);
  assert.deepEqual(matchPartnerProperties({...partner,specializations:['Pre-Leased Investment']},[{...property,tab:'Pre - Leased',transactionType:'Lease'}]),[]);
});
