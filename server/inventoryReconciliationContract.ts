import { createHash } from 'node:crypto';
import { proposeInventoryReconciliation, type InventoryIdentity, type ReconciliationDecision } from './inventoryReconciliation.js';

// This contract is audit-only. It intentionally exposes no property upsert,
// archive, deletion, source-missing or publication mutation operation.
export const INVENTORY_EVIDENCE_MAX_AGE_MS = 15 * 60 * 1000;
const SHEET = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const LEASE = 'Commercial Lease Inventory';
const RESALE = 'Commercial Resale Inventory';
const REF = /^(Commercial (?:Lease|Resale) Inventory)!R(?:[2-9]|[1-9][0-9]+)$/;
const hash = (s:string) => createHash('sha256').update(s).digest('hex');
const norm = (s?:string) => (s ?? '').trim().toLowerCase();
const slug = (s?:string) => norm(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const validHash = (s:string) => /^[a-f0-9]{64}$/.test(s);
const dispositions = ['eligible','incomplete','duplicate','closed','unverified','invalid'] as const;
export type SourceDisposition = typeof dispositions[number];
export interface SourceEvidence extends InventoryIdentity {
  sourceRef:string;
  disposition:SourceDisposition;
  rowDigest:string;
}
export interface StagingEvidence extends InventoryIdentity {
  id:string;
  portfolio:'Commercial'|'Residential';
  version:string;
  payloadDigest:string;
}
export interface InventoryEvidence {
  sheetId:string;
  revisionBefore:string;
  revisionAfter:string;
  sourceCapturedAt:number;
  stagingCapturedAt:number;
  fullSourcePopulation:true;
  fullStagingPopulation:true;
  expectedLeaseCount:number;
  expectedResaleCount:number;
  expectedStagingCount:number;
  source:readonly SourceEvidence[];
  staging:readonly StagingEvidence[];
}
function checkAge(captured:number,now:number) {
  if (!Number.isFinite(now) || !Number.isFinite(captured) || captured>now ||
      now-captured>INVENTORY_EVIDENCE_MAX_AGE_MS) throw new Error('Stale or future evidence');
}
function canonicalIdentity(r:InventoryIdentity) {
  return [r.code,r.sourceRef??'',r.id??'',r.projectId??'',r.projectName??'',r.location??'',r.tower??'',r.unit??'',r.tab??''];
}
function validate(e:InventoryEvidence,now:number) {
  if(e.sheetId!==SHEET || !e.fullSourcePopulation || !e.fullStagingPopulation)
    throw new Error('Full authorized evidence required');
  if(!e.revisionBefore?.trim() || e.revisionBefore!==e.revisionAfter)
    throw new Error('Source revision changed during read');
  checkAge(e.sourceCapturedAt,now); checkAge(e.stagingCapturedAt,now);
  const counts = [e.expectedLeaseCount,e.expectedResaleCount,e.expectedStagingCount];
  if(counts.some(n=>!Number.isSafeInteger(n)||n<0)) throw new Error('Invalid population counts');
  const refs = new Set<string>(); let lease=0,resale=0;
  for(const r of e.source) {
    const match=REF.exec(r.sourceRef);
    if(!match || refs.has(r.sourceRef) || !validHash(r.rowDigest) ||
        !dispositions.includes(r.disposition)) throw new Error('Invalid or repeated source evidence');
    refs.add(r.sourceRef);
    if(match[1]===LEASE) lease++; else if(match[1]===RESALE) resale++;
  }
  if(lease!==e.expectedLeaseCount || resale!==e.expectedResaleCount ||
      e.staging.length!==e.expectedStagingCount) throw new Error('Population count mismatch');
  const ids=new Set<string>();
  for(const r of e.staging) {
    if(!r.id?.trim() || ids.has(r.id) || !r.version?.trim() ||
       !validHash(r.payloadDigest) || !['Commercial','Residential'].includes(r.portfolio))
      throw new Error('Invalid or repeated staging identity/version');
    ids.add(r.id);
  }
}
function snapshotDigest(e:InventoryEvidence):string {
  const source=e.source.map(r=>JSON.stringify([...canonicalIdentity(r),r.disposition,r.rowDigest])).sort();
  const staging=e.staging.map(r=>JSON.stringify([...canonicalIdentity(r),r.portfolio,r.version,r.payloadDigest])).sort();
  return hash(JSON.stringify([e.sheetId,e.revisionBefore,e.expectedLeaseCount,e.expectedResaleCount,e.expectedStagingCount,source,staging]));
}
function canonicalUnit(r:InventoryIdentity):string {
  const p=norm(r.projectId), u=slug(r.unit), tab=norm(r.tab);
  return p&&u&&tab?[p,u,tab].join('|'):'';
}
function possibleCollision(a:InventoryIdentity,b:InventoryIdentity):boolean {
  const code=slug(a.code), ref=a.sourceRef?.trim(), unit=canonicalUnit(a);
  const nameUnit=slug(a.projectName)&&slug(a.location)&&slug(a.unit)&&norm(a.tab)
    ? [slug(a.projectName),slug(a.location),slug(a.unit),norm(a.tab)].join('|'):'';
  const otherNameUnit=[slug(b.projectName),slug(b.location),slug(b.unit),norm(b.tab)].join('|');
  return Boolean((code&&code===slug(b.code))||(ref&&ref===b.sourceRef?.trim())||
    (unit&&unit===canonicalUnit(b))||(nameUnit&&nameUnit===otherNameUnit)||
    (code&&b.id==='ms-'+code));
}
export interface RetentionPlan {
  evidenceDigest:string;
  revision:string;
  source:readonly {sourceRef:string;decision:ReconciliationDecision;disposition:SourceDisposition}[];
  staging:readonly {id:string;decision:'retain-exact'|'retain-excluded'|'retain-conflict'|'retain-absent'|'retain-out-of-scope'}[];
}
export function buildInventoryRetentionPlan(e:InventoryEvidence,now:number):RetentionPlan {
  validate(e,now);
  const base=proposeInventoryReconciliation(e.sheetId,e.source,e.staging);
  const source=e.source.map((r,i)=>{
    let decision=base[i].decision;
    const exact=e.staging.filter(s=>norm(s.code)===norm(r.code)&&s.sourceRef===r.sourceRef);
    const sourceCollision=e.source.some(s=>s!==r&&possibleCollision(r,s));
    const stagingCollision=e.staging.some(s=>possibleCollision(r,s)&&!exact.includes(s));
    if(decision==='exact-match' && (sourceCollision||stagingCollision||exact[0]?.portfolio!=='Commercial'))
      decision='identity-conflict';
    if(decision==='unmatched-review' && (sourceCollision||stagingCollision)) decision='unit-review';
    return {sourceRef:r.sourceRef,decision,disposition:r.disposition};
  });
  const staging=e.staging.map(r=>{
    let decision:RetentionPlan['staging'][number]['decision']='retain-absent';
    if(r.portfolio!=='Commercial'||!r.sourceRef||!REF.test(r.sourceRef)) decision='retain-out-of-scope';
    else {
      const related=e.source.map((s,i)=>({s,p:source[i]})).filter(({s})=>possibleCollision(s,r));
      if(related.length===1&&related[0].p.decision==='exact-match') {
        decision=related[0].s.disposition==='eligible'?'retain-exact':'retain-excluded';
      } else if(related.length) decision='retain-conflict';
    }
    return {id:r.id,decision};
  });
  return {evidenceDigest:snapshotDigest(e),revision:e.revisionBefore,source,staging};
}
export interface InventoryAuditRecord {
  evidenceDigest:string; revision:string; sourceCount:number; retainedCount:number;
  exactCount:number; excludedCount:number; conflictCount:number; absentCount:number; outOfScopeCount:number;
}
export interface InventoryAuditTransaction {
  // Adapter must lock the full population / use serializable isolation, and
  // obtain row versions and whole-payload digests from trusted storage.
  readLockedEvidence():Promise<InventoryEvidence>;
  readCurrentSourceRevision():Promise<string>;
  appendAuditOnce(record:InventoryAuditRecord):Promise<'inserted'|'already-present'>;
}
export interface InventoryAuditRepository {
  transaction<T>(fn:(tx:InventoryAuditTransaction)=>Promise<T>):Promise<T>;
}
// Persist only an aggregate journal, not a property replacement. External
// revision checks cannot make Sheets and PostgreSQL one atomic transaction.
export async function recordInventoryRetentionAudit(repo:InventoryAuditRepository,expected:InventoryEvidence,clock:()=>number) {
  const planned=buildInventoryRetentionPlan(expected,clock());
  return repo.transaction(async tx=>{
    const current=buildInventoryRetentionPlan(await tx.readLockedEvidence(),clock());
    if(current.evidenceDigest!==planned.evidenceDigest ||
        await tx.readCurrentSourceRevision()!==planned.revision) throw new Error('Evidence changed before audit');
    const count=(decision:RetentionPlan['staging'][number]['decision'])=>current.staging.filter(s=>s.decision===decision).length;
    const record:InventoryAuditRecord={evidenceDigest:current.evidenceDigest,revision:current.revision,
      sourceCount:current.source.length,retainedCount:current.staging.length,exactCount:count('retain-exact'),
      excludedCount:count('retain-excluded'),conflictCount:count('retain-conflict'),absentCount:count('retain-absent'),
      outOfScopeCount:count('retain-out-of-scope')};
    const journal=await tx.appendAuditOnce(record);
    if(journal!=='inserted'&&journal!=='already-present') throw new Error('Audit persistence not confirmed');
    const after=buildInventoryRetentionPlan(await tx.readLockedEvidence(),clock());
    if(after.evidenceDigest!==planned.evidenceDigest || await tx.readCurrentSourceRevision()!==planned.revision)
      throw new Error('Evidence or inventory changed during audit; rollback required');
    return {journal,record};
  });
}
