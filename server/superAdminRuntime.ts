import type {Pool,PoolClient} from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {createOperationalInventoryReader} from './superAdminCanonicalInventoryReader.js';
import {createTransactionalPublicationRepository} from './superAdminPublicationPostgres.js';
import {executePublication,publicationEvidenceDigest,type PublicationActor,type PublicationAudit,type PublicationContinuity,type PublicationEvidence} from './superAdminTransactionalPublication.js';
import {UserRole} from '../src/types/tlc.js';
import {resolveAuthoritativeRole,type AuthenticatedPrincipal} from './roles.js';

const SHEET='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
type Mode='read'|'lock';
type Root=Readonly<{kind:'root';evidence:PublicationEvidence;observationId:string}>;
type Child=Readonly<{kind:'child';event:PublicationContinuity;audit:PublicationAudit}>;
export type EvidenceRecord=Root|Child;
export interface AuthorizedEvidenceRepository {
  // Read exact persisted version, never a latest-row or property-payload fallback.
  // Lock mode must retain locks on the SAME transaction client through commit.
  readRecord(client:PoolClient,id:string,version:string,mode:Mode):Promise<EvidenceRecord|null>;
  readCurrentRevision(client:PoolClient,sheetId:string,mode:Mode):Promise<string|null>;
  readActor(client:PoolClient,id:string,mode:Mode):Promise<PublicationActor|null>;
  appendChild(client:PoolClient,event:PublicationContinuity):Promise<PublicationContinuity|null>;
  readChild(client:PoolClient,id:string,version:string):Promise<PublicationContinuity|null>;
}
export type RuntimeApproval=Readonly<{scope:'isolated-non-production';sheetId:string;
  repositoryContract:'publication-lineage-v1';reviewId:string}>;
type Dependencies={approval:RuntimeApproval;inventoryPool:Pick<Pool,'connect'>;publicationPool:Pick<Pool,'connect'>;
  evidence:AuthorizedEvidenceRepository;clock?:()=>Date;maxRows?:number;connectTimeoutMs?:number};
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v);
const version=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const eq=(a:unknown,b:unknown)=>isDeepStrictEqual(a,b);
const readRoles=new Set([UserRole.ADMIN,UserRole.SUPER_ADMIN,UserRole.COMMERCIAL_MANAGER]);

/** Trusted repository boundary. A digest validates lineage content, not authenticity
 * of the root observation. Production requires separately approved root ingestion,
 * immutable history, audit linkage, privileges and source revision high-water locks. */
export async function resolvePublicationLineage(repo:AuthorizedEvidenceRepository,client:PoolClient,
  target:{id:string;code:string;version:string;projectId?:string;sourceRef?:string},mode:Mode,clock:()=>Date):Promise<PublicationEvidence|null>{
  if(!identifier(target.id)||typeof target.code!=='string'||!target.code||!version(target.version))return null;
  const start=clock().getTime();
  const revision=await repo.readCurrentRevision(client,SHEET,mode);
  if(typeof revision!=='string'||!revision.trim()||!Number.isFinite(start))return null;
  let cursor=target.version;let head:PublicationEvidence|null=null;
  let expectedParent:PublicationContinuity|null=null;
  const seen=new Set<string>();
  // Bound traversal; require fresh authoritative re-observation for deeper chains.
  for(let depth=0;depth<32;depth++){
    if(seen.has(cursor))return null;seen.add(cursor);
    const record=await repo.readRecord(client,target.id,cursor,mode);
    if(!record)return null;
    const e=record.kind==='root'?record.evidence:record.kind==='child'?record.event.evidence:null;
    if(!e?.source||!e.price)return null;
    const s=e.source,p=e.price;
    if(s.sheetId!==SHEET||s.propertyId!==target.id||s.propertyCode!==target.code||s.propertyVersion!==cursor||
      s.revision!==revision||s.currentRevision!==revision||s.disposition!=='eligible'||!hash(s.rowDigest)||
      !identifier(s.projectId)||s.projectId!==target.projectId||s.sourceRef!==target.sourceRef||!/^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9][0-9]+)$/.test(s.sourceRef)||
      !Number.isFinite(s.capturedAt)||s.capturedAt>start||start-s.capturedAt>900000||
      p.propertyId!==target.id||p.propertyCode!==target.code||p.version!==cursor||p.currency!=='INR')return null;
    if(expectedParent){
      if(expectedParent.parentDigest!==publicationEvidenceDigest(e)||
        !eq(expectedParent.evidence,{source:{...s,propertyVersion:expectedParent.afterVersion},price:{...p,version:expectedParent.afterVersion}}))return null;
    }
    head??=structuredClone(e);
    if(record.kind==='root'){
      if(!identifier(record.observationId))return null;
      if(await repo.readCurrentRevision(client,SHEET,mode)!==revision)return null;
      const end=clock().getTime();
      if(!Number.isFinite(end)||end<start||end-s.capturedAt>900000)return null;
      return head;
    }
    const child=record.event,audit=record.audit;
    if(child.propertyId!==target.id||child.afterVersion!==cursor||!version(child.beforeVersion)||child.beforeVersion>=cursor||
      child.sourceRevision!==revision||!hash(child.parentDigest)||!identifier(child.publicationAuditId)||
      !audit||audit.id!==child.publicationAuditId||audit.propertyId!==target.id||audit.action!=='publish'||
      audit.beforeVersion!==child.beforeVersion||audit.afterVersion!==cursor||audit.afterEligible!==true||
      audit.sourceRevision!==revision||audit.continuityDigest!==publicationEvidenceDigest(child))return null;
    expectedParent=child;cursor=child.beforeVersion;
  }
  return null;
}
/** Non-production composition only. No process.env, pool creation, startup wiring,
 * schema provisioning or fallback. Approval object is an explicit reviewed
 * dependency, NOT credential attestation or a production authorization grant. */
