import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {UserRole,ArchiveStatus,InventoryTab,AvailabilityStatus,VerificationStatus} from '../src/types/tlc.ts';
import {inspectSelectionSchema,inspectSelectionIdentityCompatibility,assertSelectionSchema,type SelectionSchemaManifest} from '../server/accountSelectionSchemaAttestation.ts';
import {createAttestedPostgresAccountSelectionHandler,type VerifiedSelectionBinding} from '../server/accountSelectionPostgres.ts';
if(process.env.SEGMENT05_DISPOSABLE_PG!=='1')throw Error('Disposable PostgreSQL opt-in required');
const config={host:'127.0.0.1',port:55432,user:'segment05_fixture',password:'segment05_fixture',database:'segment05_fixture'};
const root=new Pool(config);
const db='segment05_attestation';
let admin:Pool|undefined,api:Pool|undefined,count=0;
function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
async function reject(f:()=>Promise<unknown>,n:string){await assert.rejects(f,undefined,n);count++;}
const empty=()=>({favorites:[],shortlist:[],compare:[]});
const bind=(id:string):VerifiedSelectionBinding=>({principal:{id,name:'Synthetic',email:'fixture@example.invalid',phone:'',role:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true},sessionDigest:'a'.repeat(64)});
const A=bind('schema-A'),B=bind('schema-B');
const listing={id:'a',propertyCode:'LO-123',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectName:'Synthetic Office',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',sourceMissingFromMasterSheet:false,priceOrRent:60000,carpetAreaSqFt:700,builtUpAreaSqFt:1000,ownerPhone:'PRIVATE FIXTURE'};
try{
 eq((await root.query('SELECT current_database() AS db,current_user AS usr')).rows[0],{db:'segment05_fixture',usr:'segment05_fixture'},'disposable identity');
 await root.query('CREATE DATABASE segment05_attestation');
 admin=new Pool({...config,database:db});
 await admin.query(readFileSync(new URL('./fixtures/segment05-account-selections.sql',import.meta.url),'utf8'));
 await admin.query(readFileSync(new URL('./fixtures/segment05-selection-security.sql',import.meta.url),'utf8'));
 for(const b of [A,B]){await admin.query('INSERT INTO public.tlc_user_profiles VALUES($1,$2,$3)',[b.principal.id,b.principal.role,'Active']);await admin.query("INSERT INTO public.tlc_selection_session_authority(account_id,session_digest,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[b.principal.id,b.sessionDigest]);}
 const add=async(p:any,id=p.id)=>admin!.query('INSERT INTO public.tlc_properties(id,property_code,verification_status,availability_status,payload) VALUES($1,$2,$3,$4,$5)',[id,p.propertyCode,p.verificationStatus,p.availabilityStatus,JSON.stringify(p)]);
 await add(listing);
 const c=await admin.connect();let approved!:SelectionSchemaManifest;let lockDefinition='';
 try{
   await c.query('BEGIN');await c.query('SET LOCAL search_path=pg_catalog');
   // Fixture baseline explicitly established by the reviewed, checked-in DDL.
   // This is NOT a production TOFU enrollment.
   const snapshot=await inspectSelectionSchema(c);
   approved={version:1,postgresMajor:snapshot.major,serviceRole:'segment05_selection_api',fingerprint:snapshot.fingerprint};
   lockDefinition=(await c.query("SELECT pg_get_functiondef('public.tlc_selection_lock_keys_v1(text[],boolean)'::regprocedure) AS ddl")).rows[0].ddl;
   eq(snapshot.definitions.tables.length,4,'four tables captured');
   eq(snapshot.definitions.functions.length,2,'two exact function definitions');
   eq(await inspectSelectionIdentityCompatibility(c),{total:1,invalid_codes:0,invalid_ids:0,mismatches:0,duplicate_code_groups:0,duplicate_id_groups:0},'clean aggregate compatibility');
 }finally{await c.query('ROLLBACK');c.release();}
 api=new Pool({...config,database:db,user:'segment05_selection_api',password:'segment05_selection_api',max:2});
 const make=(pool:Pool,manifest:SelectionSchemaManifest)=>createAttestedPostgresAccountSelectionHandler({pool,schemaManifest:manifest,authenticate:async req=>req.headers.get('authorization')==='Bearer A'?A:req.headers.get('authorization')==='Bearer B'?B:null,authorizeWrite:async()=>true});
 const handler=make(api,approved);
 async function call(method='GET',who='A',v=0,codes=empty(),h=handler){
   const res=await h(new Request('http://localhost/api/account/selections',{method,headers:{authorization:'Bearer '+who,'content-type':'application/json'},...(method==='PUT'?{body:JSON.stringify({expectedVersion:v,codes})}:{})}));return {status:res.status,body:await res.json() as any};
 }
 assert.throws(()=>make(api!,undefined as any));count++;
 eq((await call()).status,200,'attested role load');
 eq((await call('PUT','A',0,{...empty(),compare:['lo-123']})).status,200,'attested role save');
 eq((await call('GET','B')).body.snapshot.codes,empty(),'B isolation');
 eq((await call('GET','A')).body.snapshot.version,1,'A version');
 eq((await call('GET','A',0,empty(),make(admin,approved))).status,503,'privileged role rejected');
 eq((await call('GET','A',0,empty(),make(api,{...approved,fingerprint:'0'.repeat(64)}))).status,503,'unapproved digest denied');
 eq((await call('GET','A',0,empty(),make(api,{...approved,postgresMajor:99}))).status,503,'version mismatch denied');
 const service=await api.connect();
 try{
   eq((await service.query('SELECT count(*)::int AS n FROM public.tlc_account_selections')).rows[0].n,0,'context reset after transaction');
   await service.query('BEGIN');await service.query("SELECT set_config('tlc.selection_account','schema-B',true)");
   eq((await service.query('SELECT count(*)::int AS n FROM public.tlc_account_selections')).rows[0].n,0,'RLS B hides A');
   await service.query('ROLLBACK');
   await reject(()=>service.query("UPDATE public.tlc_properties SET availability_status='Sold'"),'no inventory mutation');
   await reject(()=>service.query("UPDATE public.tlc_selection_session_authority SET revoked_at=clock_timestamp()"),'no session revocation mutation');
   await reject(()=>service.query('ALTER TABLE public.tlc_properties DISABLE TRIGGER tlc_selection_identity_writer_v1'),'no trigger bypass');
   await reject(()=>service.query("SET session_replication_role='replica'"),'no replication bypass');
 }finally{service.release();}
 const denied=async(sql:string,restore:string,label:string)=>{
   await admin!.query(sql);
   const res=await call('PUT','A',1,{...empty(),favorites:['lo-123']});
   eq(res.status,503,label);eq(res.body,{ok:false,code:'SELECTIONS_UNAVAILABLE'},label+' sanitized');
   await admin!.query(restore);
   eq((await call()).body.snapshot.version,1,label+' no write');
 };
 await denied("CREATE OR REPLACE FUNCTION public.tlc_selection_lock_keys_v1(keys text[],shared_lock boolean) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN NULL; END $$",lockDefinition,'changed lock function body');
 await denied("ALTER TABLE public.tlc_properties DISABLE TRIGGER tlc_selection_identity_writer_v1","ALTER TABLE public.tlc_properties ENABLE ALWAYS TRIGGER tlc_selection_identity_writer_v1",'disabled writer trigger');
 await denied("DROP INDEX public.tlc_selection_payload_id_v1; CREATE INDEX tlc_selection_payload_id_v1 ON public.tlc_properties(id)","DROP INDEX public.tlc_selection_payload_id_v1; CREATE INDEX tlc_selection_payload_id_v1 ON public.tlc_properties ((payload->>'id'))",'same-name wrong index definition');
 await denied("ALTER TABLE public.tlc_properties DROP CONSTRAINT tlc_selection_id_domain_v1; ALTER TABLE public.tlc_properties ADD CONSTRAINT tlc_selection_id_domain_v1 CHECK(true)","ALTER TABLE public.tlc_properties DROP CONSTRAINT tlc_selection_id_domain_v1; ALTER TABLE public.tlc_properties ADD CONSTRAINT tlc_selection_id_domain_v1 CHECK(length(id) BETWEEN 1 AND 128 AND jsonb_typeof(payload->'id') IS NOT DISTINCT FROM 'string' AND length(payload->>'id') BETWEEN 1 AND 128)",'same-name weakened constraint');
 await denied("ALTER POLICY selection_read ON public.tlc_account_selections USING(true)","ALTER POLICY selection_read ON public.tlc_account_selections USING(account_id=current_setting('tlc.selection_account',true))",'RLS policy drift');
 await denied("ALTER TABLE public.tlc_account_selections DISABLE ROW LEVEL SECURITY","ALTER TABLE public.tlc_account_selections ENABLE ROW LEVEL SECURITY",'RLS disabled');
 await denied("GRANT SELECT ON public.tlc_account_selections TO authenticated","REVOKE SELECT ON public.tlc_account_selections FROM authenticated",'authenticated direct grant');
 await denied("GRANT SELECT(codes) ON public.tlc_account_selections TO PUBLIC","REVOKE SELECT(codes) ON public.tlc_account_selections FROM PUBLIC",'PUBLIC column grant');
 await denied("GRANT EXECUTE ON FUNCTION public.tlc_selection_lock_keys_v1(text[],boolean) TO PUBLIC","REVOKE EXECUTE ON FUNCTION public.tlc_selection_lock_keys_v1(text[],boolean) FROM PUBLIC",'PUBLIC function exposure');
 await denied("GRANT UPDATE(status) ON public.tlc_user_profiles TO segment05_selection_api","REVOKE UPDATE(status) ON public.tlc_user_profiles FROM segment05_selection_api",'excess profile write');
 await denied("GRANT UPDATE ON public.tlc_properties TO segment05_selection_api","REVOKE UPDATE ON public.tlc_properties FROM segment05_selection_api",'inventory write grant');
 await denied("GRANT CREATE ON SCHEMA public TO segment05_selection_api","REVOKE CREATE ON SCHEMA public FROM segment05_selection_api",'schema create grant');
 await admin.query("UPDATE public.tlc_selection_session_authority SET revoked_at=clock_timestamp() WHERE account_id='schema-A'");
 eq((await call()).status,403,'persisted revocation with attestation');
 await admin.query("UPDATE public.tlc_selection_session_authority SET revoked_at=NULL WHERE account_id='schema-A'");
 await add({...listing,id:'alias',propertyCode:'lo-123'});
 await add({...listing,propertyCode:'LO-789'},'collision-id');
 const preflight=await admin.connect();
 try{eq(await inspectSelectionIdentityCompatibility(preflight),{total:3,invalid_codes:0,invalid_ids:0,mismatches:1,duplicate_code_groups:1,duplicate_id_groups:1},'aggregate legacy collisions detected');}finally{preflight.release();}
 eq((await call('PUT','B',0,{...empty(),compare:['lo-123']})).status,503,'related conflicting identity withheld');
 eq((await call('GET','B')).body.snapshot.version,0,'B no write');
 console.log(`${count} schema attestation PostgreSQL assertions passed`);
}finally{await api?.end();await admin?.end();await root.end();}
