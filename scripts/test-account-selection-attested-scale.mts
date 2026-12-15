import {strict as assert} from 'node:assert';
import {performance} from 'node:perf_hooks';
import {Pool} from 'pg';
import {UserRole,ArchiveStatus,InventoryTab,AvailabilityStatus,VerificationStatus} from '../src/types/tlc.ts';
import {inspectSelectionSchema,type SelectionSchemaManifest} from '../server/accountSelectionSchemaAttestation.ts';
import {createAttestedPostgresAccountSelectionHandler,createPostgresSelectionRepository,SELECTION_DEPLOYMENT_KEY,type VerifiedSelectionBinding} from '../server/accountSelectionPostgres.ts';
import type {SelectionCodes} from '../src/utils/accountSelections.ts';
if(process.env.SEGMENT05_DISPOSABLE_PG!=='1')throw Error('Disposable PostgreSQL opt-in required');
const config={host:'127.0.0.1',port:55432,user:'segment05_fixture',password:'segment05_fixture',database:'segment05_attestation'};
const admin=new Pool({...config,max:4});
const api=new Pool({...config,user:'segment05_selection_api',password:'segment05_selection_api',max:8,connectionTimeoutMillis:5000});
let count=0;
function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
async function reject(fn:()=>Promise<unknown>,n:string){await assert.rejects(fn,undefined,n);count++;}
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const bind=(id:string):VerifiedSelectionBinding=>({principal:{id,name:'Synthetic',email:'fixture@example.invalid',phone:'',role:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true},sessionDigest:'f'.repeat(64)});
const accounts=Array.from({length:8},(_,i)=>bind('attested-bench-'+i));
const code=(n:number)=>'lo-attest-'+n;
const template={portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',projectName:'Synthetic Attested Benchmark',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',sourceMissingFromMasterSheet:false,remarks:'Synthetic',priceOrRent:60000,rent:60000,builtUpAreaSqFt:1000,carpetAreaSqFt:700};
const batchSQL=`INSERT INTO public.tlc_properties(id,property_code,verification_status,availability_status,payload)
 SELECT 'attest-'||i,'LO-attest-'||i,$3,$4,$5::jsonb||jsonb_build_object('id','attest-'||i,'propertyCode','LO-attest-'||i)
 FROM generate_series($1::int,$2::int) i`;
