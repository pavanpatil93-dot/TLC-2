// Run with Node 22: node --experimental-strip-types --test tests/brokerPartnerMatch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BROKER_CLAIM_DESK_MESSAGE, buildBrokerOnboardingInvitation, getBrokerOnboardingReadiness, summarizeBrokerOnboarding, auditBrokerDirectory, auditBrokerRequirements, readBrokerProposalSnapshot, brokerProposalSnapshotFresh, prepareBrokerCandidateProposal, readRequirementAuditSnapshot, readRequirementInventorySnapshot, reconcileBrokerDirectory, brokerDirectorySnapshotFresh, BROKER_DIRECTORY_ACTION_TTL_MS, readBrokerDirectorySnapshot, filterBrokerOnboardingQueue, buildPartnerOpportunityMessage, matchPartnerProperties, matchPropertyPartners, normalizePartnerMarket, normalizePartnerSpecialisation } from '../src/utils/brokerPartnerMatch.ts';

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
  assert.ok(message.includes('https://www.theleasingcompany.in/property/office-for-lease-kharadi-test-1?utm_source=whatsapp&utm_medium=broker_partner&utm_campaign=tlc_connect'));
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

const onboardingBroker = {...broker,id:'PRIVATE-ID',name:'PRIVATE-NAME',phone:'+91 98765 43210',directorySheet:'Commercial Brokers',claimStatus:'None',verificationStatus:'Unclaimed'};
test('readiness uses recorded data, normalized recognised tags and does not assume verification', () => {
  const result = getBrokerOnboardingReadiness(onboardingBroker);
  assert.equal(result.complete,4);
  assert.equal(result.canPrepareInvitation,true);
  assert.equal(result.stage,'Ready for assisted invitation');
  assert.equal(getBrokerOnboardingReadiness({...onboardingBroker,phone:'1234567890',workingLocations:['unknown'],specializations:['unknown']}).complete,1);
});
test('readiness blocks suspended, noncommercial, linked, pending and inconsistent claims', () => {
  for (const patch of [
    {accessStatus:'Restricted'}, {verificationStatus:'Suspended'}, {directorySheet:'Residential Brokers'},
    {claimedByAccountId:'another'}, {claimStatus:'Pending Review'}, {claimStatus:'Approved'},
    {claimStatus:'Rejected'}, {claimStatus:undefined}
  ]) assert.equal(buildBrokerOnboardingInvitation({...onboardingBroker,...patch}),null,JSON.stringify(patch));
  assert.equal(getBrokerOnboardingReadiness({...onboardingBroker,claimStatus:'Approved',claimedByAccountId:'a',verificationStatus:'Verified'}).stage,'Claimed and verified');
});
test('onboarding invitation and desk handoff disclose no private broker data or claim credentials', () => {
  const message = buildBrokerOnboardingInvitation(onboardingBroker);
  assert.ok(message.includes('utm_campaign=tlc_onboarding'));
  assert.ok(message.includes('https://wa.me/919766880099'));
  assert.ok(message.includes('Never share OTPs or passwords'));
  for (const value of ['PRIVATE-ID','PRIVATE-NAME','98765','ref=']) assert.ok(!message.includes(value));
  assert.ok(BROKER_CLAIM_DESK_MESSAGE.includes('not an approved claim'));
});

