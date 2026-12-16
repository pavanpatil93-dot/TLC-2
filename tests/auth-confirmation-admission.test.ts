import { once } from 'node:events';
import { createEmailConfirmationHarness } from '../server/authConfirmationHttp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuardedConfirmation, type ConfirmationAdmissionRepository, type Admission, type ConfirmationReceipt } from '../server/authConfirmationAdmission.js';
import { prepareEmailConfirmation } from '../src/lib/emailConfirmationFlow.js';
const tokenHash='synthetic_hash_1234567890';
const command={tokenHash,type:'email'};
const hmacKey='fixture-only-key-0123456789abcdef0123456789';
function fixture(){
  const claims=new Map<string,{claimId:string;outcome?:ConfirmationReceipt}>();
  const buckets=new Map<string,{count:number;until:number}>();
  let now=1000,queue:Promise<unknown>=Promise.resolve();
  let failAdmit=false,failComplete=false;
  const atomic=<T>(fn:()=>T):Promise<T>=>{const next=queue.then(fn);queue=next.catch(()=>{});return next;};
  const repo:ConfirmationAdmissionRepository={
    admit(input){return atomic<Admission>(()=>{
      if(failAdmit)throw Error('private repository failure');
      let bucket=buckets.get(input.clientDigest);
      if(!bucket||bucket.until<=now)bucket={count:0,until:now+input.windowMs};
      if(bucket.count>=input.limit)return {kind:'limited',retryAfterSeconds:Math.ceil((bucket.until-now)/1000)};
      bucket.count++;buckets.set(input.clientDigest,bucket);
      if(claims.has(input.tokenDigest))return {kind:'blocked'};
      claims.set(input.tokenDigest,{claimId:input.claimId});
      return {kind:'claimed',claimId:input.claimId};
    });},
    complete(input){return atomic(()=>{
      if(failComplete)throw Error('private completion failure');
      const claim=claims.get(input.tokenDigest);
      if(!claim||claim.claimId!==input.claimId||claim.outcome)return false;
      claim.outcome=input.outcome;return true;
    });}
  };
  return {repo,claims,buckets,advance:(ms:number)=>{now+=ms;},failAdmission:()=>{failAdmit=true;},failCompletion:()=>{failComplete=true;}};
}
const success=()=>({ok:true,statusCode:200,code:'EMAIL_CONFIRMED',message:'private',data:{token:'private'}});
function browser(fetcher:typeof fetch){
 const urls:string[]=[];
 const controller=prepareEmailConfirmation({location:{pathname:'/auth/verify-callback',search:'?type=email&token_hash='+tokenHash,hash:''},replaceUrl:p=>urls.push(p),fetcher});
 return {controller,urls};
}
test('browser preparation scrubs callback URL and never submits without explicit consent',async()=>{
 let calls=0;const f=browser((async()=>{calls++;return Response.json({ok:true,code:'EMAIL_CONFIRMED'});}) as typeof fetch);
 assert.deepEqual(f.urls,['/auth/verify-callback']);assert.equal(f.controller.state(),'ready');
 assert.equal(await f.controller.confirm(false),'ready');assert.equal(calls,0);
 f.controller.cancel();assert.equal(await f.controller.confirm(true),'cancelled');assert.equal(calls,0);
});
test('browser confirmation sends exactly one credential-free request with explicit consent',async()=>{
 let calls=0;const f=browser((async(url,init)=>{
 calls++;assert.equal(url,'/api/auth/verify-email/confirm');assert.equal(init?.credentials,'omit');assert.equal(init?.cache,'no-store');assert.equal(init?.redirect,'error');assert.equal(init?.referrerPolicy,'no-referrer');
 const headers=new Headers(init?.headers);assert.equal(headers.get('authorization'),null);assert.equal(headers.get('X-Requested-With'),'TLC-Email-Confirmation');assert.deepEqual(JSON.parse(String(init?.body)),command);
 return Response.json({ok:true,code:'EMAIL_CONFIRMED',data:{token:'must-not-be-adopted'}});
 }) as typeof fetch);
 const result=await Promise.all([f.controller.confirm(true),f.controller.confirm(true)]);
 assert.deepEqual(result,['confirmed','confirmed']);assert.equal(calls,1);
 f.controller.signIn();assert.deepEqual(f.urls,['/auth/verify-callback','/']);assert.equal(calls,1);
});
test('ambiguous browser outcome is terminal and cannot retry the credential',async()=>{
 let calls=0;const f=browser((async()=>{calls++;throw Error('network');}) as typeof fetch);
 assert.equal(await f.controller.confirm(true),'unconfirmed');assert.equal(await f.controller.confirm(true),'unconfirmed');assert.equal(calls,1);
});
test('URL scrub failure denies browser confirmation',async()=>{
 let calls=0;const f=prepareEmailConfirmation({location:{pathname:'/auth/verify-callback',search:'?type=email&token_hash='+tokenHash,hash:''},replaceUrl:()=>{throw Error('history');},fetcher:(async()=>{calls++;return Response.json({});}) as typeof fetch});
 assert.equal(await f.confirm(true),'invalid');assert.equal(calls,0);
});
test('independent workers sharing atomic repository exchange one token only, including type aliases',async()=>{
 const f=fixture();let calls=0;
 const worker=()=>createGuardedConfirmation({repository:f.repo,hmacKey,confirm:async()=>{calls++;return success();}});
 const results=await Promise.all([worker()(command,'ip-a'),worker()({...command,type:'signup'},'ip-b')]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);assert.equal(calls,1);assert.equal(f.claims.size,1);
 assert.ok([...f.claims.keys(),...f.buckets.keys()].every(x=>/^[0-9a-f]{64}$/.test(x)));
});
test('shared atomic rate limit holds under concurrent distinct tokens and recovers next window',async()=>{
 const f=fixture();let calls=0;
 const worker=()=>createGuardedConfirmation({repository:f.repo,hmacKey,limit:2,windowMs:1000,confirm:async()=>{calls++;return success();}});
 const results=await Promise.all(Array.from({length:5},(_,i)=>worker()({...command,tokenHash:tokenHash+i},'ip-a')));
 assert.equal(results.filter(x=>x.status===200).length,2);assert.equal(results.filter(x=>x.status===429).length,3);assert.equal(calls,2);
 f.advance(1001);assert.equal((await worker()({...command,tokenHash:tokenHash+'new'},'ip-a')).status,200);
});
test('provider timeout remains terminal even after rate window expires',async()=>{
 const f=fixture();let calls=0;
 const worker=createGuardedConfirmation({repository:f.repo,hmacKey,windowMs:1000,confirm:async()=>{calls++;throw Error('uncertain');}});
 assert.equal((await worker(command,'ip-a')).status,503);f.advance(5000);
 assert.equal((await worker(command,'ip-b')).status,409);assert.equal(calls,1);
});
test('admission outage fails closed before provider; completion outage never reopens claim',async()=>{
 const a=fixture();a.failAdmission();let calls=0;
 const worker=(f:ReturnType<typeof fixture>)=>createGuardedConfirmation({repository:f.repo,hmacKey,confirm:async()=>{calls++;return success();}});
 assert.equal((await worker(a)(command,'ip-a')).status,503);assert.equal(calls,0);
 const b=fixture();b.failCompletion();assert.equal((await worker(b)(command,'ip-a')).status,503);
 assert.equal((await worker(b)(command,'ip-b')).status,409);assert.equal(calls,1);
});
test('receipt CAS rejects foreign claim and terminal overwrite',async()=>{
 const f=fixture();const input={clientDigest:'a',tokenDigest:'b',claimId:'c',limit:2,windowMs:1000};
 assert.equal((await f.repo.admit(input)).kind,'claimed');
 assert.equal(await f.repo.complete({tokenDigest:'b',claimId:'wrong',outcome:'confirmed'}),false);
 assert.equal(await f.repo.complete({tokenDigest:'b',claimId:'c',outcome:'invalid'}),true);
 assert.equal(await f.repo.complete({tokenDigest:'b',claimId:'c',outcome:'confirmed'}),false);
});

