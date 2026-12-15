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
function count<T>(rows: readonly T[], key: (r:T)=>string, value:string): number {
  return rows.filter(r=>key(r)===value).length;
}
function lookupMatches(rows: readonly PropertyItem[], key: string) {
  return rows.filter(r=>norm(r.id)===norm(key)||norm(r.propertyCode)===norm(key));
}
// Name/alias/source evidence only quarantines possible GIA rows. It can never
// grant publication in place of the exact canonical project ID.
export function isGiaRelated(item: PropertyItem, evidence?: GiaTrustedEvidence | null) {
  return knownId(item.projectId) || knownName(item.projectName) ||
    !!evidence?.rows?.some(r=>r.projectId==='CP-0197' &&
      ((!!norm(item.propertyCode)&&norm(r.code)===norm(item.propertyCode)) ||
       (!!item.sourceRef&&r.ref===item.sourceRef)));
}
export function strictGiaEligible(item: PropertyItem, all: readonly PropertyItem[], evidence?: GiaTrustedEvidence | null, now=Date.now()): boolean {
  if (!isFreshGiaEvidence(evidence,now)) return false;
  const code=norm(item.propertyCode), ref=item.sourceRef, id=norm(item.id);
  if (!code||!id||!ref||!/^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9]\d+)$/.test(ref)) return false;
  if (count(all,r=>norm(r.propertyCode),code)!==1 || count(all,r=>norm(r.id),id)!==1 ||
      count(all,r=>String(r.sourceRef??''),ref)!==1 || lookupMatches(all,id).length!==1 || lookupMatches(all,code).length!==1) return false;
  const matches=evidence.rows.filter(r=>r.code===item.propertyCode&&r.ref===ref);
  if(matches.length!==1||count(evidence.rows,r=>norm(r.code),code)!==1||count(evidence.rows,r=>r.ref,ref)!==1)return false;
  const s=matches[0];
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
  const related=all.filter(r=>isGiaRelated(r,evidence));
  const allowed=all.filter(r=>!isGiaRelated(r,evidence)||strictGiaEligible(r,all,evidence,now));
  const allowedSet=new Set(allowed);
  return {
    ...db,
    listProperties:async()=>allowed,
    getPropertyByIdOrCode:async(key:string)=>{
      const matches=lookupMatches(all,key);
      return matches.length===1&&allowedSet.has(matches[0])?matches[0]:null;
    },
    listCentralMedia:async()=>{
      const media=await db.listCentralMedia();
      return media.filter(m=>{
        const gia=knownId(m.projectId)||knownName(m.projectName)||related.some(r=>r.id===m.propertyId||norm(r.propertyCode)===norm(m.propertyCode)&&!!norm(m.propertyCode));
        return !gia || strictGiaProjectMedia(m,evidence,now);
      });
    }
  };
}