test('onboarding summary reconciles exclusive queues with duplicate and excluded IDs', () => {
  const row = (id, patch = {}) => ({...onboardingBroker,id,...patch});
  const summary = summarizeBrokerOnboarding([
    row('ready'),row('details',{workingLocations:[]}),
    row('pending',{claimStatus:'Pending Review'}),row('verify',{verificationStatus:'Pending Verification'}),
    row('claimed',{claimedByAccountId:'a',claimStatus:'Approved',verificationStatus:'Verified'}),
    row('restricted',{accessStatus:'Restricted'}),row('duplicate'),row('duplicate',{claimStatus:'Approved'}),
    row('residential',{directorySheet:'Residential Brokers'}),row(''),
  ]);
  assert.equal(summary.total,7);
  assert.equal(summary.duplicateGroups,1);
  assert.equal(summary.excluded,1);
  assert.equal(summary.missingId,1);
  assert.equal(summary.activeClassifiable,5);
  assert.equal(summary.missingMarket,1);
  assert.deepEqual(Object.fromEntries(Object.entries(summary.queues).map(([key,rows])=>[key,rows.length])),{details:1,ready:1,review:2,claimed:1,restricted:1});
  assert.equal(Object.values(summary.queues).flat().length + summary.duplicateGroups,summary.total);
});
test('classification gaps overlap and unknown or inconsistent claim states are not invitation-ready', () => {
  const summary = summarizeBrokerOnboarding([
    {...onboardingBroker,id:'a',phone:'',workingLocations:[],specializations:[],claimStatus:'Approved'},
    {...onboardingBroker,id:'b',directorySheet:'Land & Multi-Segment'},
    {...onboardingBroker,id:'c',directorySheet:'Residential Brokers',workingLocations:[]},
  ]);
  assert.equal(summary.total,2);
  assert.equal(summary.activeClassifiable,2);
  assert.equal(summary.missingMarket,1);
  assert.equal(summary.missingSpecialisation,1);
  assert.equal(summary.missingMobile,1);
  assert.deepEqual(summary.queues.review.map(p=>p.id),['a']);
  assert.deepEqual(summary.queues.ready.map(p=>p.id),['b']);
});

const directoryFixture = {...onboardingBroker, id:'read-1', name:'Asha', company:'Example Agency', dataSource:'Admin Added', createdAt:'2026-12-15', updatedAt:'2026-12-15', contactSharingEnabled:false, segments:['Commercial'], associatedProjects:[]};
test('directory snapshot distinguishes confirmed empty results from unavailable or partial data', () => {
  assert.deepEqual(readBrokerDirectorySnapshot({ok:true,count:0,items:[]}),[]);
  assert.deepEqual(readBrokerDirectorySnapshot({ok:true,count:1,items:[directoryFixture]}),[directoryFixture]);
  for (const payload of [
    null, {}, {ok:false,count:0,items:[]}, {ok:true,items:[]}, {ok:true,count:2,items:[directoryFixture]},
    {ok:true,count:1,items:[null]}, {ok:true,count:1,items:[{...directoryFixture,workingLocations:[7]}]},
    {ok:true,count:1,items:[{...directoryFixture,name:undefined}]},
  ]) assert.equal(readBrokerDirectorySnapshot(payload),null);
});
test('queue search sorts deterministically and never matches private phone, email or account identifiers', () => {
  const profiles = [{...directoryFixture,id:'b',name:'Zed',phone:'9999999999',email:'private@example.invalid',claimedByAccountId:'hidden-account'}, {...directoryFixture,id:'a',name:'Asha'}];
  assert.deepEqual(filterBrokerOnboardingQueue(profiles,'').map(p=>p.id),['a','b']);
  assert.deepEqual(filterBrokerOnboardingQueue(profiles,' ASHA ').map(p=>p.id),['a']);
  assert.equal(filterBrokerOnboardingQueue(profiles,'kharadi').length,2);
  for(const query of ['9999999999','private@example.invalid','hidden-account']) assert.deepEqual(filterBrokerOnboardingQueue(profiles,query),[]);
});

