import type { PropertyItem, PropertyMediaItem } from '../src/types/tlc.js';
import type { TlcDataRepository } from './db.js';
import { isTestOrDummyListing } from './projections.js';
import { primaryAmountForProperty } from '../src/utils/calculations.js';

// Candidate-only public-read policy. Evidence must come from a server-owned
// authorized source adapter, never from HTTP bodies or property payload flags.
export const STRICT_GIA_ID = 'prj-cp-0197';
export const GIA_SOURCE_SHEET = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
export interface GiaSourceRow {
  code: string; ref: string; projectId: string;
  verification: string; approval: string; availability: string;
}
export interface GiaTrustedEvidence {
  sheetId: string; revision: string; currentRevision: string; driveVersion?: string; fetchedAt: string;
  complete: boolean; canonicalProjectCount: number;
  rows: readonly GiaSourceRow[];
  projectMediaGrants?: readonly { assetId: string; projectId: string; url: string; permissionEvidenceId: string }[];
}
export type GiaEvidenceProvider = () => Promise<GiaTrustedEvidence | null>;
const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const name = (v: unknown) => norm(v).replace(/[^a-z0-9]+/g,' ').trim();
const knownId = (v: unknown) => ['prj-cp-0197','cp-0197','prj-cp-0135','cp-0135','prj-cp-0396','cp-0396'].includes(norm(v));
const knownName = (v: unknown) => /^(?:gera|geras|gera s) imperium alpha(?: |$)/.test(name(v));
const validRow=(r:unknown):r is GiaSourceRow=>!!r&&typeof r==='object'&&['code','ref','projectId','verification','approval','availability'].every(k=>typeof (r as Record<string,unknown>)[k]==='string');
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
export function isFreshGiaEvidence(e: GiaTrustedEvidence | null | undefined, now=Date.now()): e is GiaTrustedEvidence {
  if (!e || e.sheetId !== GIA_SOURCE_SHEET || e.complete !== true || e.canonicalProjectCount !== 1 || !Array.isArray(e.rows) || e.rows.length>100000 || !e.rows.every(validRow)) return false;
  const fetched = Date.parse(e.fetchedAt), revision = Date.parse(e.revision);
  return typeof e.revision === 'string' && e.revision === e.currentRevision && Number.isFinite(revision) &&
    Number.isFinite(fetched) && fetched <= now && revision <= fetched && now-fetched <= 15*60*1000;
}
function index<T>(rows: readonly T[], key: (r:T)=>string): Map<string,T[]> {
  const result=new Map<string,T[]>();
  for(const row of rows){const k=key(row);if(!k)continue;const entries=result.get(k);if(entries)entries.push(row);else result.set(k,[row]);}
  return result;
}
function lookupIndex(rows: readonly PropertyItem[]) {
  const result=new Map<string,PropertyItem[]>();
  for(const row of rows)for(const k of new Set([norm(row.id),norm(row.propertyCode)])){
    if(!k)continue;const entries=result.get(k);if(entries)entries.push(row);else result.set(k,[row]);
  }
  return result;
}
function buildIndexes(all: readonly PropertyItem[], evidence?: GiaTrustedEvidence | null) {
  const sourceRows=Array.isArray(evidence?.rows)?evidence.rows.filter(validRow):[];
  const giaRows=sourceRows.filter(r=>r.projectId==='CP-0197');
  return {
    codes:index(all,r=>norm(r.propertyCode)),ids:index(all,r=>norm(r.id)),refs:index(all,r=>String(r.sourceRef??'')),
    lookup:lookupIndex(all),sourceCodes:index(sourceRows,r=>norm(r.code)),sourceRefs:index(sourceRows,r=>r.ref),
    giaCodes:new Set(giaRows.map(r=>norm(r.code)).filter(Boolean)),giaRefs:new Set(giaRows.map(r=>r.ref).filter(Boolean))
  };
}
type Indexes=ReturnType<typeof buildIndexes>;
function relatedIndexed(item:PropertyItem,x:Indexes) {
  return knownId(item.projectId)||knownName(item.projectName)||x.giaCodes.has(norm(item.propertyCode))||x.giaRefs.has(String(item.sourceRef??''));
}
// Name/alias/source evidence only quarantines possible GIA rows.
export function isGiaRelated(item: PropertyItem, evidence?: GiaTrustedEvidence | null) {
  return relatedIndexed(item,buildIndexes([],evidence));
}
export function strictGiaEligible(item: PropertyItem, all: readonly PropertyItem[], evidence?: GiaTrustedEvidence | null, now=Date.now()): boolean {
  return eligibleIndexed(item,buildIndexes(all,evidence),isFreshGiaEvidence(evidence,now));
}
function eligibleIndexed(item:PropertyItem,x:Indexes,fresh:boolean):boolean {
  if(!fresh)return false;
  const code=norm(item.propertyCode),ref=item.sourceRef,id=norm(item.id);
  if(!code||!id||!ref||!/^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9]\d+)$/.test(ref))return false;
  if(x.codes.get(code)?.length!==1||x.ids.get(id)?.length!==1||x.refs.get(ref)?.length!==1||
     x.lookup.get(id)?.length!==1||x.lookup.get(code)?.length!==1||
     x.codes.get(code)?.[0]!==item||x.ids.get(id)?.[0]!==item||x.refs.get(ref)?.[0]!==item)return false;
  const byCode=x.sourceCodes.get(code),byRef=x.sourceRefs.get(ref);
  if(byCode?.length!==1||byRef?.length!==1||byCode[0]!==byRef[0]||byCode[0].code!==item.propertyCode)return false;
  const s=byCode[0];
  return item.projectId===STRICT_GIA_ID && s.projectId==='CP-0197' && item.portfolio==='Commercial' &&
    ['Off Lease','Off Out','Shop Lease','Shop Out','Pre - Leased'].includes(item.tab) &&
    ['lease','sale','pre-leased','pre-leased sale'].includes(norm(item.transactionType)) &&
    item.verificationStatus==='Verified' && item.approvalStatus==='Approved' && item.availabilityStatus==='Available' &&
    item.archiveStatus==='Active' && item.sourceMissingFromMasterSheet===false &&
    s.verification==='Confirmed / Verified' && s.approval==='Approved for Publication' && s.availability==='Available' &&
    !isTestOrDummyListing(item) && !!norm(item.projectName) && !!norm(item.location) &&
    positive(item.priceOrRent) && positive(primaryAmountForProperty(item)) &&
    [item.carpetAreaSqFt,item.builtUpAreaSqFt,item.saleableAreaSqFt].some(positive);
}
export function strictGiaProjectMedia(media: PropertyMediaItem, evidence: GiaTrustedEvidence | null | undefined, now=Date.now()): boolean {
  if (!isFreshGiaEvidence(evidence,now)) return false;
  if(media.projectId!==STRICT_GIA_ID||media.scope!=='PROJECT'||media.approvalStatus!=='Approved'||media.approvedForPublic!==true)return false;
  const grants=Array.isArray(evidence.projectMediaGrants)?evidence.projectMediaGrants.filter(g=>g&&g.assetId===media.id):[];
  return grants.length===1&&grants[0].projectId===STRICT_GIA_ID&&grants[0].url===media.url&&!!norm(grants[0].permissionEvidenceId);
}
// A per-handler snapshot wrapper: all public list/detail/OG/enquiry reads use
// the same full population; normal private/admin repository methods are untouched.
// Provider failure denies GIA only; no production provider is implemented here.
export interface GiaRepositorySnapshotOptions {
  now?:()=>number; timeoutMs?:number; maxAgeMs?:number;
  // Optional authoritative repository adapter; must attest a complete full-population
  // snapshot with server-side acquisition timestamp. Never accept request fields.
  readSnapshot?:(signal:AbortSignal)=>Promise<{items:PropertyItem[];readAt:string;complete:boolean}>;
  assertEvidenceCurrent?:(evidence:GiaTrustedEvidence,signal:AbortSignal)=>Promise<void>;
}
export async function createGiaPublicReadRepository(db:TlcDataRepository, provider?:GiaEvidenceProvider, options:GiaRepositorySnapshotOptions={}):Promise<TlcDataRepository> {
  const clock=options.now??Date.now, started=clock();
  const bound=(v:number|undefined,d:number,max:number)=>Number.isFinite(v)&&v!>0?Math.max(1,Math.min(Math.floor(v!),max)):d;
  const timeout=bound(options.timeoutMs,5000,15000),maxAge=bound(options.maxAgeMs,10000,60000);
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  const limit=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('GIA repository snapshot unavailable'));},timeout);});
  let snapshot:{items:PropertyItem[];readAt:string;complete:boolean},evidence:GiaTrustedEvidence|null;
  try{
    [snapshot,evidence]=await Promise.race([Promise.all([
      options.readSnapshot?options.readSnapshot(controller.signal):db.listProperties().then(items=>({items,readAt:new Date(started).toISOString(),complete:true})),
      provider?Promise.resolve().then(provider).catch(()=>null):Promise.resolve(null)
    ]),limit]);
  }finally{clearTimeout(timer!);}
  const now=clock(),readAt=Date.parse(snapshot?.readAt);
  if(!snapshot||snapshot.complete!==true||!Array.isArray(snapshot.items)||snapshot.items.length>100000||
    snapshot.items.some(r=>!r||typeof r!=='object'||typeof r.id!=='string'||typeof r.propertyCode!=='string')||
    !Number.isFinite(readAt)||readAt>now||now-readAt>maxAge||now<started||now-started>timeout)throw Error('GIA repository snapshot unavailable');
  // Clone so a later upstream mutation cannot alter a verified request snapshot.
  const all=structuredClone(snapshot.items);
  const e=evidence?structuredClone(evidence):null;
  const x=buildIndexes(all,e),fresh=isFreshGiaEvidence(e,now);
  const related=all.filter(r=>relatedIndexed(r,x));
  const relatedIds=new Set(related.map(r=>r.id)),relatedCodes=new Set(related.map(r=>norm(r.propertyCode)).filter(Boolean));
  const allowed=all.filter(r=>!relatedIndexed(r,x)||eligibleIndexed(r,x,fresh));
  const allowedSet=new Set(allowed);
  const usable=()=>{const t=clock();if(t<now||t-readAt>maxAge)throw Error('GIA repository snapshot unavailable');return t;};
  const current=async()=>{
    const t=usable();
    if(!isFreshGiaEvidence(e,t))return false;
    if(!options.assertEvidenceCurrent)return true;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    const limit=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('GIA evidence unavailable'));},Math.max(1,Math.min(timeout,maxAge-(t-readAt))));});
    try{await Promise.race([options.assertEvidenceCurrent(e,controller.signal),limit]);return isFreshGiaEvidence(e,usable());}
    catch{return false;}finally{clearTimeout(timer!);}
  };
  const stillAllowed=(r:PropertyItem,sourceFresh:boolean)=>allowedSet.has(r)&&(!relatedIndexed(r,x)||sourceFresh);
  return {
    ...db,
    listProperties:async()=>{const sourceFresh=await current();usable();return structuredClone(allowed.filter(r=>stillAllowed(r,sourceFresh)));},
    getPropertyByIdOrCode:async(key:string)=>{
      usable();const matches=x.lookup.get(norm(key))??[];
      if(matches.length!==1||!allowedSet.has(matches[0]))return null;
      const sourceFresh=relatedIndexed(matches[0],x)?await current():true;usable();
      return stillAllowed(matches[0],sourceFresh)?structuredClone(matches[0]):null;
    },
    listCentralMedia:async()=>{
      usable();
      const media=await db.listCentralMedia(),sourceFresh=await current(),t=usable();
      return media.filter(m=>{
        const gia=knownId(m.projectId)||knownName(m.projectName)||relatedIds.has(m.propertyId??'')||relatedCodes.has(norm(m.propertyCode));
        return !gia || (sourceFresh&&strictGiaProjectMedia(m,e,t));
      });
    }
  };
}
