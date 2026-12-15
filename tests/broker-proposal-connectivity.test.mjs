import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountBoundProposalTransport,readProposalPair,candidatePath,readSelectedCandidate} from '../src/utils/brokerProposalConnectivity.ts';
const scope={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',authenticated:true,staff:true,adminPortal:true};
const session={scope,sessionKey:'login-1',accessToken:'synthetic-token'};
const pair={requirementId:'req-a',propertyId:'prop-a'};
const signal=new AbortController().signal;
function fixture(request){
 let current=session;const calls=[];
 const transport=createAccountBoundProposalTransport({prefix:'/api/broker-proposals',accountId:scope.id,sessionKey:session.sessionKey,readSession:()=>current,
  request:async(...args)=>{calls.push(args);return request?request(...args):new Response(JSON.stringify({ok:true}),{status:200});}});
 return {transport,calls,change(v){current=v;}};
}
test('pair codec and candidate path reject extra fields and path traversal',()=>{
 assert.deepEqual(readProposalPair(pair),pair);assert.equal(candidatePath(pair),'/proposal-candidates/req-a/prop-a');
 for(const p of [{...pair,version:1},{...pair,propertyId:'../x'},{...pair,requirementId:'a?b'}])assert.equal(readProposalPair(p),null);
});
test('selection decoder binds exact pair and fresh server-issued versions',()=>{
 const now=Date.now(),c={...pair,requirementCode:'REQ-1',propertyCode:'PROP-1',requirementVersion:7,propertyVersion:9,observedAt:now-1,expiresAt:now+1000};
 assert.deepEqual(readSelectedCandidate({ok:true,candidate:c},pair,now),c);
 assert.equal(readSelectedCandidate({ok:true,candidate:{...c,propertyId:'other'}},pair,now),null);
});
test('account-bound request uses explicit bearer token, no cookies, redirects, caching or auto renewal',async()=>{
 const f=fixture();await f.transport({method:'POST',path:'/proposals',body:'{}',signal});const [url,init]=f.calls[0];
 assert.equal(url,'/api/broker-proposals/proposals');assert.equal(init.headers.Authorization,'Bearer synthetic-token');
 assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.equal(f.calls.length,1);
});
test('cross-account, new login generation and suspended role block dispatch',async()=>{
 const f=fixture();for(const s of [{...session,scope:{...scope,id:'staff-b'}},{...session,sessionKey:'login-2'},{...session,scope:{...scope,status:'Suspended'}},null]){
  f.change(s);await assert.rejects(f.transport({method:'GET',path:candidatePath(pair),signal}));
 }assert.equal(f.calls.length,0);
});
test('session change during response prevents private data delivery',async()=>{
 let finish;const f=fixture(()=>new Promise(resolve=>{finish=resolve;}));const pending=f.transport({method:'GET',path:candidatePath(pair),signal});
 f.change({...session,sessionKey:'login-2'});finish(new Response('{"ok":true}'));await assert.rejects(pending,/session changed/);
});
test('transport rejects unapproved paths and method combinations',async()=>{
 const f=fixture();for(const req of [{method:'GET',path:'//evil.test/x'},{method:'GET',path:'/proposals/../x'},{method:'GET',path:'/proposal-candidates/req-a/prop-a?q=1'},{method:'POST',path:'/proposal-operations/00000000-0000-4000-8000-000000000001',body:'{}'}]){
  await assert.rejects(f.transport({...req,signal}));
 }assert.equal(f.calls.length,0);
});
