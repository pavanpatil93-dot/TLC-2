import { createHash } from 'node:crypto';
import { buildInventoryRetentionPlan, INVENTORY_EVIDENCE_MAX_AGE_MS, type InventoryEvidence } from './inventoryReconciliationContract.js';

// This interface belongs to a trusted server adapter, not a request body.
// The independent reader must authenticate Google access and read the complete
// authorized directory and inventory revision; fixture callers are not authentication.
export interface CanonicalProjectEvidence {
  id:string;
  portfolio:'Commercial'|'Residential';
  status:'Active'|'Archived';
  version:string;
}
export interface CanonicalDirectorySnapshot {
  sheetId:string;
  revisionBefore:string;
  revisionAfter:string;
  capturedAt:number;
  complete:true;
  expectedCount:number;
  projects:readonly CanonicalProjectEvidence[];
}
export interface TrustedInventoryReader {
  readSourceRevision():Promise<string>;
  readCanonicalDirectory():Promise<CanonicalDirectorySnapshot>;
}
const norm=(s:string)=>s.trim().toLowerCase();
const sheet='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
function directoryDigest(d:CanonicalDirectorySnapshot,revision:string,now:number){
  if(d.sheetId!==sheet||d.complete!==true||!Number.isSafeInteger(d.expectedCount)||d.expectedCount!==d.projects.length||
    !revision.trim()||d.revisionBefore!==revision||d.revisionAfter!==revision||
    !Number.isFinite(now)||!Number.isFinite(d.capturedAt)||d.capturedAt>now||
    now-d.capturedAt>INVENTORY_EVIDENCE_MAX_AGE_MS)throw Error('Invalid or stale canonical directory evidence');
  const ids=new Set<string>();
  for(const p of d.projects){
    if(!p.id.trim()||ids.has(norm(p.id))||!p.version.trim()||
       !['Commercial','Residential'].includes(p.portfolio)||!['Active','Archived'].includes(p.status))
      throw Error('Duplicate or invalid canonical directory identity');
    ids.add(norm(p.id));
  }
  return createHash('sha256').update(JSON.stringify(d.projects.map(p=>[p.id,p.portfolio,p.status,p.version]).sort((a,b)=>a[0].localeCompare(b[0])))).digest('hex');
}
export interface TrustedMappingProposal {
  readonly propertyId:string;
  readonly expectedVersion:string;
  readonly projectId:string;
  readonly evidenceDigest:string;
  readonly directoryDigest:string;
  readonly revision:string;
}
// Read-only proposal. No automatic mapping, no property mutation.
export async function validateTrustedMapping(reader:TrustedInventoryReader,evidence:InventoryEvidence,
  target:{propertyId:string;expectedVersion:string;projectId:string},clock:()=>number):Promise<TrustedMappingProposal>{
  const before=buildInventoryRetentionPlan(evidence,clock());
  const revision=await reader.readSourceRevision();
  if(revision!==before.revision)throw Error('Trusted source revision changed');
  const directory=await reader.readCanonicalDirectory();
  const digest=directoryDigest(directory,revision,clock());
  const project=directory.projects.find(p=>p.id===target.projectId);
  if(!project||project.portfolio!=='Commercial'||project.status!=='Active')throw Error('Target is not a unique active commercial project');
  const row=evidence.staging.find(r=>r.id===target.propertyId);
  if(!row||row.version!==target.expectedVersion||row.portfolio!=='Commercial'||row.projectId||
    before.staging.find(r=>r.id===row.id)?.decision!=='retain-exact')throw Error('Unsafe property identity or version');
  const source=evidence.source.find(r=>r.sourceRef===row.sourceRef&&norm(r.code)===norm(row.code));
  if(!source||source.projectId!==project.id)throw Error('Canonical target differs from source evidence');
  const after=await reader.readCanonicalDirectory();
  if(directoryDigest(after,revision,clock())!==digest||await reader.readSourceRevision()!==revision)
    throw Error('Trusted source or directory changed during validation');
  if(buildInventoryRetentionPlan(evidence,clock()).evidenceDigest!==before.evidenceDigest)
    throw Error('Inventory evidence changed during validation');
  return {propertyId:row.id,expectedVersion:row.version,projectId:project.id,evidenceDigest:before.evidenceDigest,directoryDigest:digest,revision};
}
