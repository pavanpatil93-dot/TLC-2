import test from 'node:test';
import assert from 'node:assert/strict';
import {canManageProposals,readProposalCandidate,readProposalReceipt,readProposalHistory,createProposalWorkflow} from '../src/utils/brokerProposalClient.ts';
const now=1797350000000,id='00000000-0000-4000-8000-000000000001',op='00000000-0000-4000-8000-000000000002',eventId='00000000-0000-4000-8000-000000000003';
const candidate={requirementId:'req-a',propertyId:'prop-a',requirementCode:'REQ-1',propertyCode:'PROP-1',requirementVersion:7,propertyVersion:9,observedAt:now-100,expiresAt:now+1000};
const receipt={proposalId:id,status:'Prepared for review',createdAt:new Date(now).toISOString()};
const event={id:eventId,proposalId:id,revision:2,previousRevision:1,fromStatus:'Prepared for review',status:'Reviewed',occurredAt:receipt.createdAt};
const initialHistory={ok:true,proposal:{id,revision:1,status:'Prepared for review'},events:[]};
const reviewedHistory={ok:true,proposal:{id,revision:2,status:'Reviewed'},events:[event]};
const reply=(data,status=200)=>({status,data});
const ok=reply({ok:true,receipt});
function fixture(responses=[]){
 let time=now,scope=true,ids=0;
 const calls=[];
 const workflow=createProposalWorkflow({transport:async req=>{calls.push(req);const response=responses.shift();if(response instanceof Error)throw response;return typeof response==='function'?response(req):response;},isCurrentScope:()=>scope,newOperationId:()=>{ids++;return op;},now:()=>time,timeoutMs:30});
 return {workflow,calls,advance(n){time+=n;},revoke(){scope=false;},idCount:()=>ids};
}
test('scope only permits active authenticated commercial management staff',()=>{
 const s={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',authenticated:true,staff:true,adminPortal:true};
 assert.equal(canManageProposals(s),true);
 for(const patch of [{role:'Broker'},{division:'Residential'},{status:'Suspended'},{authenticated:false},{staff:false},{adminPortal:false}])assert.equal(canManageProposals({...s,...patch}),false);
});
test('candidate codec requires explicit unexpired integer authoritative versions',()=>{
 assert.deepEqual(readProposalCandidate(candidate,now),candidate);
 for(const patch of [{requirementVersion:undefined},{propertyVersion:0},{propertyVersion:1.5},{expiresAt:now},{observedAt:now+1},{expiresAt:now+200000},{propertyId:'../x'},{ownerPhone:'private'}])assert.equal(readProposalCandidate({...candidate,...patch},now),null);
});
test('strict receipt and history codecs reject private extras, wrong identity and broken revision chains',()=>{
 assert.deepEqual(readProposalReceipt(ok.data),receipt);assert.equal(readProposalReceipt({ok:true,receipt:{...receipt,actorId:'private'}}),null);
 assert.equal(readProposalReceipt({ok:true,receipt:{...receipt,status:'Reviewed'}}),null);
 assert.deepEqual(readProposalHistory(reviewedHistory,id),{proposal:reviewedHistory.proposal,events:[event]});
 for(const v of [{...reviewedHistory,events:[]},{...reviewedHistory,events:[{...event,previousRevision:2}]},{...reviewedHistory,events:[{...event,crmSourceId:'private'}]},{...reviewedHistory,proposal:{...reviewedHistory.proposal,id:op}}])assert.equal(readProposalHistory(v,id),null);
});
test('creation sends only five authoritative command fields; historical receipt is not current state',async()=>{
 const f=fixture([ok]);await f.workflow.create(candidate);
 assert.equal(f.workflow.getState().phase,'receipt');assert.equal(f.workflow.getState().history,null);
 assert.deepEqual(JSON.parse(f.calls[0].body),{operationId:op,requirementId:'req-a',propertyId:'prop-a',expectedRequirementVersion:7,expectedPropertyVersion:9});
 await f.workflow.transition('Reviewed');assert.equal(f.calls.length,1);
});
test('missing or expired candidate makes no request and creates no operation ID',async()=>{
 const f=fixture();f.advance(1001);await f.workflow.create(candidate);assert.equal(f.workflow.getState().phase,'blocked');assert.equal(f.calls.length,0);assert.equal(f.idCount(),0);
});
test('lost response retains identical command; no automatic retry or replacement operation',async()=>{
 const f=fixture([Error('network lost'),ok]);await f.workflow.create(candidate);assert.equal(f.workflow.getState().phase,'uncertain');
 f.workflow.reset();await f.workflow.create(candidate);await f.workflow.load(id);assert.equal(f.calls.length,1);
 await f.workflow.retry();assert.equal(f.calls[0].body,f.calls[1].body);assert.equal(f.idCount(),1);assert.equal(f.workflow.getState().phase,'receipt');
});
test('malformed success and 401 after a lost response preserve retry command',async()=>{
 const f=fixture([reply({ok:true,receipt:{...receipt,private:'bad'}}),reply({ok:false,code:'UNAUTHORIZED'},401),ok]);
 await f.workflow.create(candidate);await f.workflow.retry();assert.equal(f.workflow.getState().phase,'uncertain');await f.workflow.retry();
 assert.equal(f.workflow.getState().phase,'receipt');assert.equal(new Set(f.calls.map(x=>x.body)).size,1);
});
test('known conflict holds creation without automatic retry; explicit reset needed',async()=>{
 const f=fixture([reply({ok:false,code:'STALE_EVIDENCE'},409)]);await f.workflow.create(candidate);await f.workflow.retry();await f.workflow.create(candidate);
 assert.equal(f.calls.length,1);assert.equal(f.workflow.getState().phase,'blocked');f.workflow.reset();assert.equal(f.workflow.getState().phase,'idle');
});
test('synchronous in-flight guard prevents double creation and load during submission',async()=>{
 let complete;const f=fixture([()=>new Promise(resolve=>{complete=resolve;})]);
 const first=f.workflow.create(candidate);await f.workflow.create(candidate);await f.workflow.load(id);assert.equal(f.calls.length,1);complete(ok);await first;
 assert.equal(f.workflow.getState().phase,'receipt');
});
test('load then review sends exact revision; committed transition requires new read',async()=>{
 const f=fixture([reply(initialHistory),reply({ok:true,event}),reply(reviewedHistory)]);
 await f.workflow.load(id);assert.equal(f.workflow.getState().phase,'ready');
 await f.workflow.transition('Reviewed');assert.equal(f.workflow.getState().phase,'refresh-required');
 assert.deepEqual(JSON.parse(f.calls[1].body),{status:'Reviewed',expectedRevision:1});
 await f.workflow.transition('Withdrawn');assert.equal(f.calls.length,2);
 await f.workflow.load(id);assert.equal(f.workflow.getState().history.proposal.status,'Reviewed');
});
test('expired history and invalid transition never send PATCH',async()=>{
 const f=fixture([reply(reviewedHistory)]);await f.workflow.load(id);await f.workflow.transition('Rejected');assert.equal(f.calls.length,1);
 f.advance(120000);await f.workflow.transition('Withdrawn');assert.equal(f.calls.length,1);assert.equal(f.workflow.getState().phase,'refresh-required');
});
test('lost transition response hides stale history and requires GET, never automatic PATCH',async()=>{
 const f=fixture([reply(initialHistory),Error('network'),reply(reviewedHistory)]);await f.workflow.load(id);await f.workflow.transition('Reviewed');
 assert.equal(f.workflow.getState().history,null);await f.workflow.transition('Reviewed');await f.workflow.retry();assert.equal(f.calls.length,2);
 await f.workflow.load(id);assert.equal(f.workflow.getState().history.proposal.revision,2);
});
test('scope revocation or disposal suppresses late private results and further requests',async()=>{
 let complete;const f=fixture([()=>new Promise(resolve=>{complete=resolve;})]);const p=f.workflow.load(id);f.revoke();f.workflow.dispose();complete(reply(reviewedHistory));await p;
 assert.equal(f.workflow.getState().history,null);await f.workflow.create(candidate);assert.equal(f.calls.length,1);
});
test('timeout aborts request, preserves same operation for explicit retry',async()=>{
 const f=fixture([()=>new Promise(()=>{}),ok]);await f.workflow.create(candidate);assert.equal(f.calls[0].signal.aborted,true);
 assert.equal(f.workflow.getState().phase,'uncertain');await f.workflow.retry();assert.equal(f.calls[0].body,f.calls[1].body);
});

test('verified selection GET supplies exact matching authoritative candidate; mismatched pair rejected',async()=>{
 const f=fixture([reply({ok:true,candidate:{...candidate,propertyId:'other'}}),reply({ok:true,candidate})]);
 await f.workflow.select('req-a','prop-a');assert.equal(f.workflow.getState().selection,null);
 await f.workflow.select('req-a','prop-a');assert.deepEqual(f.workflow.getState().selection,candidate);
 assert.equal(f.calls[0].path,'/proposal-candidates/req-a/prop-a');assert.equal(f.calls[0].method,'GET');
});
test('lost response recovery reads original operation without repeating write',async()=>{
 const f=fixture([Error('network lost'),ok]);await f.workflow.create(candidate);
 assert.equal(f.workflow.getState().operationId,op);await f.workflow.recover(id);assert.equal(f.calls.length,1);
 await f.workflow.recover(op);assert.equal(f.calls[1].method,'GET');assert.equal(f.calls[1].path,'/proposal-operations/'+op);
 assert.equal(f.workflow.getState().phase,'receipt');assert.equal(f.workflow.getState().retryAvailable,false);
});
test('missing receipt is inconclusive; original retry remains available',async()=>{
 const f=fixture([Error('network'),reply({ok:false,code:'NOT_FOUND'},404),ok]);
 await f.workflow.create(candidate);await f.workflow.recover(op);assert.equal(f.workflow.getState().phase,'uncertain');
 f.workflow.reset();await f.workflow.create(candidate);assert.equal(f.calls.length,2);
 await f.workflow.retry();assert.equal(f.calls[0].body,f.calls[2].body);
});
test('new session can recover known operation ID but cannot blindly recreate unknown operation',async()=>{
 const f=fixture([reply({ok:false,code:'NOT_FOUND'},404),ok]);await f.workflow.recover(op);
 assert.equal(f.workflow.getState().retryAvailable,false);await f.workflow.retry();await f.workflow.create(candidate);assert.equal(f.calls.length,1);
 await f.workflow.recover(op);assert.equal(f.workflow.getState().phase,'receipt');
});
