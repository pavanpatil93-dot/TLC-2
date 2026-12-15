import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthenticatedPrincipal } from './roles.js';

const evidenceStates = ['source_invalid','legacy_or_unverified_registration','stale_binding','revoked','incomplete','inconsistent','current'] as const;
const acknowledgementStates = ['none','legacy','current','historical'] as const;
type EvidenceState = typeof evidenceStates[number];
type AcknowledgementState = typeof acknowledgementStates[number];

export interface DeveloperVisitStatus {
  visitId: string;
  evidenceState: EvidenceState;
  acknowledgementState: AcknowledgementState;
  attendanceRevision: string | null;
  attributionRevision: string | null;
  canRequestAcknowledgement: boolean;
  brokerageEligibility: 'Not determined';
}
export interface VisitStatusRepository {
  // Must query the exact persisted profile and project scope in the same snapshot.
  readVisitStatus(actorId: string, visitId: string): Promise<unknown>;
}
export interface VisitStatusQueryExecutor {
  query(sql: string, params: readonly string[]): Promise<{rows: readonly {status: unknown}[]}>;
}
export function createVisitStatusRepository(db: VisitStatusQueryExecutor): VisitStatusRepository {
  return {
    async readVisitStatus(actorId,visitId) {
      const result = await db.query('SELECT tlc_developer_sales.read_visit_status($1::text,$2::text) AS status',[actorId,visitId]);
      if (result.rows.length !== 1) throw new Error('Unexpected visit status result');
      return result.rows[0].status;
    },
  };
}

const key = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(v);
const revision = (v: unknown): v is string | null => v === null ||
  (typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n);
const roles = ['Developer','Admin','Super Administrator'];
type Session = Pick<AuthenticatedPrincipal,'id'|'role'|'status'|'tokenVerified'>;
export const VISIT_STATUS_HEADERS = Object.freeze({
  'Cache-Control': 'private, no-store, max-age=0',
  'Pragma': 'no-cache',
  'Vary': 'Authorization, Cookie',
});

function projectStatus(raw: unknown, visitId: string, role: string): DeveloperVisitStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string,unknown>;
  if (v.visitId !== visitId || !evidenceStates.includes(v.evidenceState as EvidenceState) ||
      !acknowledgementStates.includes(v.acknowledgementState as AcknowledgementState) ||
      !revision(v.attendanceRevision) || !revision(v.attributionRevision) ||
      typeof v.canRequestAcknowledgement !== 'boolean' || v.brokerageEligibility !== 'Not determined') return null;
  const evidenceState = v.evidenceState as EvidenceState;
  const acknowledgementState = v.acknowledgementState as AcknowledgementState;
  if ((evidenceState === 'current' && (!v.attendanceRevision || !v.attributionRevision)) ||
      (acknowledgementState === 'current' && evidenceState !== 'current')) return null;
  return {visitId,evidenceState,acknowledgementState,attendanceRevision:v.attendanceRevision,
    attributionRevision:v.attributionRevision,
    canRequestAcknowledgement:role === 'Developer' && evidenceState === 'current' &&
      acknowledgementState === 'none' && v.canRequestAcknowledgement === true,
    brokerageEligibility:'Not determined'};
}

/** Isolated HTTP contract, not a mounted route. Session must come from verified
 * middleware; caller applies returned headers to EVERY response, including errors.
 * Do not accept actor ID, role, membership or evidence from the request body.
 * Status is advisory only; every write reauthorizes and checks revision CAS.
 */
export async function readDeveloperVisitStatus(repo: VisitStatusRepository, session: Session | null,
  visitId: unknown): Promise<{status: 200|400|401|404|503;headers: typeof VISIT_STATUS_HEADERS;body: DeveloperVisitStatus|{error:string}}> {
  const error = (status: 400|401|404|503, message:string) => ({status,headers:VISIT_STATUS_HEADERS,body:{error:message}});
  if (!session || session.tokenVerified !== true || !key(session.id)) return error(401,'Authentication required');
  if (session.status !== 'Active' || !roles.includes(session.role)) return error(404,'Visit not found');
  if (!key(visitId)) return error(400,'Invalid visit identifier');
  try {
    const result = await repo.readVisitStatus(session.id,visitId);
    if (result === null) return error(404,'Visit not found');
    const body = projectStatus(result,visitId,session.role);
    if (!body) return error(503,'Visit status unavailable');
    return {status:200,headers:VISIT_STATUS_HEADERS,body};
  } catch {
    return error(503,'Visit status unavailable');
  }
}

