import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyOperationalActions, type DailyActionInput, type OperationalSource, type FollowUpLead, type ScheduledVisit, type NegotiationRecord, type ReceivableRecord } from '../server/superAdminDailyActions.js';
import { buildOperationalInventoryReport } from '../server/superAdminInventoryMetrics.js';
import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const date='2026-12-15', observedAt='2026-12-15T10:00:00Z';
const complete=<T>(records:T[]):OperationalSource<T>=>({state:'complete',observedAt,records});
const empty=():DailyActionInput=>({
  inventory:buildOperationalInventoryReport({state:'complete',records:[],observedAt},date),
  followUps:complete([]),visits:complete([]),negotiations:complete([]),receivables:complete([])
});
const lead=(id:string,patch:Partial<FollowUpLead>={}):FollowUpLead=>({id,segment:'Commercial',status:'Contacted',nextFollowUp:date,...patch});
const visit=(id:string,patch:Partial<ScheduledVisit>={}):ScheduledVisit=>({id,segment:'Commercial',status:'Confirmed',scheduledDate:date,...patch});
const negotiation=(id:string,patch:Partial<NegotiationRecord>={}):NegotiationRecord=>({id,segment:'Commercial',status:'Active',nextActionDate:date,...patch});
const invoice=(id:string,patch:Partial<ReceivableRecord>={}):ReceivableRecord=>({id,segment:'Commercial',state:'Open',currency:'INR',evidence:'reconciled-ledger',billedPaise:100000,receivedPaise:20000,creditedPaise:10000,dueDate:date,...patch});
function run(patch:Partial<DailyActionInput>={},horizon=7){
  const r=buildDailyOperationalActions({...empty(),...patch},date,horizon);
  assert.notEqual(r.state,'unavailable');if(r.state==='unavailable')throw Error(r.reason);return r;
}
test('complete empty sources yield genuine zero and no actions',()=>{
  const r=run();assert.equal(r.state,'ready');assert.deepEqual(r.actions,[]);
  assert.equal(r.receivables.outstandingPaise,0);
  for(const s of Object.values(r.sections))assert.equal(s.actionCount,0);
});
test('partial source does not become zero; independent complete actions survive',()=>{
  const r=run({receivables:{state:'partial',reason:'incomplete-scope'},followUps:complete([lead('due')])});
  assert.equal(r.state,'partial');assert.equal(r.sections.receivable.actionCount,null);
  assert.equal(r.receivables.outstandingPaise,null);assert.equal(r.actions.length,1);
});
test('commercial overdue and today follow-ups; exclude closed, future and residential',()=>{
  const r=run({followUps:complete([lead('old',{nextFollowUp:'2026-12-14'}),lead('today'),lead('future',{nextFollowUp:'2026-12-16'}),
    lead('closed',{status:'Closed Won'}),lead('lost',{status:'Closed Lost'}),lead('res',{segment:'Residential'}),lead('missing',{nextFollowUp:undefined})])});
  assert.deepEqual(r.actions.map(a=>a.reason),['follow-up-overdue','follow-up-today','follow-up-date-review']);
});
test('site visits need confirmed schedule; horizon inclusive, past visit needs review not completion',()=>{
  const r=run({visits:complete([visit('past',{scheduledDate:'2026-12-14'}),visit('today'),visit('edge',{scheduledDate:'2026-12-22'}),
    visit('later',{scheduledDate:'2026-12-23'}),visit('request',{status:'Requested'}),visit('done',{status:'Completed'}),
    visit('cancel',{status:'Cancelled'}),visit('bad',{scheduledDate:'2026-02-30'})])});
  assert.deepEqual(r.actions.map(a=>a.reason),['visit-overdue-review','visit-today','visit-date-review','visit-upcoming']);
});
test('active negotiations remain visible; closed and cancelled excluded',()=>{
  const r=run({negotiations:complete([negotiation('old',{nextActionDate:'2026-12-14'}),negotiation('today'),
    negotiation('future',{nextActionDate:'2027-01-01'}),negotiation('missing',{nextActionDate:undefined}),
    negotiation('closed',{status:'Closed'}),negotiation('cancel',{status:'Cancelled'})])});
  assert.deepEqual(r.actions.map(a=>a.reason),['negotiation-overdue','negotiation-today','negotiation-review','negotiation-review']);
});
test('ledger balance subtracts receipts and credits, includes future invoices in totals not action horizon',()=>{
  const r=run({receivables:complete([invoice('overdue',{dueDate:'2026-12-14'}),invoice('future',{dueDate:'2027-01-01'}),
    invoice('settled',{state:'Settled',billedPaise:100,receivedPaise:100,creditedPaise:0}),invoice('void',{state:'Void'})])});
  assert.equal(r.receivables.outstandingPaise,140000);assert.equal(r.receivables.overduePaise,70000);
  assert.equal(r.actions.length,1);assert.equal(r.actions[0].outstandingPaise,70000);
});
test('unreconciled, disputed, invalid and inconsistent settled amounts withhold totals',()=>{
  for(const patch of [{evidence:'unconfirmed'},{state:'Disputed'},{receivedPaise:200000},
    {billedPaise:1.5},{state:'Settled'}] as Partial<ReceivableRecord>[]){
    const r=run({receivables:complete([invoice('valid'),invoice('bad',patch)])});
    assert.equal(r.state,'partial');assert.equal(r.receivables.outstandingPaise,null);
    assert.equal(r.actions.find(a=>a.recordId==='bad')?.outstandingPaise,undefined);
  }
});
test('missing due date creates financial review rather than inventing overdue; overflow withholds totals',()=>{
  const r=run({receivables:complete([invoice('missing',{dueDate:undefined})])});
  assert.equal(r.receivables.overduePaise,null);assert.equal(r.actions[0].reason,'receivable-date-review');
  const big={billedPaise:Number.MAX_SAFE_INTEGER,receivedPaise:0,creditedPaise:0};
  assert.equal(run({receivables:complete([invoice('a',big),invoice('b',big)])}).receivables.outstandingPaise,null);
});
test('duplicate canonical IDs invalidate only their source; same ID across distinct entities remains separate',()=>{
  const r=run({followUps:complete([lead('duplicate'),lead('duplicate')]),visits:complete([visit('duplicate')])});
  assert.equal(r.sections['follow-up'].state,'unavailable');assert.deepEqual(r.actions.map(a=>a.key),['site-visit:duplicate']);
  const distinct=run({followUps:complete([lead('x')]),visits:complete([visit('x')])});
  assert.equal(new Set(distinct.actions.map(a=>a.key)).size,2);
});
test('inventory queue integrates existing canonical review reasons and omits private fields',()=>{
  const p={id:'unit-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
    projectName:'Tower',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.NOT_CONFIRMED,
    verificationStatus:VerificationStatus.PENDING,approvalStatus:'Pending Review',sourceMissingFromMasterSheet:true,
    ownerPhone:'PRIVATE_CONTACT',unitNumber:'PRIVATE_UNIT'} as PropertyItem;
  const inventory=buildOperationalInventoryReport({state:'complete',records:[p],observedAt},date);
  const r=run({inventory,followUps:complete([lead('today')])});
  assert.equal(r.actions[0].key,'verification:unit-a');assert.equal(r.actions[0].priority,1);
  assert.equal(r.actions[0].inventoryReasons?.length,4);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);
});
test('invalid business date, invalid IDs and mismatched inventory business date fail closed',()=>{
  assert.equal(buildDailyOperationalActions(empty(),'2026-02-30').state,'unavailable');
  assert.equal(buildDailyOperationalActions(empty(),date,-1).state,'unavailable');
  const r=run({followUps:complete([lead('bad',{id:undefined as unknown as string})])});
  assert.equal(r.sections['follow-up'].state,'unavailable');
  const inventory=buildOperationalInventoryReport({state:'complete',records:[],observedAt},'2026-12-14');
  assert.equal(run({inventory}).sections.verification.state,'unavailable');
});
test('stable priority order is independent of input row order and retains no extra payload',()=>{
  const rows=[{...lead('z',{nextFollowUp:'2026-12-14'}),phone:'PRIVATE_PHONE'},lead('a',{nextFollowUp:'2026-12-13'}),lead('b')];
  const a=run({followUps:complete(rows)}),b=run({followUps:complete([...rows].reverse())});
  assert.deepEqual(a.actions,b.actions);assert.deepEqual(a.actions.map(x=>x.recordId),['a','z','b']);
  assert.doesNotMatch(JSON.stringify(a),/PRIVATE_/);
});