test('two loopback HTTP workers share one replay claim and sanitized receipt',async()=>{
 const f=fixture();let calls=0;
 const confirm=async()=>{calls++;return success();};
 const origin='https://synthetic.example.invalid';
 const make=()=>createEmailConfirmationHarness({origin,auth:{confirmEmailVerification:confirm},guardedConfirm:createGuardedConfirmation({repository:f.repo,hmacKey,confirm})}).listen(0,'127.0.0.1');
 const a=make(),b=make();
 try{
   await Promise.all([once(a,'listening'),once(b,'listening')]);
   const request=(server:typeof a)=>{
     const addr=server.address();assert.ok(addr&&typeof addr==='object');
     return fetch('http://127.0.0.1:'+addr.port+'/api/auth/verify-email/confirm',{method:'POST',headers:{Origin:origin,'X-Requested-With':'TLC-Email-Confirmation','Content-Type':'application/json'},body:JSON.stringify(command)});
   };
   const results=await Promise.all([request(a),request(b)]);
   assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);assert.equal(calls,1);
   for(const res of results){assert.match(res.headers.get('cache-control')||'',/no-store/);assert.equal(res.headers.get('set-cookie'),null);assert.deepEqual(await res.json(),res.status===200?{ok:true,code:'EMAIL_CONFIRMED'}:{ok:false,code:'CONFIRMATION_ALREADY_ATTEMPTED'});}
 }finally{await Promise.all([a,b].map(server=>new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))));}
});
