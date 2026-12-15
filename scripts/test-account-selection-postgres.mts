import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {ArchiveStatus,AvailabilityStatus,InventoryTab,VerificationStatus,UserRole,type PropertyItem} from '../src/types/tlc.ts';
import {createPostgresAccountSelectionHandler,createPostgresSelectionRepository,type VerifiedSelectionBinding} from '../server/accountSelectionPostgres.ts';
import type {SelectionCodes} from '../src/utils/accountSelections.ts';
import type {SelectionTransaction} from '../server/accountSelectionHttp.ts';
// Explicit loopback-only disposable service configuration; no fallback env URLs.
if(process.env.SEGMENT05_DISPOSABLE_PG!=='1')throw Error('Disposable PostgreSQL opt-in required');
const pool=new Pool({host:'127.0.0.1',port:55432,user:'segment05_fixture',password:'segment05_fixture',database:'segment05_fixture',max:8});
let count=0;function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
async function reject(f:()=>Promise<unknown>,n:string){await assert.rejects(f,undefined,n);count++;}
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const bind=(id:string,digit:string):VerifiedSelectionBinding=>({principal:{id,name:'Synthetic',email:'fixture@example.invalid',phone:'',role:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true},sessionDigest:digit.repeat(64)});
const A=bind('A','a'),B=bind('B','b'),C=bind('C','c'),D=bind('D','d');
const a={id:'a',propertyCode:'LO-123',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',projectName:'Synthetic Office',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',ownerName:'PRIVATE OWNER',ownerPhone:'PRIVATE PHONE',unitNumber:'PRIVATE UNIT',remarks:'PRIVATE NOTES',source:'Master',sourceRef:'Commercial Lease Inventory!R2',priceOrRent:60000,rent:60000,builtUpAreaSqFt:1000,carpetAreaSqFt:700} as PropertyItem;
const b={...a,id:'b',propertyCode:'LO-456'};
async function add(p:PropertyItem){await pool.query('INSERT INTO public.tlc_properties(id,property_code,verification_status,availability_status,payload) VALUES($1,$2,$3,$4,$5)',[p.id,p.propertyCode,p.verificationStatus,p.availabilityStatus,JSON.stringify(p)]);}
async function setPayload(p:PropertyItem){await pool.query('UPDATE public.tlc_properties SET verification_status=$2,availability_status=$3,payload=$4 WHERE id=$1',[p.id,p.verificationStatus,p.availabilityStatus,JSON.stringify(p)]);}
const handler=createPostgresAccountSelectionHandler({pool,authenticate:async req=>({A,B,C,D}[req.headers.get('authorization')?.replace('Bearer ','')??'']??null),authorizeWrite:async req=>req.headers.get('x-fixture-csrf')==='allowed'});
async function call(method:string,who:string|null,body?:unknown,csrf='allowed'){
 const req=new Request('http://localhost/api/account/selections',{method,headers:{...(who?{authorization:'Bearer '+who}:{}),'x-fixture-csrf':csrf,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const res=await handler(req);return {status:res.status,headers:res.headers,body:await res.json() as any};
}
const put=(who:string,v:number,codes:SelectionCodes)=>call('PUT',who,{expectedVersion:v,codes});
const read=(who:string)=>call('GET',who);
try{
 const check=await pool.query('SELECT current_database() AS db,current_user AS usr');
 eq(check.rows[0],{db:'segment05_fixture',usr:'segment05_fixture'},'fixture identity');
 await pool.query(readFileSync(new URL('./fixtures/segment05-account-selections.sql',import.meta.url),'utf8'));
 for(const x of [A,B,C,D]){await pool.query('INSERT INTO public.tlc_user_profiles VALUES($1,$2,$3)',[x.principal.id,x.principal.role,'Active']);await pool.query("INSERT INTO public.tlc_selection_session_authority(account_id,session_digest,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[x.principal.id,x.sessionDigest]);}
 await add(a);await add(b);
 eq((await read('A')).body.snapshot,{accountId:'A',version:0,codes:empty()},'new account read no insert');
 eq((await pool.query('SELECT count(*)::int AS n FROM public.tlc_account_selections')).rows[0].n,0,'read does not write');
 eq((await call('GET',null)).status,401,'anonymous denied');
 eq((await call('PUT','A',{expectedVersion:0,codes:empty(),accountId:'B'})).status,400,'owner override rejected');
 eq((await call('PUT','A',{expectedVersion:0,codes:empty()},'denied')).status,403,'mutation guard');
 const repoA=createPostgresSelectionRepository(pool,A);
 await reject(()=>repoA.transaction('B',async tx=>tx.load()),'bound repository rejects other owner');
 eq((await put('A',0,{...empty(),favorites:['lo-123']})).status,200,'persist A');
 eq((await read('B')).body.snapshot.codes,empty(),'B cannot read A');
 eq((await put('B',0,{...empty(),compare:['lo-456']})).status,200,'persist B');
 let res=await read('A');eq(res.body.snapshot.codes.favorites,['lo-123'],'A saved across requests');
 eq(res.headers.get('cache-control')?.includes('no-store'),true,'private no store');
 eq(JSON.stringify(res.body).includes('PRIVATE'),false,'no confidential fields');
 eq((await put('A',0,empty())).status,409,'stale CAS');
 const race=await Promise.all([put('C',0,{...empty(),shortlist:['lo-123']}),put('C',0,{...empty(),shortlist:['lo-456']})]);
 eq(race.map(x=>x.status).sort(),[200,409],'concurrent insert one winner');
 const race2=await Promise.all([put('C',1,{...empty(),compare:['lo-123']}),put('C',1,{...empty(),compare:['lo-456']})]);
 eq(race2.map(x=>x.status).sort(),[200,409],'concurrent update one winner');
 eq((await read('C')).body.snapshot.version,2,'exactly two increments');
 await reject(()=>repoA.transaction('A',async tx=>{eq(await tx.replace(1,{...empty(),shortlist:['lo-456']}),true,'staged update');throw Error('synthetic rollback');}),'callback failure rollback');
 eq((await read('A')).body.snapshot.version,1,'rollback version');
 eq((await read('A')).body.snapshot.codes.favorites,['lo-123'],'rollback codes');
 await setPayload({...b,approvalStatus:'Draft'});
 eq((await put('A',1,{...empty(),compare:['lo-456']})).status,422,'unpublished addition blocked');
 await reject(()=>repoA.transaction('A',tx=>tx.replace(1,{...empty(),compare:['lo-456']})),'direct repository cannot bypass eligibility');
 await setPayload(b);
 await add({...b,id:'case-duplicate',propertyCode:'lo-456',approvalStatus:'Draft'});
 eq((await put('A',1,{...empty(),compare:['lo-456']})).status,422,'case-folded restricted duplicate');
 await pool.query("DELETE FROM public.tlc_properties WHERE id='case-duplicate'");
 await pool.query("UPDATE public.tlc_properties SET property_code='LO-999' WHERE id='b'");
 eq((await put('A',1,{...empty(),compare:['lo-456']})).status,503,'canonical mismatch fail closed');
 await pool.query("UPDATE public.tlc_properties SET property_code='LO-456' WHERE id='b'");
 await setPayload({...a,availabilityStatus:AvailabilityStatus.SOLD});
 eq((await put('A',1,{...empty(),favorites:['lo-123'],compare:['lo-456']})).status,200,'retain unavailable existing code');
 eq((await put('A',2,empty())).status,200,'remove unavailable');
 eq((await put('A',3,{...empty(),favorites:['lo-123']})).status,422,'cannot re-add sold');
 await setPayload(a);
 await pool.query("UPDATE public.tlc_user_profiles SET status='Suspended' WHERE user_id='A'");
 eq((await read('A')).status,403,'persisted suspension overrides token');
 eq((await put('A',3,empty())).status,403,'suspended mutation');
 await pool.query("UPDATE public.tlc_user_profiles SET status='Active',role='Broker' WHERE user_id='A'");
 eq((await read('A')).status,403,'role change invalidates old principal');
 await pool.query("UPDATE public.tlc_user_profiles SET role=$1 WHERE user_id='A'",[UserRole.CLIENT]);
 await pool.query("UPDATE public.tlc_selection_session_authority SET revoked_at=clock_timestamp() WHERE account_id='A'");
 eq((await read('A')).status,403,'persisted session revoked');
 await pool.query("UPDATE public.tlc_selection_session_authority SET revoked_at=NULL,expires_at=clock_timestamp()-interval '1 second' WHERE account_id='A'");
 eq((await put('A',3,empty())).status,403,'expired session');
 await pool.query("UPDATE public.tlc_selection_session_authority SET expires_at=clock_timestamp()+interval '1 hour' WHERE account_id='A'");
 // Expiry during the transaction must roll back the already staged write.
 await pool.query("UPDATE public.tlc_selection_session_authority SET expires_at=clock_timestamp()+interval '1 second' WHERE account_id='D'");
 const repoD=createPostgresSelectionRepository(pool,D);
 await reject(()=>repoD.transaction('D',async tx=>{eq(await tx.replace(0,{...empty(),compare:['lo-123']}),true,'stage before expiry');await new Promise(r=>setTimeout(r,1200));}),'expiry at commit rollback');
 eq((await pool.query("SELECT count(*)::int AS n FROM public.tlc_account_selections WHERE account_id='D'")).rows[0].n,0,'expired transaction no write');
 await pool.query("UPDATE public.tlc_selection_session_authority SET expires_at=clock_timestamp()+interval '1 hour' WHERE account_id='D'");
 // Lock proof: concurrent publication update cannot cross the eligibility window.
 let entered!:()=>void,release!:()=>void;const enteredP=new Promise<void>(r=>entered=r),releaseP=new Promise<void>(r=>release=r);
 const selection=repoD.transaction('D',async tx=>{await tx.inventory();entered();await releaseP;return tx.replace(0,{...empty(),compare:['lo-123']});});
 await enteredP;
 const writer=await pool.connect();
 try{await writer.query("SET lock_timeout='200ms'");await reject(()=>writer.query("UPDATE public.tlc_properties SET availability_status='Sold' WHERE id='a'"),'publication write blocked by inventory lock');}
 finally{writer.release();release();}
 eq(await selection,true,'selection commits under consistent inventory');
 eq((await read('D')).body.snapshot.version,1,'D saved');
 let escaped!:SelectionTransaction;await repoA.transaction('A',async tx=>{escaped=tx;});
 await reject(()=>escaped.load(),'closed transaction handle');
 eq((await read('B')).body.snapshot.codes.compare,['lo-456'],'B remains isolated');
 // Invalid stored rows are rejected rather than silently returning unowned data.
 await pool.query("UPDATE public.tlc_account_selections SET codes=$1 WHERE account_id='B'",[JSON.stringify({...empty(),compare:['LO-456']})]);
 eq((await read('B')).status,503,'invalid durable snapshot fails closed');
 console.log(`${count} PostgreSQL account selection assertions passed`);
}finally{await pool.end();}
