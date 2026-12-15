import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveCanonicalCrmEvidence, resolveCanonicalAssignee, revalidateCanonicalActor,
  type CanonicalCrmEvidenceReader, type CanonicalEnquiryRow, type CanonicalPropertyRow, type CanonicalProjectRow,
  type CanonicalIntakeEvidence, type CanonicalAccountRow } from '../server/crmCanonicalEvidence';
import { InventoryTab, UserRole, TLC_ENQUIRY_CONTACT_CONSENT_VERSION as version } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';

export const consentAt='2026-12-15T10:00:00.000Z';
const payload=()=>({id:'enq-1',propertyId:'p1',propertyCode:'P-1',projectId:'pr1',requesterId:'client-1',
  requesterRole:UserRole.CLIENT,status:'New',submissionChannel:'Authenticated Portal',
  contactConsent:true,contactConsentAt:consentAt,contactConsentVersion:version});
function fixture(){
  const state={
    enquiry:{id:'enq-1',propertyId:'p1',requesterId:'client-1',status:'New',payload:payload()} as CanonicalEnquiryRow,
    property:{id:'p1',propertyCode:'P-1',payload:{id:'p1',propertyCode:'P-1',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectId:'pr1'}} as CanonicalPropertyRow,
    project:{id:'pr1',payload:{id:'pr1',division:'Commercial'}} as CanonicalProjectRow,
    intake:{sourceId:'enq-1',requesterId:'client-1',channel:'Authenticated Portal',propertyId:'p1',projectId:'pr1',
      consentAt,consentVersion:version,revoked:false,authenticatedClientId:'client-1'} as CanonicalIntakeEvidence,
    account:{id:'client-1',role:UserRole.CLIENT,status:'Active',division:'External Portal'} as CanonicalAccountRow,
  };
  const reads:string[]=[];
  const reader:CanonicalCrmEvidenceReader={
    async lockEnquiry(id){reads.push('enquiry:'+id);return state.enquiry;},
    async lockProperty(id){reads.push('property:'+id);return state.property;},
    async lockProject(id){reads.push('project:'+id);return state.project;},
    async lockAccount(id){reads.push('account:'+id);return state.account;},
    async lockIntakeEvidence(id){reads.push('intake:'+id);return state.intake;},
  };
  const patch=(change:Record<string,unknown>)=>{state.enquiry.payload={...state.enquiry.payload as object,...change};};
  return {state,reads,reader,patch,resolve:()=>resolveCanonicalCrmEvidence(reader,'enq-1')};
}
test('exact canonical rows and independent intake proof establish verified client linkage',async()=>{
  const f=fixture();
  assert.deepEqual(await f.resolve(),{ok:true,identity:'verified-account',evidence:{sourceId:'enq-1',segment:'Commercial',consentVerified:true,verifiedAccountId:'client-1'}});
  assert.deepEqual(f.reads,['enquiry:enq-1','property:p1','project:pr1','intake:enq-1','account:client-1']);
});
test('invalid source IDs do not query and missing rows fail closed',async()=>{
  const f=fixture();assert.deepEqual(await resolveCanonicalCrmEvidence(f.reader,'bad/id'),{ok:false,reason:'INVALID_SOURCE'});
  assert.deepEqual(f.reads,[]);f.reader.lockEnquiry=async()=>null;
  assert.deepEqual(await f.resolve(),{ok:false,reason:'INVALID_SOURCE'});
});
test('enquiry column and payload contradictions cannot authorize source',async()=>{
  for(const patch of [{id:'other'},{requesterId:'other'},{status:'Closed'},{propertyId:'other'},{propertyId:123},{projectId:''}]){
    const f=fixture();f.patch(patch);
    assert.deepEqual(await f.resolve(),{ok:false,reason:'ROW_PAYLOAD_CONFLICT'});
  }
  const f=fixture();f.state.enquiry.payload=[];assert.deepEqual(await f.resolve(),{ok:false,reason:'ROW_PAYLOAD_CONFLICT'});
});
test('property identity code and linked project contradictions fail commercial scope',async()=>{
  for(const patch of [{id:'other'},{propertyCode:'wrong'},{portfolio:'Residential'},{tab:InventoryTab.RESIDENTIAL_RENT},{projectId:'other'}]){
    const f=fixture();f.state.property.payload={...f.state.property.payload as object,...patch};
    assert.deepEqual(await f.resolve(),{ok:false,reason:'COMMERCIAL_SCOPE_UNRESOLVED'});
  }
  const f=fixture();f.state.project.payload={id:'pr1',division:'Residential'};
  assert.deepEqual(await f.resolve(),{ok:false,reason:'COMMERCIAL_SCOPE_UNRESOLVED'});
});
test('project-only exact commercial source works; stale property does not fall back',async()=>{
  const f=fixture();f.state.enquiry.propertyId=null;f.patch({propertyId:undefined,propertyCode:undefined});f.state.intake.propertyId=null;
  assert.equal((await f.resolve()).ok,true);
  assert.equal(f.reads.includes('property:p1'),false);
  const x=fixture();x.reader.lockProperty=async()=>null;
  assert.deepEqual(await x.resolve(),{ok:false,reason:'COMMERCIAL_SCOPE_UNRESOLVED'});
});
test('consent must have exact supported version and canonical UTC time',async()=>{
  for(const patch of [{contactConsent:false},{contactConsentVersion:'old'},{contactConsentAt:'2026-02-30T10:00:00.000Z'},{contactConsentAt:'2026-12-15'}]){
    const f=fixture();f.patch(patch);assert.deepEqual(await f.resolve(),{ok:false,reason:'CONSENT_UNVERIFIED'});
  }
});
test('independent provenance must exist and match source, requester, references and consent',async()=>{
  const missing=fixture();missing.reader.lockIntakeEvidence=async()=>null;
  assert.deepEqual(await missing.resolve(),{ok:false,reason:'PROVENANCE_UNVERIFIED'});
  for(const patch of [{sourceId:'other'},{requesterId:'other'},{propertyId:null},{projectId:'other'},{consentAt:'2026-12-15T09:00:00.000Z'},{consentVersion:'old'},{channel:'Public Share Link'}]){
    const f=fixture();Object.assign(f.state.intake,patch);assert.deepEqual(await f.resolve(),{ok:false,reason:'PROVENANCE_UNVERIFIED'});
  }
});
test('revoked consent and revoked verified client account deny source',async()=>{
  const f=fixture();f.state.intake.revoked=true;
  assert.deepEqual(await f.resolve(),{ok:false,reason:'CONSENT_UNVERIFIED'});
  const a=fixture();a.state.account.status='Suspended';
  assert.deepEqual(await a.resolve(),{ok:false,reason:'IDENTITY_REVOKED'});
  const b=fixture();b.state.account.role=UserRole.BROKER;
  assert.deepEqual(await b.resolve(),{ok:false,reason:'IDENTITY_REVOKED'});
});
test('legacy missing channel and unconfirmed authenticated client do not infer identity',async()=>{
  const f=fixture();f.patch({submissionChannel:undefined});
  const d=await f.resolve();assert.ok(d.ok);assert.equal(d.evidence.verifiedAccountId,null);
  const a=fixture();a.state.intake.authenticatedClientId=null;
  const x=await a.resolve();assert.ok(x.ok);assert.equal(x.evidence.verifiedAccountId,null);
});
test('public and referral sources never acquire client identity',async()=>{
  for(const requesterId of ['PUBLIC-WEB','REF:broker1']){
    const f=fixture();f.state.enquiry.requesterId=requesterId;f.patch({requesterId,requesterRole:UserRole.GUEST,submissionChannel:'Public Share Link'});
    Object.assign(f.state.intake,{requesterId,channel:'Public Share Link',authenticatedClientId:null});
    const d=await f.resolve();assert.ok(d.ok);assert.equal(d.evidence.verifiedAccountId,null);assert.equal(f.reads.some(x=>x.startsWith('account:')),false);
    f.state.intake.authenticatedClientId='client-1';assert.deepEqual(await f.resolve(),{ok:false,reason:'PROVENANCE_UNVERIFIED'});
  }
});
test('employee eligibility requires exact active commercial staff evidence',async()=>{
  const f=fixture();f.state.account={id:'staff-1',role:UserRole.SALES_EXECUTIVE,status:'Active',division:'Commercial'};
  assert.equal(await resolveCanonicalAssignee(f.reader,'staff-1'),true);
  for(const patch of [{id:'other'},{status:'Suspended'},{role:UserRole.READ_ONLY},{role:UserRole.BROKER},{division:null},{division:'Residential'}]){
    const x=fixture();x.state.account={...f.state.account,...patch} as CanonicalAccountRow;
    assert.equal(await resolveCanonicalAssignee(x.reader,'staff-1'),false);
  }
});
test('actor revalidation denies changed persisted authority and absent principal',async()=>{
  const f=fixture();const principal:AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',
    name:'Synthetic',email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
  f.state.account={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial'};
  assert.equal(await revalidateCanonicalActor(f.reader,principal),true);
  f.state.account.status='Suspended';assert.equal(await revalidateCanonicalActor(f.reader,principal),false);
  f.state.account.status='Active';f.state.account.role=UserRole.SALES_EXECUTIVE;
  assert.equal(await revalidateCanonicalActor(f.reader,principal),false);
  assert.equal(await revalidateCanonicalActor(f.reader,null),false);
});
