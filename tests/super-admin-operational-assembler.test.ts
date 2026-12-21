import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleOperationalSources, OperationalReadError, type OperationalSourceReader, type CanonicalFollowUp, type CanonicalVisit, type CanonicalNegotiation, type CanonicalReceivable } from '../server/superAdminOperationalAssembler.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import { UserRole, InventoryTab, ArchiveStatus, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const now=new Date('2026-12-15T19:00:00Z'), observedAt='2026-12-15T18:00:00Z', date='2026-12-16';
const principal:AuthenticatedPrincipal={id:'admin-uuid',email:'private@example.invalid',name:'PRIVATE_NAME',phone:'PRIVATE_PHONE',
  role:UserRole.SUPER_ADMIN,status:'Active',division:'All Businesses',authProvider:'staff',tokenVerified:true};
type Scope=Parameters<NonNullable<OperationalSourceReader['readInventory']>>[0];
function envelope<T,K extends 'inventory'|'follow-up'|'visit'|'negotiation'|'receivable'>(scope:Scope,source:K,records:T[]){
  return {state:'complete' as const,source,authority:'canonical-repository' as const,scope,observedAt,records};
}
const ev=(recordId:string,version=1)=>({recordId,version,evidenceId:'evidence-'+recordId});
const follow:CanonicalFollowUp={id:'task-a',segment:'Commercial',status:'Contacted',nextFollowUp:date,taskState:'Open',taskVersion:1,taskEvidence:ev('task-a')};
const visit:CanonicalVisit={id:'visit-a',segment:'Commercial',status:'Confirmed',scheduledDate:date,scheduleVersion:2,
  confirmation:{...ev('visit-a',2),kind:'confirmed-appointment',confirmedAt:observedAt}};
const negotiation:CanonicalNegotiation={id:'neg-a',segment:'Commercial',status:'Active',nextActionDate:date,negotiationVersion:1,negotiationEvidence:ev('neg-a')};
const invoice:CanonicalReceivable={id:'invoice-a',segment:'Commercial',state:'Open',currency:'INR',evidence:'reconciled-ledger',
  billedPaise:100000,receivedPaise:20000,creditedPaise:10000,dueDate:date,ledgerVersion:3,
  reconciliation:{...ev('invoice-a',3),kind:'invoice-reconciliation',reconciledAt:observedAt}};
const property={id:'property-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  projectName:'Tower',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.NOT_CONFIRMED,
  verificationStatus:VerificationStatus.PENDING,approvalStatus:'Pending Review',ownerPhone:'PRIVATE_OWNER'} as PropertyItem;