async function insert(start:number,end:number){return admin.query(batchSQL,[start,end,VerificationStatus.VERIFIED,AvailabilityStatus.AVAILABLE,JSON.stringify(template)]);}
const p95=(xs:number[])=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1];
const sharedKey='SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired';
try{
 eq((await admin.query('SELECT current_database() AS db,current_user AS usr')).rows[0],{db:'segment05_attestation',usr:'segment05_fixture'},'fixture database only');
 eq((await api.query('SELECT current_user AS usr')).rows[0].usr,'segment05_selection_api','restricted role only');
 // Previous schema suite creates this reviewed disposable baseline and leaves
 // two intentionally inconsistent test records. Remove ONLY those fixtures.
 await admin.query("DELETE FROM public.tlc_properties WHERE id IN ('alias','collision-id')");
 const c=await admin.connect();let approved!:SelectionSchemaManifest;let definition='';
 try{
  await c.query('BEGIN');await c.query('SET LOCAL search_path=pg_catalog');
  const s=await inspectSelectionSchema(c);
  approved={version:1,postgresMajor:s.major,serviceRole:'segment05_selection_api',fingerprint:s.fingerprint};
  definition=(await c.query("SELECT pg_get_functiondef('public.tlc_selection_lock_keys_v1(text[],boolean)'::regprocedure) AS ddl")).rows[0].ddl;
 }finally{await c.query('ROLLBACK');c.release();}
 // This is a fresh fixture-only approval from the checked-in reviewed schema,
 // never a production manifest enrollment or a self-approving startup path.
 for(const a of accounts){await admin.query('INSERT INTO public.tlc_user_profiles VALUES($1,$2,$3)',[a.principal.id,a.principal.role,'Active']);await admin.query("INSERT INTO public.tlc_selection_session_authority(account_id,session_digest,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[a.principal.id,a.sessionDigest]);}
 const seedStart=performance.now();for(let i=1;i<=25000;i+=500)await insert(i,Math.min(25000,i+499));
 await admin.query('ANALYZE public.tlc_properties');const seedMs=performance.now()-seedStart;
 eq((await admin.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE id LIKE 'attest-%'")).rows[0].n,25000,'25k synthetic rows');
 const handler=createAttestedPostgresAccountSelectionHandler({pool:api,schemaManifest:approved,authenticate:async req=>accounts.find(b=>req.headers.get('authorization')==='Bearer '+b.principal.id)??null,authorizeWrite:async()=>true});
 async function call(a:number,method:'GET'|'PUT'='GET',version=0,codes=empty()){
  const res=await handler(new Request('http://localhost/api/account/selections',{method,headers:{authorization:'Bearer '+accounts[a].principal.id,'content-type':'application/json'},...(method==='PUT'?{body:JSON.stringify({expectedVersion:version,codes})}:{})}));
  return {status:res.status,body:await res.json() as any,headers:res.headers};
 }
 const repo=createPostgresSelectionRepository(api,accounts[0],approved);
 let entered!:()=>void,release!:()=>void;const ready=new Promise<void>(r=>entered=r),done=new Promise<void>(r=>release=r);
 const anchor=repo.transaction(accounts[0].principal.id,async tx=>{await tx.inventory([code(1)]);entered();await done;return tx.replace(0,{...empty(),compare:[code(1)]});});
 await ready;
 const latencies:number[]=[];let bulkMs=0;
 try{
  const ddl=await admin.connect();
  try{await ddl.query('BEGIN');eq((await ddl.query(sharedKey,[SELECTION_DEPLOYMENT_KEY])).rows[0].acquired,false,'cooperative exclusive deployment cannot overlap active reader');}
  finally{await ddl.query('ROLLBACK');ddl.release();}
  const bulk=async()=>{const start=performance.now();for(let i=25001;i<=26000;i+=250)await insert(i,i+249);for(let i=24001;i<=25000;i+=250)await admin.query("UPDATE public.tlc_properties SET payload=jsonb_set(payload,'{remarks}',to_jsonb($3::text)) WHERE id IN (SELECT 'attest-'||g FROM generate_series($1::int,$2::int) g)",[i,i+249,'Attested concurrent update']);bulkMs=performance.now()-start;};
  const writers=accounts.slice(1,7).map(async(a,i)=>{for(let v=0;v<12;v++){
   const expected=code(100+i*20+v),start=performance.now();const result=await call(i+1,'PUT',v,{...empty(),compare:[expected]});latencies.push(performance.now()-start);
   eq(result.status,200,'attested mutation success');eq(result.body.snapshot.accountId,a.principal.id,'request-local account');eq(result.body.snapshot.version,v+1,'account CAS version');eq(result.body.snapshot.codes.compare,[expected],'account selection preserved');eq(result.headers.get('cache-control')?.includes('no-store'),true,'private cache policy');
  }});
  await Promise.all([bulk(),...writers]);
  eq(latencies.length,72,'72 mutations during anchor');
  eq((await admin.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE id LIKE 'attest-%'")).rows[0].n,26000,'1000 concurrent inserts');
  eq((await admin.query("SELECT count(*)::int AS n FROM public.tlc_properties WHERE payload->>'remarks'='Attested concurrent update'")).rows[0].n,1000,'1000 concurrent updates');
 }finally{release();}
 eq(await anchor,true,'anchor commit');
 for(let i=1;i<=6;i++){const result=await call(i);eq(result.status,200,'isolated retrieval');eq(result.body.snapshot.codes.compare,[code(100+(i-1)*20+11)],'distinct account restoration');eq(result.body.snapshot.version,12,'version preserved');}
 const reads:number[]=[];
 for(let i=0;i<24;i++){const start=performance.now();const result=await call(i%7);reads.push(performance.now()-start);eq(result.status,200,'attested read');eq(result.body.snapshot.accountId,accounts[i%7].principal.id,'read owner');}
 const race=await Promise.all([call(7,'PUT',0,{...empty(),compare:[code(7)]}),call(7,'PUT',0,{...empty(),compare:[code(8)]})]);
 eq(race.map(x=>x.status).sort(),[200,409],'same-account concurrent CAS');
 eq((await call(7)).body.snapshot.version,1,'one winner');
 const conn=await api.connect();try{eq((await conn.query('SELECT count(*)::int AS n FROM public.tlc_account_selections')).rows[0].n,0,'pooled context cleared');}finally{conn.release();}
 console.log('SELECTION_ATTESTED_BENCHMARK '+JSON.stringify({seedRows:25000,finalRows:26000,seedMs:Math.round(seedMs),bulkMs:Math.round(bulkMs),concurrentAccounts:6,mutations:latencies.length,writeP95Ms:Math.round(p95(latencies)),writeMaxMs:Math.round(Math.max(...latencies)),reads:reads.length,readP95Ms:Math.round(p95(reads))}));
 // Controlled deployment: exclusive lock blocks new attested requests until
 // migration commits or rolls back. A timeout must not write any selection.
 const migration=await admin.connect();
 try{
  await migration.query('BEGIN');eq((await migration.query(sharedKey,[SELECTION_DEPLOYMENT_KEY])).rows[0].acquired,true,'exclusive deployment after drain');
  const blocked=await call(0,'PUT',1,empty());eq(blocked.status,503,'in-flight deployment fails closed');eq(blocked.body,{ok:false,code:'SELECTIONS_UNAVAILABLE'},'sanitized deployment timeout');
  await migration.query("CREATE OR REPLACE FUNCTION public.tlc_selection_lock_keys_v1(keys text[],shared_lock boolean) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN NULL; END $$");
  await migration.query('COMMIT');
 }finally{await migration.query('ROLLBACK');migration.release();}
 const drift=await call(0,'PUT',1,empty());eq(drift.status,503,'committed schema drift rejects new mutation');eq(drift.body,{ok:false,code:'SELECTIONS_UNAVAILABLE'},'sanitized drift');
 const restore=await admin.connect();try{await restore.query('BEGIN');await restore.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[SELECTION_DEPLOYMENT_KEY]);await restore.query(definition);await restore.query('COMMIT');}finally{await restore.query('ROLLBACK');restore.release();}
 eq((await call(0)).body.snapshot.version,1,'timeout/drift no mutation');
 eq((await call(0)).body.snapshot.codes.compare,[code(1)],'original selection preserved');
 eq((await call(0,'PUT',1,empty())).status,200,'explicit retry after restored approval');
 // Final persisted authorization still required after schema acceptance.
 await admin.query("UPDATE public.tlc_selection_session_authority SET revoked_at=clock_timestamp() WHERE account_id=$1",[accounts[7].principal.id]);
 eq((await call(7)).status,403,'revoked session under attested path');
 eq((await call(6)).status,200,'unrelated account unaffected');
 console.log(`${count} attested workload PostgreSQL assertions passed`);
}finally{await api.end();await admin.end();}
