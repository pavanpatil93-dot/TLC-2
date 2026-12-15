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
  sheetId: string; revision: string; currentRevision: string; fetchedAt: string;
  complete: boolean; canonicalProjectCount: number;
  rows: readonly GiaSourceRow[];
  projectMediaGrants?: readonly { assetId: string; projectId: string; url: string; permissionEvidenceId: string }[];
}
export type GiaEvidenceProvider = () => Promise<GiaTrustedEvidence | null>;
const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const name = (v: unknown) => norm(v).replace(/[^a-z0-9]+/g,' ').trim();
const knownId = (v: unknown) => ['prj-cp-0197','cp-0197','prj-cp-0135','cp-0135','prj-cp-0396','cp-0396'].includes(norm(v));
const knownName = (v: unknown) => /^(?:gera|geras|gera s) imperium alpha(?: |$)/.test(name(v));
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
export function isFreshGiaEvidence(e: GiaTrustedEvidence | null | undefined, now=Date.now()): e is GiaTrustedEvidence {
  if (!e || e.sheetId !== GIA_SOURCE_SHEET || e.complete !== true || e.canonicalProjectCount !== 1 || !Array.isArray(e.rows)) return false;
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
  const sourceRows=Array.isArray(evidence?.rows)?evidence.rows:[];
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
  const grants=(evidence.projectMediaGrants??[]).filter(g=>g.assetId===media.id);
  return grants.length===1&&grants[0].projectId===STRICT_GIA_ID&&grants[0].url===media.url&&!!norm(grants[0].permissionEvidenceId);
}
// A per-handler snapshot wrapper: all public list/detail/OG/enquiry reads use
// the same full population; normal private/admin repository methods are untouched.
// Provider failure denies GIA only; no production provider is implemented here.
export async function createGiaPublicReadRepository(db:TlcDataRepository, provider?:GiaEvidenceProvider):Promise<TlcDataRepository> {
  const [all,evidence]=await Promise.all([db.listProperties(),provider?Promise.resolve().then(provider).catch(()=>null):Promise.resolve(null)]);
  const now=Date.now();
  const x=buildIndexes(all,evidence),fresh=isFreshGiaEvidence(evidence,now);
  const related=all.filter(r=>relatedIndexed(r,x));
  const relatedIds=new Set(related.map(r=>r.id)),relatedCodes=new Set(related.map(r=>norm(r.propertyCode)).filter(Boolean));
  const allowed=all.filter(r=>!relatedIndexed(r,x)||eligibleIndexed(r,x,fresh));
  const allowedSet=new Set(allowed);
  return {
    ...db,
    listProperties:async()=>allowed,
    getPropertyByIdOrCode:async(key:string)=>{
      const matches=x.lookup.get(norm(key))??[];
      return matches.length===1&&allowedSet.has(matches[0])?matches[0]:null;
    },
    listCentralMedia:async()=>{
      const media=await db.listCentralMedia();
      return media.filter(m=>{
        const gia=knownId(m.projectId)||knownName(m.projectName)||relatedIds.has(m.propertyId??'')||relatedCodes.has(norm(m.propertyCode));
        return !gia || strictGiaProjectMedia(m,evidence,now);
      });
    }
  };
}