const empty=():OperationalSourceReader=>({
  readInventory:async s=>envelope(s,'inventory',[]),
  readFollowUps:async s=>envelope(s,'follow-up',[]),
  readVisits:async s=>envelope(s,'visit',[]),
  readNegotiations:async s=>envelope(s,'negotiation',[]),
  readReceivables:async s=>envelope(s,'receivable',[]),
});
const run=(reader:OperationalSourceReader,p:AuthenticatedPrincipal=principal)=>assembleOperationalSources(reader,p,{now});
async function daily(reader:OperationalSourceReader,p:AuthenticatedPrincipal=principal){
  const r=await run(reader,p);assert.notEqual(r.daily.state,'unavailable');
  if(r.daily.state==='unavailable')throw Error(r.daily.reason);return r.daily;
}
test('denied principals are rejected before any repository access',async()=>{
  let calls=0;const reader={readInventory:async(s:Scope)=>{calls++;return envelope(s,'inventory',[]);}};
  for(const p of [null,{...principal,status:'Pending Approval'},{...principal,status:'Suspended'},
    {...principal,division:'Residential'},{...principal,role:UserRole.READ_ONLY},{...principal,role:UserRole.BROKER},
    {...principal,role:UserRole.SALES_EXECUTIVE},{...principal,id:'PUBLIC-WEB'},{...principal,tokenVerified:false}]){
    await assert.rejects(assembleOperationalSources(reader,p as AuthenticatedPrincipal|null,{now}),e=>e instanceof OperationalReadError&&e.code==='FORBIDDEN');
  }
  assert.equal(calls,0);
});
test('all readers receive exact immutable actor scope; IST day comes from trusted clock',async()=>{
  let calls=0;
  const scope=(s:Scope)=>{calls++;assert.deepEqual(s,{actorId:principal.id,segment:'Commercial',coverage:'commercial-management'});assert.equal(Object.isFrozen(s),true);};
  const r=await daily({
    readInventory:async s=>{scope(s);return envelope(s,'inventory',[property]);},
    readFollowUps:async s=>{scope(s);return envelope(s,'follow-up',[follow]);},
    readVisits:async s=>{scope(s);return envelope(s,'visit',[visit]);},
    readNegotiations:async s=>{scope(s);return envelope(s,'negotiation',[negotiation]);},
    readReceivables:async s=>{scope(s);return envelope(s,'receivable',[invoice]);},
  });
  assert.equal(calls,5);assert.equal(r.asOfDate,date);assert.equal(r.state,'ready');
  assert.equal(r.actions.length,5);assert.equal(r.receivables.outstandingPaise,70000);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|evidence-invoice|admin-uuid/);
});
test('commercial manager may read operational sections but never calls finance reader',async()=>{
  let calls=0;const r=await run({...empty(),readReceivables:async s=>{calls++;return envelope(s,'receivable',[invoice]);}},
    {...principal,role:UserRole.COMMERCIAL_MANAGER,division:'Commercial'});
  assert.equal(calls,0);assert.equal(r.financialAccess,'restricted');
  assert.equal(r.daily.receivables?.outstandingPaise,null);
});
test('ordinary Admin never reads dashboard financial sources',async()=>{
  let calls=0;const r=await run({...empty(),readReceivables:async s=>{calls++;return envelope(s,'receivable',[invoice]);}},
    {...principal,role:UserRole.ADMIN});
  assert.equal(calls,0);assert.equal(r.financialAccess,'restricted');
  assert.equal(r.daily.receivables?.outstandingPaise,null);
});
test('complete empty canonical sources remain real zeros',async()=>{
  const r=await daily(empty());assert.equal(r.state,'ready');assert.deepEqual(r.actions,[]);
  assert.equal(r.receivables.outstandingPaise,0);
});
test('missing reader, rejected read and partial read are isolated without leaking error text',async()=>{
  const r=await daily({readFollowUps:async s=>envelope(s,'follow-up',[follow]),
    readVisits:async()=>{throw Error('PRIVATE_DB_ERROR');},readNegotiations:async()=>({state:'partial',reason:'incomplete-scope'})});
  assert.equal(r.state,'partial');assert.equal(r.sections.verification.actionCount,null);
  assert.equal(r.sections['site-visit'].actionCount,null);assert.equal(r.sections.negotiation.actionCount,null);
  assert.equal(r.sections['follow-up'].actionCount,1);assert.equal(r.receivables.outstandingPaise,null);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_DB_ERROR/);
});
test('wrong actor, authority, source kind and mixed commercial scope invalidate only that source',async()=>{
  for(const mutate of [
    (s:Scope)=>({...envelope(s,'follow-up',[follow]),scope:{...s,actorId:'other'}}),
    (s:Scope)=>({...envelope(s,'follow-up',[follow]),authority:'local-seed'}),
    (s:Scope)=>({...envelope(s,'follow-up',[follow]),source:'visit'}),
    (s:Scope)=>envelope(s,'follow-up',[{...follow,segment:'Residential'}]),
  ]){
    const reader={...empty(),readFollowUps:async(s:Scope)=>mutate(s)} as OperationalSourceReader;
    const r=await daily(reader);assert.equal(r.sections['follow-up'].actionCount,null);
    assert.equal(r.sections.verification.actionCount,0);
  }
});
test('stale, future and timezone-less source observations cannot certify current counts',async()=>{
  for(const stamp of ['2026-12-14T18:59:59Z','2026-12-15T19:00:01Z','2026-12-15T18:00:00']){
    const r=await daily({...empty(),readFollowUps:async s=>({...envelope(s,'follow-up',[follow]),observedAt:stamp})});
    assert.equal(r.sections['follow-up'].actionCount,null);
  }
});
test('follow-up and negotiation evidence must bind exact canonical record ID',async()=>{
  const r=await daily({...empty(),readFollowUps:async s=>envelope(s,'follow-up',[{...follow,taskEvidence:ev('other')}]),
    readNegotiations:async s=>envelope(s,'negotiation',[{...negotiation,negotiationEvidence:ev('neg-a',2)}])});
  assert.equal(r.sections['follow-up'].actionCount,null);assert.equal(r.sections.negotiation.actionCount,null);
});
test('preferred visit without current confirmation evidence cannot become confirmed',async()=>{
  for(const confirmation of [undefined,{...visit.confirmation!,version:1},{...visit.confirmation!,recordId:'other'},
    {...visit.confirmation!,confirmedAt:'2026-12-15T18:00:01Z'}]){
    const r=await daily({...empty(),readVisits:async s=>envelope(s,'visit',[{...visit,confirmation}])});
    assert.equal(r.sections['site-visit'].actionCount,null);assert.equal(r.actions.length,0);
  }
  const requested=await daily({...empty(),readVisits:async s=>envelope(s,'visit',[{...visit,status:'Requested',confirmation:undefined}])});
  assert.equal(requested.sections['site-visit'].actionCount,0);
});
test('reconciliation must bind invoice identity and current ledger version',async()=>{
  for(const reconciliation of [undefined,{...invoice.reconciliation!,version:2},{...invoice.reconciliation!,recordId:'other'}]){
    const r=await daily({...empty(),readReceivables:async s=>envelope(s,'receivable',[{...invoice,reconciliation}])});
    assert.equal(r.sections.receivable.actionCount,null);assert.equal(r.receivables.outstandingPaise,null);
  }
  const r=await daily({...empty(),readReceivables:async s=>envelope(s,'receivable',[{...invoice,evidence:'unconfirmed',reconciliation:undefined}])});
  assert.equal(r.receivables.outstandingPaise,null);assert.equal(r.actions[0].reason,'receivable-evidence-review');
});
test('duplicate canonical rows fail closed through existing action and metrics engines',async()=>{
  const r=await daily({...empty(),readFollowUps:async s=>envelope(s,'follow-up',[follow,follow]),
    readInventory:async s=>envelope(s,'inventory',[property,property])});
  assert.equal(r.sections['follow-up'].actionCount,null);assert.equal(r.sections.verification.actionCount,null);
});
test('invalid server clock and policy options fail before reads',async()=>{
  let calls=0;const reader={readInventory:async(s:Scope)=>{calls++;return envelope(s,'inventory',[]);}};
  for(const opts of [{now:new Date(NaN)},{now,maxAgeMs:0},{now,horizonDays:91},{now,staleAfterDays:0}]){
    await assert.rejects(assembleOperationalSources(reader,principal,opts),e=>e instanceof OperationalReadError&&e.code==='INVALID_CLOCK');
  }
  assert.equal(calls,0);
});

test('completed and cancelled canonical tasks do not become open follow-up actions',async()=>{
  const completed={...follow,id:'done',taskState:'Completed' as const,taskEvidence:ev('done')};
  const cancelled={...follow,id:'cancelled',taskState:'Cancelled' as const,taskEvidence:ev('cancelled')};
  const r=await daily({...empty(),readFollowUps:async s=>envelope(s,'follow-up',[completed,cancelled,follow])});
  assert.deepEqual(r.actions.map(a=>a.recordId),[follow.id]);
  const stale=await daily({...empty(),readFollowUps:async s=>envelope(s,'follow-up',[{...follow,taskVersion:2}])});
  assert.equal(stale.sections['follow-up'].actionCount,null);
});
