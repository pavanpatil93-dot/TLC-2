import {strict as assert} from 'node:assert';
import {performance} from 'node:perf_hooks';
import {Pool} from 'pg';
import {UserRole,ArchiveStatus,InventoryTab,AvailabilityStatus,VerificationStatus} from '../src/types/tlc.ts';
import {createPostgresSelectionRepository,createPostgresAccountSelectionHandler,SELECTION_IDENTITY_SQL,SELECTION_COLLISION_SQL,MAX_SELECTION_KEYS,MAX_SELECTION_COLLISION_ROWS,MAX_SELECTION_ROW_BYTES,type VerifiedSelectionBinding} from '../server/accountSelectionPostgres.ts';
import type {SelectionCodes} from '../src/utils/accountSelections.ts';
if(process.env.SEGMENT05_DISPOSABLE_PG!=='1')throw Error('Disposable PostgreSQL opt-in required');
const config={host:'127.0.0.1',port:55432,user:'segment05_fixture',password:'segment05_fixture',database:'segment05_fixture'};
const pool=new Pool({...config,max:12,connectionTimeoutMillis:5000});
let count=0;function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
function ok(v:unknown,n:string){assert.ok(v,n);count++;}
async function reject(fn:()=>Promise<unknown>,n:string){await assert.rejects(fn,undefined,n);count++;}
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const bind=(id:string):VerifiedSelectionBinding=>({principal:{id,email:'fixture@example.invalid',name:'Synthetic',phone:'',role:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true},sessionDigest:'e'.repeat(64)});
const accounts=Array.from({length:10},(_,i)=>bind('bench-'+i));
const template={portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',projectName:'Synthetic Benchmark',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',sourceMissingFromMasterSheet:false,remarks:'Synthetic',priceOrRent:60000,rent:60000,builtUpAreaSqFt:1000,carpetAreaSqFt:700};
const code=(i:number)=>'lo-bench-'+i;
const batchSQL=`INSERT INTO public.tlc_properties(id,property_code,verification_status,availability_status,payload)
 SELECT 'bench-'||i,'LO-bench-'||i,$3,$4,$5::jsonb||jsonb_build_object('id','bench-'||i,'propertyCode','LO-bench-'||i)
 FROM generate_series($1::int,$2::int) i`;