test('audit groups normalized mobile and email evidence without exposing raw contacts or linking different accounts', () => {
  const rows = [
    {...directoryFixture,id:'a',name:'First',phone:'+91 98765 43210',email:'DESK@example.invalid',claimedByAccountId:'private-account-1'},
    {...directoryFixture,id:'b',name:'Second',phone:'',whatsappPhone:'9876543210',email:'desk@example.invalid',claimedByAccountId:'private-account-2'},
    {...directoryFixture,id:'c',name:'Third',phone:'1234567890',email:'invalid'},
  ];
  const before = JSON.stringify(rows);
  const audit = auditBrokerDirectory(rows);
  const mobile = audit.duplicates.find(g=>g.evidence==='Shared mobile');
  const email = audit.duplicates.find(g=>g.evidence==='Shared email');
  assert.deepEqual(mobile.profiles.map(p=>p.id),['a','b']);
  assert.equal(mobile.distinctLinkedAccounts,true);
  assert.equal(email.distinctLinkedAccounts,true);
  for (const secret of ['9876543210','desk@example.invalid','private-account-1','private-account-2']) assert.ok(!JSON.stringify(audit).includes(secret));
  assert.equal(JSON.stringify(rows),before);
});
test('audit isolates repeated IDs, same-account links and name/company evidence without transitive merging', () => {
  const rows = [
    {...directoryFixture,id:'a',name:'Asha',phone:'9876543210',claimedByAccountId:'linked'},
    {...directoryFixture,id:'b',name:'  ASHA ',phone:'9876543210',email:'shared@example.invalid',claimedByAccountId:'linked'},
    {...directoryFixture,id:'c',name:'Other',company:'Other firm',phone:'',email:'shared@example.invalid'},
    {...directoryFixture,id:'c',name:'Different',phone:''},
  ];
  const a = auditBrokerDirectory(rows);
  assert.equal(a.duplicates.find(g=>g.evidence==='Repeated profile ID').profiles.length,2);
  assert.equal(a.duplicates.find(g=>g.evidence==='Shared linked account').profiles.length,2);
  assert.equal(a.duplicates.find(g=>g.evidence==='Same name and company').profiles.length,2);
  assert.ok(a.duplicates.every(g=>g.profiles.length===2));
});
test('audit excludes residential scope, empty and malformed contacts, and self-matches', () => {
  const row = (id, patch={})=>({...directoryFixture,id,name:'',company:'',phone:'1234567890',whatsappPhone:'1234567890',email:'not-an-email',...patch});
  const a=auditBrokerDirectory([row('a'),row('b'),row('c',{phone:'9876543210',whatsappPhone:'+919876543210'}),row('r',{directorySheet:'Residential Brokers',phone:'9876543210'})]);
  assert.equal(a.scopedRows,3);
  assert.equal(a.excludedRows,1);
  assert.equal(a.duplicates.length,0);
  assert.equal(a.quality.length,3);
});
test('audit recommends known aliases only, flags repeated and unknown tags without changing source values', () => {
  const row={...directoryFixture,workingLocations:['Hinjewadi','Hinjawadi','unknown-private-tag'],specializations:['office lease','Office Leasing']};
  const before=JSON.stringify(row);
  const a=auditBrokerDirectory([row]);
  const market=a.classification.find(x=>x.field==='Micro-market');
  const spec=a.classification.find(x=>x.field==='Specialisation');
  assert.equal(market.unrecognised,1);
  assert.equal(market.repeated,1);
  assert.deepEqual(market.canonicalSuggestions,['Hinjawadi']);
  assert.equal(spec.repeated,1);
  assert.deepEqual(spec.canonicalSuggestions,['Office Leasing']);
  assert.ok(!JSON.stringify(a).includes('unknown-private-tag'));
  assert.equal(JSON.stringify(row),before);
});
test('audit flags governance contradictions and missing classification without automatic approvals', () => {
  const a=auditBrokerDirectory([{...directoryFixture,claimStatus:'Approved',verificationStatus:'Suspended',accessStatus:'Active',segments:['Residential'],workingLocations:[],specializations:[]}]);
  assert.ok(a.quality[0].issues.includes('Approved claim without linked account'));
  assert.ok(a.quality[0].issues.includes('Approved claim not verified'));
  assert.ok(a.quality[0].issues.includes('Active access with suspended verification'));
  assert.ok(a.quality[0].issues.includes('Commercial directory with residential-only segment'));
  assert.equal(a.classification.length,2);
  assert.ok(a.classification.every(x=>x.missing));
});

