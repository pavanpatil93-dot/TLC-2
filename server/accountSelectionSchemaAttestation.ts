import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';

/** Approved offline manifest. Never auto-enroll the connected database.
 * Fingerprint includes catalog-rendered definitions, not just object names. */
export interface SelectionSchemaManifest{version:1;postgresMajor:number;serviceRole:string;fingerprint:string;}
const tables=['tlc_user_profiles','tlc_properties','tlc_selection_session_authority','tlc_account_selections'];
const privateTables=['tlc_selection_session_authority','tlc_account_selections'];
const functions=['tlc_selection_lock_keys_v1','tlc_selection_identity_writer_v1'];
const catalogSQL=`
WITH rels AS (SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])),
funcs AS (
 SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE (n.nspname='public' AND p.proname=ANY($2::text[]))
 OR p.oid IN (SELECT tgfoid FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM rels) AND NOT tgisinternal)
)
SELECT current_setting('server_version_num')::int/10000 AS major,
 jsonb_build_object(
 'tables',(SELECT jsonb_agg(jsonb_build_object('name',relname,'kind',relkind,'owner',pg_get_userbyid(relowner),'rls',relrowsecurity,'force',relforcerowsecurity) ORDER BY relname) FROM rels),
 'columns',(SELECT jsonb_agg(jsonb_build_array(r.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid),a.attcollation::regcollation::text) ORDER BY r.relname,a.attnum) FROM rels r JOIN pg_attribute a ON a.attrelid=r.oid LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum WHERE a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT jsonb_agg(jsonb_build_array(r.relname,c.conname,c.contype,c.convalidated,c.condeferrable,c.condeferred,pg_get_constraintdef(c.oid,false)) ORDER BY r.relname,c.conname) FROM rels r JOIN pg_constraint c ON c.conrelid=r.oid),
 'indexes',(SELECT jsonb_agg(jsonb_build_array(r.relname,c.relname,i.indisvalid,i.indisready,i.indisunique,i.indisprimary,pg_get_indexdef(i.indexrelid)) ORDER BY r.relname,c.relname) FROM rels r JOIN pg_index i ON i.indrelid=r.oid JOIN pg_class c ON c.oid=i.indexrelid),
 'triggers',(SELECT jsonb_agg(jsonb_build_array(r.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,false)) ORDER BY r.relname,t.tgname) FROM rels r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal),
 'functions',(SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_userbyid(p.proowner),p.prosecdef,pg_get_functiondef(p.oid)) ORDER BY p.oid::regprocedure::text) FROM funcs p),
 'policies',(SELECT jsonb_agg(jsonb_build_array(r.relname,p.polname,p.polcmd,p.polpermissive,ARRAY(SELECT CASE WHEN x=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END FROM unnest(p.polroles) x ORDER BY 1),pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY r.relname,p.polname) FROM rels r JOIN pg_policy p ON p.polrelid=r.oid)
 ) AS definitions`;
function canonical(v:unknown):string{
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical((v as Record<string,unknown>)[k])).join(',')+'}';
}
/** Operator-side read-only inspection. Call with search_path=pg_catalog in a
 * trusted reviewed baseline transaction; never call to self-approve at startup. */
export async function inspectSelectionSchema(client:PoolClient){
 const result=await client.query<{major:number;definitions:any}>(catalogSQL,[tables,functions]);
 const {major,definitions}=result.rows[0];
 if(definitions.tables?.length!==4||definitions.functions?.length<2||!definitions.triggers?.length)throw Error('Selection schema incomplete');
 return {major,definitions,fingerprint:createHash('sha256').update(canonical(definitions)).digest('hex')};
}
export function validSelectionManifest(v:unknown):v is SelectionSchemaManifest{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==4)return false;
 const m=v as SelectionSchemaManifest;
 return m.version===1&&Number.isInteger(m.postgresMajor)&&m.postgresMajor>=16&&typeof m.serviceRole==='string'&&/^[a-z_][a-z0-9_]{0,62}$/.test(m.serviceRole)&&typeof m.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(m.fingerprint);
}
/** This role is a trusted server, not a public DB client. RLS session context
 * is set by the authenticated server; never expose this credential to clients.
 * Deny privileged roles/membership, broad writes, public/private-table grants
 * and absent RLS. Exact policy expressions are covered by the manifest. */