async function insert(start:number,end:number){return pool.query(batchSQL,[start,end,VerificationStatus.VERIFIED,AvailabilityStatus.AVAILABLE,JSON.stringify(template)]);}
const handler=createPostgresAccountSelectionHandler({pool,authenticate:async req=>accounts.find(b=>req.headers.get('authorization')==='Bearer '+b.principal.id)??null,authorizeWrite:async()=>true});
async function call(owner:string,method:'GET'|'PUT',v=0,codes=empty()){
 const req=new Request('http://localhost/api/account/selections',{method,headers:{authorization:'Bearer '+owner,'content-type':'application/json'},...(method==='PUT'?{body:JSON.stringify({expectedVersion:v,codes})}:{})});
 const res=await handler(req);return {status:res.status,body:await res.json() as any};
}
function nodes(plan:any):any[]{return [plan,...(plan.Plans??[]).flatMap(nodes)];}
async function plan(sql:string,params:unknown[]){const r=await pool.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+sql,params);return r.rows[0]['QUERY PLAN'][0];}
const p95=(xs:number[])=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1];
try{
 eq((await pool.query('SELECT current_database() AS db,current_user AS usr')).rows[0],{db:'segment05_fixture',usr:'segment05_fixture'},'fixture only');
 for(const a of accounts){await pool.query('INSERT INTO public.tlc_user_profiles VALUES($1,$2,$3)',[a.principal.id,a.principal.role,'Active']);await pool.query("INSERT INTO public.tlc_selection_session_authority(account_id,session_digest,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[a.principal.id,a.sessionDigest]);}
 const seedStart=performance.now();
 for(let i=1;i<=25000;i+=500)await insert(i,Math.min(25000,i+499));
 await pool.query('ANALYZE public.tlc_properties');
 const seedMs=performance.now()-seedStart;
 eq((await pool.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE id LIKE 'bench-%'")).rows[0].n,25000,'25k synthetic rows');
 const sample=[code(12),code(15000),code(24999)],ids=['bench-12','bench-15000','bench-24999'];
 const identity=await plan(SELECTION_IDENTITY_SQL,[sample,MAX_SELECTION_COLLISION_ROWS+1]);
 const collision=await plan(SELECTION_COLLISION_SQL,[sample,ids,MAX_SELECTION_COLLISION_ROWS+1]);
 for(const [label,p] of [['identity',identity],['collision',collision]] as const){
   const ns=nodes(p.Plan),indexes=ns.map(n=>n['Index Name']).filter(Boolean);
   ok(indexes.includes('tlc_selection_column_code_v1'),label+' column-code index');
   ok(indexes.includes('tlc_selection_payload_code_v1'),label+' payload-code index');
   ok(!ns.some(n=>n['Node Type']==='Seq Scan'&&n['Relation Name']==='tlc_properties'),label+' no full inventory seq scan');
   eq(p.Plan['Actual Rows'],3,label+' exact result rows');
   console.log('SELECTION_PLAN '+JSON.stringify({label,indexes,executionMs:p['Execution Time'],sharedHitBlocks:p.Plan['Shared Hit Blocks'],actualRows:p.Plan['Actual Rows']}));
 }
 ok(nodes(collision.Plan).some(n=>n['Index Name']==='tlc_selection_payload_id_v1'),'payload identity index');
 const repo=createPostgresSelectionRepository(pool,accounts[0]);
 const scoped=await repo.transaction('bench-0',tx=>tx.inventory(sample));
 eq(scoped.length,3,'scoped read not full inventory');
 // Concurrent multi-account requests and bulk writes. Hold an anchor reader
 // while unrelated bulk ingestion finishes to prove actual overlapping work.
 let enter!:()=>void,release!:()=>void;
 const ready=new Promise<void>(r=>enter=r),done=new Promise<void>(r=>release=r);
 const anchor=repo.transaction('bench-0',async tx=>{await tx.inventory([code(1)]);enter();await done;return tx.replace(0,{...empty(),compare:[code(1)]});});
 await ready;
 let bulkMs=0;const latency:number[]=[];
 try{
   const bulkStart=performance.now();
   const bulk=async()=>{for(let i=25001;i<=26000;i+=250)await insert(i,i+249);for(let i=24001;i<=25000;i+=250)await pool.query("UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{remarks}',to_jsonb($3::text)) WHERE id IN (SELECT 'bench-'||g FROM generate_series($1::int,$2::int) g)",[i,i+249,'Updated during reader']);bulkMs=performance.now()-bulkStart;};
   const workloads=accounts.slice(1,7).map(async a=>{
     for(let v=0;v<12;v++){const start=performance.now();const res=await call(a.principal.id,'PUT',v,{...empty(),compare:[code(100+v)]});latency.push(performance.now()-start);assert.equal(res.status,200);assert.equal(res.body.snapshot.version,v+1);assert.equal(res.body.snapshot.accountId,a.principal.id);}
   });
   await Promise.all([bulk(),...workloads]);
   eq(latency.length,72,'72 multi-account updates completed during anchor');
   eq((await pool.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE id LIKE 'bench-%'")).rows[0].n,26000,'bulk insert completed during anchor');
   eq((await pool.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE payload->>'remarks'='Updated during reader'")).rows[0].n,1000,'bulk update completed during anchor');
 }finally{release();}
 eq(await anchor,true,'anchor commits after unrelated writes');
 for(const a of accounts.slice(1,7)){const res=await call(a.principal.id,'GET');eq(res.body.snapshot.version,12,'account version '+a.principal.id);eq(res.body.snapshot.codes.compare,[code(111)],'account isolated '+a.principal.id);}
 console.log('SELECTION_BENCHMARK '+JSON.stringify({seedRows:25000,finalRows:26000,seedMs:Math.round(seedMs),bulkMs:Math.round(bulkMs),operations:latency.length,concurrentAccounts:6,p95Ms:Math.round(p95(latency)),maxMs:Math.round(Math.max(...latency))}));
 // Actual lock timeout and subsequent reuse. A blocked owner cannot commit
 // and the handler never automatically retries the mutation.
 const blocker=await pool.connect();
 try{
   await blocker.query('BEGIN');await blocker.query("SELECT user_id FROM public.tlc_user_profiles WHERE user_id='bench-7' FOR UPDATE");
   const blocked=await call('bench-7','PUT',0,{...empty(),compare:[code(9)]});
   eq(blocked.status,503,'lock timeout mapped to safe error');eq(blocked.body,{ok:false,code:'SELECTIONS_UNAVAILABLE'},'sanitized timeout');
 }finally{await blocker.query('ROLLBACK');blocker.release();}
 eq((await call('bench-7','GET')).body.snapshot.version,0,'timeout no write');
 eq((await call('bench-7','PUT',0,{...empty(),compare:[code(9)]})).status,200,'explicit retry after reload works');
 // Real deadlock between two inventory-writer transactions. PostgreSQL must
 // abort at least one, then both roll back; selection remains usable.
 const c1=await pool.connect(),c2=await pool.connect();
 const update="UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{remarks}',to_jsonb($2::text)) WHERE id=$1";
 try{
   await Promise.all([c1.query('BEGIN'),c2.query('BEGIN')]);
   await c1.query(update,['bench-21','deadlock fixture 1']);await c2.query(update,['bench-22','deadlock fixture 2']);
   const first=c1.query(update,['bench-22','deadlock fixture 1']).then(()=>({ok:true,code:''}),e=>({ok:false,code:e.code}));
   const second=c2.query(update,['bench-21','deadlock fixture 2']).then(()=>({ok:true,code:''}),e=>({ok:false,code:e.code}));
   const winner=await Promise.race([first.then(x=>({x,c:c1})),second.then(x=>({x,c:c2}))]);
   // The first settled query is the deadlock victim. Release immediately.
   eq(winner.x.code,'40P01','actual PostgreSQL deadlock detected');
   await winner.c.query('ROLLBACK');
   const outcomes=await Promise.all([first,second]);
   eq(outcomes.filter(x=>x.code==='40P01').length,1,'one deadlock victim');
 }finally{await Promise.allSettled([c1.query('ROLLBACK'),c2.query('ROLLBACK')]);c1.release();c2.release();}
 eq((await pool.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE payload->>'remarks' LIKE 'deadlock fixture%'")).rows[0].n,0,'writer rollback leaves no partial changes');
 eq((await call('bench-8','PUT',0,{...empty(),compare:[code(21)]})).status,200,'selection works after deadlock');
 const limited=createPostgresSelectionRepository(pool,accounts[9]);
 await reject(()=>limited.transaction('bench-9',tx=>tx.inventory(Array.from({length:MAX_SELECTION_KEYS+1},(_,i)=>code(i+1)))),'scope cap');
 await reject(()=>limited.transaction('bench-9',async tx=>{await tx.inventory([code(1)]);await tx.inventory([code(2)]); }),'second distinct scope rejected');
 await reject(()=>limited.transaction('bench-9',async tx=>{await tx.inventory([code(1)]);try{await tx.inventory([code(2)]);}catch{}return 'not committed';}),'caught guard error still aborts');
 eq((await call('bench-9','GET')).body.snapshot.version,0,'bounded failures no write');
 await pool.query("UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{remarks}',to_jsonb($1::text)) WHERE id='bench-42'",['x'.repeat(MAX_SELECTION_ROW_BYTES+1)]);
 eq((await call('bench-9','PUT',0,{...empty(),compare:[code(42)]})).status,503,'oversized projection fails closed');
 await pool.query("UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{remarks}',to_jsonb('Synthetic'::text)) WHERE id='bench-42'");
 // 2049 related rows: no silent truncation of collision set.
 for(let i=30001;i<=30000+MAX_SELECTION_COLLISION_ROWS+1;i+=250)await insert(i,Math.min(30000+MAX_SELECTION_COLLISION_ROWS+1,i+249));
 for(let i=30001;i<=30000+MAX_SELECTION_COLLISION_ROWS+1;i+=250)await pool.query("UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{propertyCode}',to_jsonb('LO-bound'::text)) WHERE id IN (SELECT 'bench-'||g FROM generate_series($1::int,$2::int) g)",[i,Math.min(30000+MAX_SELECTION_COLLISION_ROWS+1,i+249)]);
 eq((await call('bench-9','PUT',0,{...empty(),compare:['lo-bound']})).status,503,'collision fanout bound');
 eq((await call('bench-9','GET')).body.snapshot.version,0,'overflow no write');
 // Exhaust a separate small pool and verify late client is returned.
 const small=new Pool({...config,max:1,connectionTimeoutMillis:6000});const held=await small.connect();
 try{const limitedPool=createPostgresSelectionRepository(small,accounts[9]);await reject(()=>limitedPool.transaction('bench-9',tx=>tx.load()),'bounded pool checkout');}
 finally{held.release();}
 try{const late=await small.connect();late.release();eq(small.waitingCount,0,'late checkout released');}finally{await small.end();}
 eq((await call('bench-9','PUT',0,{...empty(),compare:[code(42)]})).status,200,'valid write after resource failures');
 console.log(`${count} large-inventory PostgreSQL assertions passed`);
}finally{await pool.end();}