const filters = ['all','current_evidence','current_acknowledgement','historical_acknowledgement','needs_review'] as const;
type VisitFilter = typeof filters[number];
type CollectionArgs = {projectId:string;filter:VisitFilter;limit:number;after:string|null;snapshot:string|null};
type Summary = {observedVisits:number;totalVisits:number|null;currentEvidence:number;currentAcknowledgements:number;historicalAcknowledgements:number;legacyAcknowledgements:number;unacknowledged:number;needsReview:number};
export interface VisitCollection { projectId:string;items:DeveloperVisitStatus[];coverage:'complete'|'partial';nextCursor:string|null;summary:Summary }
export interface VisitCollectionRepository { list(actorId:string,args:CollectionArgs):Promise<unknown> }
export interface VisitCollectionQueryExecutor { query(sql:string,params:readonly (string|number|null)[]):Promise<{rows:readonly {status:unknown}[]}> }
export function createVisitCollectionRepository(db:VisitCollectionQueryExecutor):VisitCollectionRepository {
 return {async list(actorId,args){
  const result=await db.query('SELECT tlc_developer_sales.list_visit_status($1::text,$2::text,$3::text,$4::integer,$5::text,$6::text) AS status',[actorId,args.projectId,args.filter,args.limit,args.after,args.snapshot]);
  if(result.rows.length!==1) throw new Error('Unexpected collection result');
  return result.rows[0].status;
 }};
}
function parseCursor(value:unknown):{snapshot:string;after:string}|null {
 if(typeof value!=='string'||value.length>225||value[64]!==':')return null;
 const snapshot=value.slice(0,64),after=value.slice(65);
 return /^[a-f0-9]{64}$/.test(snapshot)&&key(after)?{snapshot,after}:null;
}
function matchesFilter(item:DeveloperVisitStatus,filter:VisitFilter) {
 return filter==='all'||(filter==='current_evidence'&&item.evidenceState==='current')||
 (filter==='current_acknowledgement'&&item.acknowledgementState==='current')||
 (filter==='historical_acknowledgement'&&['historical','legacy'].includes(item.acknowledgementState))||
 (filter==='needs_review'&&item.evidenceState!=='current');
}
function projectCollection(raw:unknown,args:CollectionArgs,role:string):VisitCollection|null {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const v=raw as Record<string,unknown>;
 if(v.projectId!==args.projectId||(v.coverage!=='complete'&&v.coverage!=='partial')||
 !Array.isArray(v.items)||v.items.length>args.limit||!v.summary||typeof v.summary!=='object')return null;
 const s=v.summary as Record<string,unknown>;
 const counts=['observedVisits','currentEvidence','currentAcknowledgements','historicalAcknowledgements','legacyAcknowledgements','unacknowledged','needsReview'] as const;
 if(counts.some(k=>!Number.isInteger(s[k])||(s[k] as number)<0||(s[k] as number)>200))return null;
 const summary:Summary={observedVisits:s.observedVisits as number,totalVisits:v.coverage==='complete'?s.observedVisits as number:null,
 currentEvidence:s.currentEvidence as number,currentAcknowledgements:s.currentAcknowledgements as number,
 historicalAcknowledgements:s.historicalAcknowledgements as number,legacyAcknowledgements:s.legacyAcknowledgements as number,
 unacknowledged:s.unacknowledged as number,needsReview:s.needsReview as number};
 if(s.totalVisits!==summary.totalVisits||summary.currentEvidence+summary.needsReview!==summary.observedVisits||
 summary.currentAcknowledgements+summary.historicalAcknowledgements+summary.legacyAcknowledgements+summary.unacknowledged!==summary.observedVisits||
 summary.currentAcknowledgements>summary.currentEvidence||v.items.length>summary.observedVisits)return null;
 const items:DeveloperVisitStatus[]=[];
 let last=args.after;
 for(const row of v.items){
  if(!row||typeof row!=='object'||!key(row.visitId))return null;
  const item=projectStatus(row,row.visitId,role);
  if(!item||!matchesFilter(item,args.filter)||(last!==null&&item.visitId<=last))return null;
  items.push(item);last=item.visitId;
 }
 if(v.nextCursor!==null){
  const next=parseCursor(v.nextCursor);
  if(!next||items.length!==args.limit||next.after!==last||(args.snapshot!==null&&next.snapshot!==args.snapshot))return null;
 }
 return {projectId:args.projectId,items,coverage:v.coverage,nextCursor:v.nextCursor as string|null,summary};
}
/** Unmounted private GET contract. Actor is derived only from trusted session.
 * Summary counts observed visits, never leads or revenue. Partial totals are null.
 * Cursor is a consistency check over a bounded project window, not a credential.
 */