async function assertPrivileges(client:PoolClient,serviceRole:string){
 const role=await client.query<{safe:boolean}>(`SELECT
 current_user=$1 AND session_user=$1 AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole
 AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
 AND NOT has_schema_privilege(current_user,'public','CREATE')
 AND NOT has_database_privilege(current_user,current_database(),'CREATE')
 AND NOT has_parameter_privilege(current_user,'session_replication_role','SET') AS safe
 FROM pg_roles r WHERE r.rolname=current_user`,[serviceRole]);
 if(role.rows[0]?.safe!==true)throw Error('Selection database role unsafe');
 const rel=await client.query<{name:string;safe:boolean}>(`SELECT c.relname AS name,
 c.relkind='r' AND c.relrowsecurity AND NOT pg_has_role(current_user,c.relowner,'MEMBER')
 AND (NOT(c.relname=ANY($2::text[])) OR c.relforcerowsecurity)
 AND NOT has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT has_any_column_privilege(current_user,c.oid,'REFERENCES')
 AND CASE WHEN c.relname='tlc_properties' THEN
   has_table_privilege(current_user,c.oid,'SELECT') AND NOT has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE')
 ELSE NOT has_table_privilege(current_user,c.oid,'INSERT,UPDATE') END AS safe
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])`,[tables,privateTables]);
 if(rel.rows.length!==4||rel.rows.some(x=>x.safe!==true))throw Error('Selection table privilege mismatch');
 const allowed:Record<string,{read:string[];insert:string[];update:string[]}>={
  tlc_user_profiles:{read:['user_id','role','status'],insert:[],update:['user_id']},
  tlc_selection_session_authority:{read:['account_id','session_digest','expires_at','revoked_at'],insert:[],update:['account_id']},
  tlc_account_selections:{read:['account_id','version','codes'],insert:['account_id','version','codes'],update:['version','codes']}
 };
 const cols=await client.query<{name:string;col:string;r:boolean;i:boolean;u:boolean}>(`SELECT c.relname AS name,a.attname AS col,
 has_column_privilege(current_user,c.oid,a.attnum,'SELECT') AS r,
 has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AS i,
 has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AS u
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
 WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped`,[Object.keys(allowed)]);
 for(const [name,policy] of Object.entries(allowed)){
   const rows=cols.rows.filter(x=>x.name===name);
   for(const field of [...policy.read,...policy.insert,...policy.update])if(!rows.some(x=>x.col===field))throw Error('Selection column missing');
   if(rows.some(x=>x.r!==policy.read.includes(x.col)||x.i!==policy.insert.includes(x.col)||x.u!==policy.update.includes(x.col)))throw Error('Selection column privilege mismatch');
 }
 const exposed=await client.query<{safe:boolean}>(`WITH rel AS (SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])),
 external AS (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))
 SELECT NOT EXISTS(SELECT 1 FROM rel r CROSS JOIN external e WHERE
 has_table_privilege(e.oid,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(e.oid,r.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
 AND NOT EXISTS(SELECT 1 FROM rel r CROSS JOIN LATERAL aclexplode(coalesce(r.relacl,acldefault('r',r.relowner))) a WHERE a.grantee=0)
 AND NOT EXISTS(SELECT 1 FROM rel r JOIN pg_attribute c ON c.attrelid=r.oid CROSS JOIN LATERAL aclexplode(c.attacl) a WHERE a.grantee=0)
 AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 WHERE n.nspname='public' AND p.proname=ANY($2::text[]) AND a.grantee=0)
 AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN external e
 WHERE n.nspname='public' AND p.proname=ANY($2::text[]) AND has_function_privilege(e.oid,p.oid,'EXECUTE'))
 AND EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='tlc_selection_lock_keys_v1' AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AS safe`,[privateTables,functions]);
 if(exposed.rows[0]?.safe!==true)throw Error('Selection private objects exposed');
}
/** Exact manifest comparison and capability checks on the very same client
 * as the selection transaction. No DDL. Concurrent privileged DDL is outside
 * this contract: controlled migrations and privilege isolation are required. */
export async function assertSelectionSchema(client:PoolClient,manifest:SelectionSchemaManifest){
 if(!validSelectionManifest(manifest))throw Error('Selection schema approval missing');
 await client.query("SET LOCAL search_path=pg_catalog");
 const current=await inspectSelectionSchema(client);
 if(current.major!==manifest.postgresMajor||current.fingerprint!==manifest.fingerprint)throw Error('Selection schema fingerprint mismatch');
 await assertPrivileges(client,manifest.serviceRole);
}
/** Aggregate-only preflight, for an authorized operator with full visibility.
 * No identifiers or raw payloads returned. This is not a cleanup operation. */
export async function inspectSelectionIdentityCompatibility(client:PoolClient){
 const result=await client.query(`WITH rows AS (
 SELECT id,property_code,payload->>'id' AS payload_id,payload->>'propertyCode' AS payload_code,
 payload->>'verificationStatus' AS payload_verification,payload->>'availabilityStatus' AS payload_availability,
 verification_status,availability_status,jsonb_typeof(payload->'id') AS id_type,jsonb_typeof(payload->'propertyCode') AS code_type
 FROM public.tlc_properties
 ), keys AS (SELECT id,lower(property_code COLLATE "C") AS code FROM rows UNION SELECT id,lower(payload_code COLLATE "C") FROM rows),
 identities AS (SELECT id,id AS identity FROM rows UNION SELECT id,payload_id FROM rows)
 SELECT count(*)::int AS total,
 count(*) FILTER(WHERE property_code COLLATE "C" !~ '^[A-Za-z]{2,12}-[A-Za-z0-9-]{1,48}$' OR code_type IS DISTINCT FROM 'string' OR payload_code COLLATE "C" !~ '^[A-Za-z]{2,12}-[A-Za-z0-9-]{1,48}$')::int AS invalid_codes,
 count(*) FILTER(WHERE length(id) NOT BETWEEN 1 AND 128 OR id_type IS DISTINCT FROM 'string' OR length(payload_id) NOT BETWEEN 1 AND 128)::int AS invalid_ids,
 count(*) FILTER(WHERE id IS DISTINCT FROM payload_id OR property_code IS DISTINCT FROM payload_code OR verification_status IS DISTINCT FROM payload_verification OR availability_status IS DISTINCT FROM payload_availability)::int AS mismatches,
 (SELECT count(*)::int FROM (SELECT code FROM keys WHERE code IS NOT NULL GROUP BY code HAVING count(*)>1) d) AS duplicate_code_groups,
 (SELECT count(*)::int FROM (SELECT identity FROM identities WHERE identity IS NOT NULL GROUP BY identity HAVING count(*)>1) d) AS duplicate_id_groups FROM rows`);
 return result.rows[0];
}