const snapshotAt = 1797350000000;
const profileA = {...directoryFixture,id:'a',name:'Asha',company:'Agency A',phone:'9876543210'};
const profileB = {...directoryFixture,id:'b',name:'Bina',company:'Agency B',phone:'9876543211'};
test('reconciliation permits only fresh matching workspace rows; separate snapshots do not self-match', () => {
  const server=[profileA,profileB];
  const workspace=structuredClone(server);
  const before=JSON.stringify({server,workspace});
  const result=reconcileBrokerDirectory(server,workspace,snapshotAt,snapshotAt+1000);
  assert.equal(result.fresh,true);
  assert.equal(result.decisions.get('a').canInvite,true);
  assert.equal(result.decisions.get('b').canEdit,true);
  assert.deepEqual(result.queues.ready.map(p=>p.id),['a','b']);
  assert.equal(JSON.stringify({server,workspace}),before);
});
test('same-day changed content and different version timestamps both disable stale workspace actions', () => {
  for(const patch of [{phone:'9876543222'},{claimStatus:'Pending Review'},{workingLocations:['Baner']},{updatedAt:'2026-12-14'},{contactSharingEnabled:true},{company:'Changed firm'}]){
    const result=reconcileBrokerDirectory([profileA],[{...profileA,...patch}],snapshotAt,snapshotAt+1000);
    assert.equal(result.decisions.get('a').reason,'Profile changed since workspace load');
    assert.equal(result.decisions.get('a').canEdit,false);
    assert.equal(result.decisions.get('a').canInvite,false);
    assert.equal(result.queues.ready.length,0);
    assert.deepEqual(result.queues.review.map(p=>p.id),['a']);
  }
});
test('missing, ambiguous or cross-directory repeated IDs and workspace-only rows cannot authorize invitation', () => {
  const missing=reconcileBrokerDirectory([profileA],[profileB],snapshotAt,snapshotAt+1);
  assert.equal(missing.workspaceOnlyIds,1);
  assert.equal(missing.decisions.get('a').reason,'Workspace profile missing or duplicated');
  const ambiguous=reconcileBrokerDirectory([profileA],[profileA,profileA],snapshotAt,snapshotAt+1);
  assert.equal(ambiguous.decisions.get('a').canEdit,false);
  const duplicate=reconcileBrokerDirectory([profileA,{...profileA,directorySheet:'Residential Brokers'}],[profileA],snapshotAt,snapshotAt+1);
  assert.equal(duplicate.decisions.get('a').reason,'Missing or ambiguous profile ID');
  assert.equal(duplicate.duplicateGroups,1);
  assert.equal(duplicate.queues.ready.length,0);
});
test('duplicate evidence in either snapshot holds invites without merging identities', () => {
  const shared={...profileB,phone:'+91 98765 43210'};
  for(const [server,workspace] of [[[profileA,shared],[profileA,shared]],[[profileA],[profileA,shared]]]){
    const result=reconcileBrokerDirectory(server,workspace,snapshotAt,snapshotAt+1);
    assert.equal(result.decisions.get('a').reason,'Duplicate evidence requires review');
    assert.equal(result.decisions.get('a').canInvite,false);
    assert.equal(result.queues.ready.length,0);
  }
});
test('different claimed accounts remain separate review records even with identical shared contact evidence', () => {
  const rows=[
    {...profileA,claimStatus:'Approved',verificationStatus:'Verified',claimedByAccountId:'private-account-a'},
    {...profileB,phone:profileA.phone,claimStatus:'Approved',verificationStatus:'Verified',claimedByAccountId:'private-account-b'}
  ];
  const result=reconcileBrokerDirectory(rows,structuredClone(rows),snapshotAt,snapshotAt+1);
  assert.equal(result.queues.claimed.length,0);
  assert.deepEqual(result.queues.review.map(p=>p.id),['a','b']);
  for(const decision of result.decisions.values()){
    assert.equal(decision.reason,'Conflicting linked accounts require review');
    assert.equal(decision.canEdit,false);
    assert.equal(decision.canInvite,false);
  }
});
test('expired, future and invalid timestamps fail closed at action boundary', () => {
  assert.equal(brokerDirectorySnapshotFresh(snapshotAt,snapshotAt+BROKER_DIRECTORY_ACTION_TTL_MS-1),true);
  for(const now of [snapshotAt-1,snapshotAt+BROKER_DIRECTORY_ACTION_TTL_MS,NaN,Infinity]){
    const result=reconcileBrokerDirectory([profileA],[profileA],snapshotAt,now);
    assert.equal(result.fresh,false);
    assert.equal(result.decisions.get('a').reason,'Snapshot unavailable or expired');
    assert.equal(result.decisions.get('a').canInvite,false);
  }
});
test('inconsistent governance is review-only and is not resolved by matching snapshots', () => {
  const row={...profileA,claimStatus:'Approved',verificationStatus:'Verified',claimedByAccountId:undefined};
  const result=reconcileBrokerDirectory([row],[row],snapshotAt,snapshotAt+1);
  assert.equal(result.decisions.get('a').reason,'Governance inconsistency requires review');
  assert.equal(result.decisions.get('a').canEdit,false);
  assert.equal(result.queues.ready.length,0);
});