export async function listDeveloperVisitStatus(repo:VisitCollectionRepository,session:Session|null,
 input:{projectId?:unknown;filter?:unknown;limit?:unknown;cursor?:unknown}):Promise<{status:200|400|401|404|409|503;headers:typeof VISIT_STATUS_HEADERS;body:VisitCollection|{error:string}}> {
 const error=(status:400|401|404|409|503,message:string)=>({status,headers:VISIT_STATUS_HEADERS,body:{error:message}});
 if(!session||session.tokenVerified!==true||!key(session.id))return error(401,'Authentication required');
 if(session.status!=='Active'||!roles.includes(session.role))return error(404,'Project not found');
 const {projectId}=input;const filter=input.filter===undefined?'all':input.filter;const limit=input.limit===undefined?25:input.limit;
 const cursor=input.cursor===undefined||input.cursor===null?null:parseCursor(input.cursor);
 if(!key(projectId)||!filters.includes(filter as VisitFilter)||typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>50||
 (input.cursor!==undefined&&input.cursor!==null&&!cursor))return error(400,'Invalid collection request');
 const args:CollectionArgs={projectId,filter:filter as VisitFilter,limit,after:cursor?.after??null,snapshot:cursor?.snapshot??null};
 try{
  const raw=await repo.list(session.id,args);
  if(raw===null)return error(404,'Project not found');
  if(raw&&typeof raw==='object'&&(raw as Record<string,unknown>).error==='stale_cursor')return error(409,'Visit data changed; restart pagination');
  const body=projectCollection(raw,args,session.role);
  return body?{status:200,headers:VISIT_STATUS_HEADERS,body}:error(503,'Visit status unavailable');
 }catch{return error(503,'Visit status unavailable');}
}

export const VISIT_SCAN_BUDGET_MS = 2000;
const CURSOR_TTL_MS = 5*60*1000;
type ScanPosition={anchor:string;hash:string;expires:number};
type ScanArgs={projectId:string;filter:VisitFilter;limit:number;after:string|null;anchorHash:string|null};
export interface VisitScanRepository {scan(actorId:string,args:ScanArgs):Promise<unknown>}
export interface VisitScanConnection {
 query(sql:string,params?:readonly (string|number|null)[]):Promise<{rows:readonly {status:unknown}[]}>;
 release(destroy?:boolean):void;
}
export interface VisitScanPool {
 // Implementation must enforce bounded pool acquisition separately.
 acquire(timeoutMs:number):Promise<VisitScanConnection>;
}
export function createVisitScanRepository(pool:VisitScanPool):VisitScanRepository {
 return {async scan(actorId,args){
  const conn=await pool.acquire(500);
  let destroy=false;
  try {
   await conn.query('BEGIN READ ONLY');
   await conn.query("SET LOCAL statement_timeout = '2000ms'");
   await conn.query("SET LOCAL lock_timeout = '500ms'");
   const result=await conn.query('SELECT tlc_developer_sales.scan_visit_status($1::text,$2::text,$3::text,$4::integer,$5::text,$6::text) AS status',[actorId,args.projectId,args.filter,args.limit,args.after,args.anchorHash]);
   if(result.rows.length!==1)throw Error('Unexpected scan result');
   await conn.query('COMMIT');
   return result.rows[0].status;
  }catch(err){
   try{await conn.query('ROLLBACK')}catch{destroy=true}
   throw err;
  }finally{conn.release(destroy)}
 }};
}
const hashKey=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
type CursorScope={actor:string;project:string;filter:VisitFilter;limit:number};
function signature(secret:Uint8Array,scope:CursorScope,payload:string){
 return createHmac('sha256',secret).update(JSON.stringify(['visit-scan-v1',scope.actor,scope.project,scope.filter,scope.limit,payload])).digest();
}
function encodeScanCursor(secret:Uint8Array,scope:CursorScope,pos:ScanPosition):string{
 const payload=Buffer.from(JSON.stringify([1,pos.anchor,pos.hash,pos.expires])).toString('base64url');
 return payload+'.'+signature(secret,scope,payload).toString('base64url');
}
function decodeScanCursor(secret:Uint8Array,scope:CursorScope,value:unknown,now:number):ScanPosition|null{
 if(typeof value!=='string'||value.length>512)return null;
 const parts=value.split('.');
 if(parts.length!==2||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))return null;
 try{
  const [payload,sig]=parts;const provided=Buffer.from(sig,'base64url');
  if(provided.toString('base64url')!==sig||provided.length!==32||!timingSafeEqual(provided,signature(secret,scope,payload)))return null;
  const bytes=Buffer.from(payload,'base64url');
  if(bytes.toString('base64url')!==payload)return null;
  const value=JSON.parse(bytes.toString('utf8'));
  if(!Array.isArray(value)||value.length!==4||value[0]!==1||!key(value[1])||!hashKey(value[2])||
    !Number.isSafeInteger(value[3])||value[3]<=now||value[3]>now+CURSOR_TTL_MS)return null;
  return {anchor:value[1],hash:value[2],expires:value[3]};
 }catch{return null}
}
export interface VisitScanPage extends VisitCollection {summaryScope:'observed_window';consistency:'per_request_snapshot'}
/** Signed, expiring, scope-bound cursors. Repeated authorized GETs are safe;
 * no one-time server nonce is persisted. Consumers must not sum window totals.
 * Runtime must provide a secret of at least 32 bytes and verified session.
 */
