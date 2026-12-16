import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createEmailConfirmationHarness } from '../server/authConfirmationHttp.js';
const origin='https://synthetic.example.invalid';
const path='/api/auth/verify-email/confirm';
const good=JSON.stringify({tokenHash:'synthetic_hash_1234567890',type:'email'});
test('isolated loopback confirmation HTTP contract',async t=>{
 let calls=0;let clock=1000;let mode='success';
 const app=createEmailConfirmationHarness({origin,maxAttempts:3,windowMs:1000,now:()=>clock,auth:{
   async confirmEmailVerification(input){calls++;assert.deepEqual(input,JSON.parse(good));
     if(mode==='throw')throw Error('private provider error');
     if(mode==='invalid')return {ok:false,statusCode:400,message:'private',data:{token:'secret'}};
     return {ok:true,statusCode:200,code:'EMAIL_CONFIRMED',message:'private',data:{token:'secret'}};
   }
 }});
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const address=server.address();assert.ok(address&&typeof address==='object');
 const url='http://127.0.0.1:'+address.port;
 const headers={'Origin':origin,'X-Requested-With':'TLC-Email-Confirmation','Content-Type':'application/json'};
 const send=(body=good,extra:Record<string,string>={},suffix='')=>fetch(url+path+suffix,{method:'POST',headers:{...headers,...extra},body});
 const assertPrivate=(r:Response)=>{assert.match(r.headers.get('cache-control')||'',/no-store/);assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.equal(r.headers.get('set-cookie'),null);};
 try {
  await t.test('GET never exchanges token',async()=>{const r=await fetch(url+path);assert.equal(r.status,405);assertPrivate(r);assert.equal(calls,0);});
  await t.test('cross-origin and missing intent refused',async()=>{for(const h of [{Origin:'https://foreign.invalid'},{'X-Requested-With':''},{'Sec-Fetch-Site':'cross-site'}]){const r=await send(good,h as Record<string,string>);assert.equal(r.status,403);assertPrivate(r);}assert.equal(calls,0);});
  await t.test('ambient credentials and query parameters refused',async()=>{assert.equal((await send(good,{Cookie:'synthetic=1'})).status,400);assert.equal((await send(good,{Authorization:'Bearer synthetic'})).status,400);assert.equal((await send(good,{},'?token=synthetic')).status,400);assert.equal(calls,0);});
  await t.test('strict JSON rejects duplicates, extra fields and malformed values',async()=>{for(const raw of ['{"type":"email","type":"signup","tokenHash":"synthetic_hash_1234567890"}','{"type":"email","tokenHash":"synthetic_hash_1234567890","role":"Admin"}','not-json']){const r=await send(raw);assert.equal(r.status,400);assertPrivate(r);}assert.equal(calls,0);clock+=1001;});
  await t.test('bounded body and media type',async()=>{assert.equal((await send(good,{'Content-Type':'text/plain'})).status,415);assert.equal((await send('x'.repeat(3000))).status,413);assert.equal(calls,0);clock+=1001;});
  await t.test('confirmation response redacts all provider data',async()=>{const r=await send();assert.equal(r.status,200);assertPrivate(r);assert.deepEqual(await r.json(),{ok:true,code:'EMAIL_CONFIRMED'});});
  await t.test('provider errors sanitized and attempts rate limited',async()=>{mode='invalid';const a=await send();assert.equal(a.status,400);assert.deepEqual(await a.json(),{ok:false,code:'EMAIL_VERIFICATION_INVALID'});mode='throw';const b=await send();assert.equal(b.status,503);assert.deepEqual(await b.json(),{ok:false,code:'EMAIL_VERIFICATION_UNCONFIRMED'});const blocked=await send();assert.equal(blocked.status,429);assert.ok(blocked.headers.get('retry-after'));assert.equal(calls,3);clock+=1001;mode='success';assert.equal((await send()).status,200);assert.equal(calls,4);});
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
});
