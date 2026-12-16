import {strict as assert} from 'node:assert';
import {createSelectionHttpRepository,type CapturedSelectionSession} from '../src/utils/accountSelectionTransport.ts';
import {createSelectionController,type SelectionCodes} from '../src/utils/accountSelections.ts';
let count=0;function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
async function reject(f:()=>Promise<unknown>,n:string){await assert.rejects(f,undefined,n);count++;}
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const ok=(owner='A',version=0,codes=empty())=>new Response(JSON.stringify({ok:true,snapshot:{accountId:owner,version,codes}}),{status:200,headers:{'Content-Type':'application/json'}});
let owner='A',epoch=1,mode='normal',calls:{owner:string;method:string;body?:string}[]=[];
let finish!:(r:Response)=>void;
const capture=():CapturedSelectionSession|null=>{
 if(mode==='no-session')return null;const id=owner,e=epoch;
 return {accountId:id,isCurrent:()=>owner===id&&epoch===e,async request(method,body){
   calls.push({owner:id,method,body});
   if(mode==='delayed')return new Promise(r=>finish=r);
   if(mode==='conflict')return new Response('{}',{status:409});
   if(mode==='unauth')return new Response('{}',{status:401});
   if(mode==='wrong-owner')return ok('B');
   if(mode==='wrong-version')return ok(id,99);
   if(mode==='bad-json')return new Response('{bad',{headers:{'Content-Type':'application/json'}});
   if(mode==='oversize')return new Response('x'.repeat(32769),{headers:{'Content-Type':'application/json'}});
   if(mode==='bad-type')return new Response('{}');
   if(mode==='extra')return new Response(JSON.stringify({ok:true,snapshot:{accountId:id,version:0,codes:empty()},private:'secret'}),{headers:{'Content-Type':'application/json'}});
   if(mode==='duplicate')return ok(id,0,{...empty(),compare:['lo-123','lo-123']});
   return method==='GET'?ok(id):ok(id,JSON.parse(body!).expectedVersion+1,JSON.parse(body!).codes);
 }};
};
const repo=createSelectionHttpRepository(capture);
eq(await repo.load('A'),{accountId:'A',version:0,codes:empty()},'load');
eq(calls[0],{owner:'A',method:'GET',body:undefined},'no owner query');
const next={...empty(),compare:['lo-123']};
eq(await repo.compareAndSet('A',0,next),{kind:'saved',snapshot:{accountId:'A',version:1,codes:next}},'save');
eq(JSON.parse(calls[1].body!),{expectedVersion:0,codes:next},'wire only allowed fields');
await reject(()=>repo.load('B'),'wrong owner before dispatch');
eq(calls.length,2,'no wrong owner request');
mode='no-session';await reject(()=>repo.load('A'),'no session');
mode='conflict';eq(await repo.compareAndSet('A',0,next),{kind:'conflict'},'CAS conflict');
mode='unauth';let before=calls.length;await reject(()=>repo.compareAndSet('A',0,next),'401 not retried');eq(calls.length,before+1,'single mutation');
for(const m of ['wrong-owner','bad-json','oversize','bad-type','extra','duplicate']){mode=m;await reject(()=>repo.load('A'),m);}
mode='wrong-version';await reject(()=>repo.compareAndSet('A',0,next),'wrong version');
mode='normal';before=calls.length;await reject(()=>repo.compareAndSet('A',0,{...empty(),compare:['BAD']}),'invalid code');eq(calls.length,before,'invalid no dispatch');
mode='delayed';const pending=repo.load('A');owner='B';epoch++;finish(ok('A'));await reject(()=>pending,'late load fenced');
owner='A';epoch++;const save=repo.compareAndSet('A',0,next);owner='B';epoch++;finish(ok('A',1,next));await reject(()=>save,'late write fenced');
mode='normal';const controller=createSelectionController(repo);await controller.switchScope({kind:'account',accountId:'B'});eq(controller.snapshot().scope,{kind:'account',accountId:'B'},'controller loads B');
console.log(`${count} account selection transport assertions passed`);