export function createSuperAdminRuntime(deps:Dependencies){
  const a=deps?.approval,r=deps?.evidence;
  if(!a||a.scope!=='isolated-non-production'||a.sheetId!==SHEET||a.repositoryContract!=='publication-lineage-v1'||
    !identifier(a.reviewId)||typeof deps.inventoryPool?.connect!=='function'||typeof deps.publicationPool?.connect!=='function'||
    deps.inventoryPool===deps.publicationPool||!r||
    !['readRecord','readCurrentRevision','readActor','appendChild','readChild'].every(k=>typeof r[k as keyof AuthorizedEvidenceRepository]==='function'))
    throw Error('Incomplete or unauthorized operational runtime configuration');
  const clock=deps.clock??(()=>new Date());
  // Bind ports once; later mutation of configuration cannot switch authority.
  const repo:AuthorizedEvidenceRepository=Object.freeze({readRecord:r.readRecord.bind(r),readCurrentRevision:r.readCurrentRevision.bind(r),
    readActor:r.readActor.bind(r),appendChild:r.appendChild.bind(r),readChild:r.readChild.bind(r)});
  const reader=createOperationalInventoryReader(deps.inventoryPool,{
    maxRows:deps.maxRows,connectTimeoutMs:deps.connectTimeoutMs,
    authorizeScope:async(client,scope)=>{
      const actor=await repo.readActor(client,scope.actorId,'read');
      return !!actor&&actor.id===scope.actorId&&actor.status==='Active'&&readRoles.has(actor.role)&&
        ['Commercial','All Businesses'].includes(actor.division)&&typeof actor.email==='string'&&resolveAuthoritativeRole(actor.role,actor.email)===actor.role;
    },
    readPriceEvidence:async(client,ids)=>{
      const result=[];
      for(const identity of ids){
        const e=await resolvePublicationLineage(repo,client,identity,'read',clock);
        if(!e)throw Error('Missing canonical evidence');
        result.push(e.price);
      }
      return result;
    }
  });
  const publication=createTransactionalPublicationRepository(deps.publicationPool,{
    connectTimeoutMs:deps.connectTimeoutMs,
    lockActor:(client,id)=>repo.readActor(client,id,'lock'),
    lockEvidence:async(client,row)=>{
      const p=row.property;
      return resolvePublicationLineage(repo,client,{id:p.id,code:p.propertyCode,version:row.version,projectId:p.projectId,sourceRef:p.sourceRef},'lock',clock);
    },
    appendContinuity:(client,event)=>repo.appendChild(client,event),
    readContinuity:(client,id,v)=>repo.readChild(client,id,v)
  });
  return Object.freeze({
    operationalReader:Object.freeze({readInventory:reader}),
    publish:(principal:AuthenticatedPrincipal|null|undefined,command:unknown)=>executePublication(publication,principal,command,clock)
  });
}