export async function scanDeveloperVisitStatus(repo:VisitScanRepository,session:Session|null,
 input:{projectId?:unknown;filter?:unknown;limit?:unknown;cursor?:unknown},
 config:{secret:Uint8Array;now:number}):Promise<{status:200|400|401|404|409|503;headers:typeof VISIT_STATUS_HEADERS;body:VisitScanPage|{error:string}}> {
 const error=(status:400|401|404|409|503,message:string)=>({status,headers:VISIT_STATUS_HEADERS,body:{error:message}});
 if(!session||session.tokenVerified!==true||!key(session.id))return error(401,'Authentication required');
 if(session.status!=='Active'||!roles.includes(session.role))return error(404,'Project not found');
 const project=input.projectId,filter=input.filter===undefined?'all':input.filter,limit=input.limit===undefined?25:input.limit;
 if(!key(project)||!filters.includes(filter as VisitFilter)||typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>50)return error(400,'Invalid collection request');
 if(!(config.secret instanceof Uint8Array)||config.secret.length<32||!Number.isSafeInteger(config.now)||config.now<0||config.now>Number.MAX_SAFE_INTEGER-CURSOR_TTL_MS)return error(503,'Visit status unavailable');
 const scope:CursorScope={actor:session.id,project,filter:filter as VisitFilter,limit};
 const pos=input.cursor==null?null:decodeScanCursor(config.secret,scope,input.cursor,config.now);
 if(input.cursor!=null&&!pos)return error(409,'Visit data changed; restart pagination');
 const args:ScanArgs={projectId:project,filter:scope.filter,limit,after:pos?.anchor??null,anchorHash:pos?.hash??null};
 try{
  const raw=await repo.scan(session.id,args);
  if(raw===null)return error(404,'Project not found');
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return error(503,'Visit status unavailable');
  const v=raw as Record<string,unknown>;
  if(v.error==='stale_cursor')return error(409,'Visit data changed; restart pagination');
  const page=projectCollection({...v,nextCursor:null},{projectId:project,filter:scope.filter,limit,after:args.after,snapshot:null},session.role);
  if(!page)return error(503,'Visit status unavailable');
  if(pos&&page.coverage!=='partial')return error(503,'Visit status unavailable');
  if(v.nextAnchor===null&&v.nextAnchorHash===null){
   if(!pos&&page.coverage!=='complete')return error(503,'Visit status unavailable');
   return {status:200,headers:VISIT_STATUS_HEADERS,body:{...page,summaryScope:'observed_window',consistency:'per_request_snapshot'}};
  }
  if(!key(v.nextAnchor)||!hashKey(v.nextAnchorHash)||page.coverage!=='partial'||page.summary.observedVisits===0||
    (args.after!==null&&v.nextAnchor<=args.after)||page.items.some(x=>x.visitId>(v.nextAnchor as string)))return error(503,'Visit status unavailable');
  const nextCursor=encodeScanCursor(config.secret,scope,{anchor:v.nextAnchor,hash:v.nextAnchorHash,expires:pos?.expires??config.now+CURSOR_TTL_MS});
  return {status:200,headers:VISIT_STATUS_HEADERS,body:{...page,nextCursor,summaryScope:'observed_window',consistency:'per_request_snapshot'}};
 }catch{return error(503,'Visit status unavailable')}
}