const reqFixture={id:'req-a',requirementCode:'REQ-1',segment:'Commercial',status:'Active',transactionType:'Lease',propertyType:'Office',locations:['Kharadi'],preferredProjects:[],minAreaSqFt:800,maxAreaSqFt:1200,budgetMin:50000,budgetMax:100000,postedByAccountId:'private-account',contactPhone:'private-phone',publicBrief:'private-brief'};
const inventoryFixture={...property,id:'prop-a',propertyCode:'PROP-1',projectName:'Example Business Park',carpetAreaSqFt:1000,builtUpAreaSqFt:1500,rent:75000,priceOrRent:75000,priceSale:null,ownerPhone:'private-owner',unitNumber:'private-unit'};
test('requirement candidate respects monthly budget, carpet area, exact micro-market and public output allowlist',()=>{
 const before=JSON.stringify([reqFixture,inventoryFixture]);
 const result=auditBrokerRequirements([reqFixture],[inventoryFixture]);
 assert.equal(result.queues.candidates.length,1);
 assert.deepEqual(result.queues.candidates[0].candidates,[{propertyCode:'PROP-1',projectName:'Example Business Park',location:'Kharadi',carpetSqFt:1000,amountInr:75000}]);
 assert.ok(!JSON.stringify(result).includes('private-'));
 assert.equal(JSON.stringify([reqFixture,inventoryFixture]),before);
 for(const patch of [{carpetAreaSqFt:700},{location:'Kharadi Extension'},{rent:110000,priceOrRent:110000},{transactionType:'Sale',tab:'Off Out'},{carpetAreaSqFt:0,builtUpAreaSqFt:1000}]){
  assert.equal(auditBrokerRequirements([reqFixture],[{...inventoryFixture,...patch}]).queues.noCandidates.length,1);
 }
});
test('missing and contradictory requirement ranges are review-only including negative and nonfinite bounds',()=>{
 for(const patch of [{minAreaSqFt:null,maxAreaSqFt:0},{budgetMin:0,budgetMax:null},{minAreaSqFt:1300},{budgetMin:120000},{budgetMin:-1},{maxAreaSqFt:Infinity},{locations:['Kharadi','Unknown']},{propertyType:'3 BHK'},{segment:'Land'},{transactionType:'Other'}]){
  const audit=auditBrokerRequirements([{...reqFixture,...patch}],[inventoryFixture]);
  assert.equal(audit.queues.review.length,1,JSON.stringify(patch));
  assert.equal(audit.queues.candidates.length,0);
 }
});
test('closed and noncommercial requirements excluded but their colliding references remain review evidence',()=>{
 const audit=auditBrokerRequirements([reqFixture,{...reqFixture,id:'req-b',status:'Closed'},{...reqFixture,id:'req-c',requirementCode:'REQ-3',segment:'Residential'}],[inventoryFixture]);
 assert.equal(audit.inactive,1);assert.equal(audit.excluded,1);
 assert.equal(audit.queues.review.length,1);
 assert.ok(audit.queues.review[0].issues.some(x=>x.includes('Duplicate')));
});
test('duplicate property codes and IDs quarantine all conflicting rows before status filtering',()=>{
 for(const rows of [[inventoryFixture,{...inventoryFixture,id:'prop-b',propertyCode:'prop-1',availabilityStatus:'Leased'}],[inventoryFixture,{...inventoryFixture,propertyCode:'PROP-2'}]]){
  const audit=auditBrokerRequirements([reqFixture],rows);
  assert.equal(audit.ambiguousProperties,2);assert.equal(audit.eligibleInventory,0);
  assert.equal(audit.queues.noCandidates.length,1);
 }
});
test('unverified, nonavailable, private and contradictory price rows cannot become candidates',()=>{
 for(const patch of [{availabilityStatus:'On Hold'},{verificationStatus:'Pending'},{approvalStatus:'Draft'},{sourceMissingFromMasterSheet:true},{archiveStatus:'Archived'},{portfolio:'Residential'},{priceOrRent:90000},{rent:-100},{tab:'Off Out'},{propertyCode:' bad '}]){
  assert.equal(auditBrokerRequirements([reqFixture],[{...inventoryFixture,...patch}]).eligibleInventory,0,JSON.stringify(patch));
 }
});
test('sale and pre-leased requirements remain distinct and legacy crore amounts are normalized to total INR',()=>{
 const sale={...reqFixture,transactionType:'Sale',budgetMin:10000000,budgetMax:20000000};
 const inv={...inventoryFixture,transactionType:'Sale',tab:'Off Out',rent:null,priceSale:1.5,priceOrRent:15000000};
 const leased={...inv,transactionType:'Pre-Leased Sale',tab:'Pre - Leased'};
 assert.equal(auditBrokerRequirements([sale],[inv]).queues.candidates[0].candidates[0].amountInr,15000000);
 assert.equal(auditBrokerRequirements([sale],[leased]).queues.noCandidates.length,1);
 assert.equal(auditBrokerRequirements([{...sale,transactionType:'Pre-Leased'}],[leased]).queues.candidates.length,1);
 assert.equal(auditBrokerRequirements([{...sale,transactionType:'Pre-Leased'}],[{...leased,tab:'Off Out'}]).eligibleInventory,0);
});
test('preferred project and explicit shop/showroom constraints are conservative and furnishing/possession remain manual',()=>{
 const row={...reqFixture,preferredProjects:['example business park'],furnishingPreference:'Furnished',possessionTimeline:'Immediate'};
 assert.equal(auditBrokerRequirements([row],[inventoryFixture]).queues.candidates[0].manualChecks.length,3);
 assert.equal(auditBrokerRequirements([{...row,preferredProjects:['Other Park']}],[inventoryFixture]).queues.noCandidates.length,1);
 const showroom={...inventoryFixture,propertyType:'Showroom',tab:'Shop Lease'};
 assert.equal(auditBrokerRequirements([{...reqFixture,propertyType:'Shop'}],[showroom]).queues.noCandidates.length,1);
 assert.equal(auditBrokerRequirements([{...reqFixture,propertyType:'Retail'}],[showroom]).queues.candidates.length,1);
});
test('requirement and inventory snapshot envelopes fail closed rather than invent empty counts',()=>{
 for(const [read,row] of [[readRequirementAuditSnapshot,reqFixture],[readRequirementInventorySnapshot,inventoryFixture]]){
  assert.deepEqual(read({ok:true,count:0,items:[]}),[]);
  assert.deepEqual(read({ok:true,count:1,items:[row]}),[row]);
  for(const data of [null,{}, {ok:false,count:0,items:[]},{ok:true,count:2,items:[row]},{ok:true,count:1,items:[null]},{ok:true,count:1,items:[{...row,id:undefined}]}])assert.equal(read(data),null);
 }
});

const proposalReq = {...reqFixture,updatedAt:'2026-12-15',createdAt:'2026-12-15',title:'Private client requirement',contactSharingAllowed:false};
const proposalProp = {...inventoryFixture,lastUpdated:'2026-12-15',lastVerifiedDate:'2026-12-15',furnishing:'Furnished',possession:'Immediate'};
const proposalSelection = {requirementCode:'REQ-1',propertyCode:'PROP-1'};
const proposalStart = 1797350000000;
const responseFor = items => ({ok:true,count:items.length,items});
const proposalSnapshot = (reqs=[proposalReq],props=[proposalProp],start=proposalStart,end=start+100) =>
  readBrokerProposalSnapshot(responseFor(reqs),responseFor(props),start,end);
const initialProposalSnapshot=()=>proposalSnapshot();
const recheckProposalSnapshot=(reqs=[proposalReq],props=[proposalProp],start=proposalStart+200)=>proposalSnapshot(reqs,props,start,start+100);
const proposalNow=proposalStart+400;

test('proposal preparation rechecks independently read snapshots and returns public-only unsent draft',()=>{
 const first=initialProposalSnapshot(), latest=recheckProposalSnapshot();
 const before=JSON.stringify([first,latest]);
 const result=prepareBrokerCandidateProposal(first,latest,proposalSelection,[],proposalNow);
 assert.equal(result.ok,true);
 assert.equal(result.receipts.length,1);
 assert.equal(result.draft.expiresAt,proposalStart+BROKER_DIRECTORY_ACTION_TTL_MS);
 assert.ok(result.draft.text.includes('https://www.theleasingcompany.in/property/') && result.draft.text.includes('-prop-1'));
 assert.ok(result.draft.text.includes('75,000'));
 assert.ok(result.draft.text.includes('Subject to TLC confirmation'));
 for(const secret of ['private-account','private-phone','private-owner','private-unit','private-brief','Private client requirement']) assert.ok(!JSON.stringify(result).includes(secret));
 assert.equal(JSON.stringify([first,latest]),before);
});
test('proposal freshness starts at first request and rejects invalid, future, late or stale response times',()=>{
 const first=initialProposalSnapshot(),latest=recheckProposalSnapshot();
 assert.equal(brokerProposalSnapshotFresh(first,proposalStart+BROKER_DIRECTORY_ACTION_TTL_MS-1),true);
 assert.equal(brokerProposalSnapshotFresh(first,proposalStart+BROKER_DIRECTORY_ACTION_TTL_MS),false);
 for(const now of [proposalStart-1,proposalStart+BROKER_DIRECTORY_ACTION_TTL_MS,NaN,Infinity]){
  assert.equal(prepareBrokerCandidateProposal(first,latest,proposalSelection,[],now).ok,false);
 }
 assert.equal(readBrokerProposalSnapshot(responseFor([proposalReq]),responseFor([proposalProp]),proposalStart,proposalStart-1),null);
 assert.equal(readBrokerProposalSnapshot(responseFor([proposalReq]),responseFor([proposalProp]),proposalStart,proposalStart+BROKER_DIRECTORY_ACTION_TTL_MS),null);
});
test('same snapshot or a recheck started before first response cannot prepare a proposal',()=>{
 const first=initialProposalSnapshot();
 for(const latest of [first,proposalSnapshot([proposalReq],[proposalProp],proposalStart+10,proposalStart+150)]){
  assert.deepEqual(prepareBrokerCandidateProposal(first,latest,proposalSelection,[],proposalNow),{ok:false,reason:'Independent recheck required'});
 }
});
test('same-day changes in terms, requirement ownership, preferences and identity block proposal',()=>{
 const first=initialProposalSnapshot();
 for(const [r,p] of [
  [{...proposalReq,budgetMax:90000},proposalProp],
  [{...proposalReq,postedByAccountId:'changed-account'},proposalProp],
  [{...proposalReq,furnishingPreference:'Warm Shell'},proposalProp],
  [{...proposalReq,id:'changed-requirement'},proposalProp],
  [proposalReq,{...proposalProp,rent:80000,priceOrRent:80000}],
  [proposalReq,{...proposalProp,furnishing:'Warm Shell'}],
  [proposalReq,{...proposalProp,lastUpdated:'2026-12-16'}],
  [proposalReq,{...proposalProp,id:'changed-property'}]
 ]){
  const result=prepareBrokerCandidateProposal(first,recheckProposalSnapshot([r],[p]),proposalSelection,[],proposalNow);
  assert.deepEqual(result,{ok:false,reason:'Recorded requirement or property changed'});
 }
});
test('withdrawn, unavailable, unverified and conflicting property or requirement references are held',()=>{
 const first=initialProposalSnapshot();
 for(const [reqs,props] of [
  [[{...proposalReq,status:'Closed'}],[proposalProp]],
  [[proposalReq],[{...proposalProp,availabilityStatus:'Leased'}]],
  [[proposalReq],[{...proposalProp,verificationStatus:'Pending'}]],
  [[proposalReq],[proposalProp,{...proposalProp,id:'other-id',propertyCode:'prop-1'}]],
  [[proposalReq,{...proposalReq,id:'another-req',requirementCode:'req-1'}],[proposalProp]],
  [[],[proposalProp]],
  [[proposalReq],[]]
 ]){
  assert.deepEqual(prepareBrokerCandidateProposal(first,recheckProposalSnapshot(reqs,props),proposalSelection,[],proposalNow),{ok:false,reason:'Candidate missing or ambiguous'});
 }
});
test('missing version or ownership evidence is held even with otherwise identical matching records',()=>{
 for(const [r,p] of [[{...proposalReq,postedByAccountId:''},proposalProp],[{...proposalReq,updatedAt:undefined},proposalProp],[proposalReq,{...proposalProp,lastUpdated:''}]]){
  const first=proposalSnapshot([r],[p]),latest=recheckProposalSnapshot([r],[p]);
  assert.deepEqual(prepareBrokerCandidateProposal(first,latest,proposalSelection,[],proposalNow),{ok:false,reason:'Version or ownership evidence missing'});
 }
});
test('proposal receipt rejects repeat preparation across refresh, case changes or rebound public references',()=>{
 const first=initialProposalSnapshot(),latest=recheckProposalSnapshot(),receipts=[];
 const created=prepareBrokerCandidateProposal(first,latest,proposalSelection,receipts,proposalNow);
 assert.equal(created.ok,true);assert.equal(receipts.length,0);
 const repeat=(r,p,selection)=>prepareBrokerCandidateProposal(proposalSnapshot([r],[p]),recheckProposalSnapshot([r],[p]),selection,created.receipts,proposalNow);
 for(const [r,p,selection] of [
  [proposalReq,proposalProp,proposalSelection],
  [{...proposalReq,requirementCode:'REQ-2'},{...proposalProp,propertyCode:'PROP-2'},{requirementCode:'REQ-2',propertyCode:'PROP-2'}],
  [{...proposalReq,id:'new-req'},{...proposalProp,id:'new-prop'},proposalSelection],
  [proposalReq,proposalProp,{requirementCode:'req-1',propertyCode:'prop-1'}]
 ]){
  assert.deepEqual(repeat(r,p,selection),{ok:false,reason:'Duplicate proposal preparation'});
 }
 const other={...proposalReq,id:'req-other',requirementCode:'REQ-OTHER'};
 assert.equal(repeat(other,proposalProp,{requirementCode:'REQ-OTHER',propertyCode:'PROP-1'}).ok,true);
});
test('unavailable or partial response prevents proposal snapshot creation',()=>{
 for(const invalid of [null,{ok:false,count:0,items:[]},{ok:true,count:2,items:[proposalReq]}]){
  assert.equal(readBrokerProposalSnapshot(invalid,responseFor([proposalProp]),proposalStart,proposalStart+1),null);
  assert.equal(readBrokerProposalSnapshot(responseFor([proposalReq]),invalid,proposalStart,proposalStart+1),null);
 }
});
