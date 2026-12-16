import { indexableProjectRecords, type ProjectSeoRecord, type IndexableProject } from './projectSeoPolicy.js';

export interface SourceProjectIdentity {
  projectId: string; // exact canonical ID from the authorized commercial source
  officialName: string;
  locality: string; // canonical, reviewed locality; do not auto-reconcile mismatches
  sourceRowVersion: string; // trusted digest/version of relevant source row
  active: boolean;
}
export interface StagedProject {
  project: ProjectSeoRecord;
  rowVersion: string;
}
export interface ProjectPublicationDecision {
  projectId: string;
  sourceRowVersion: string;
  stagingRowVersion: string;
  outcome: 'Approved' | 'Rejected';
  eventId: string;
  evidenceRef: string;
  actorAccountId: string;
  decidedAt: string;
  // Adapter verifies authoritative account role/status at the time of decision,
  // and validates the persisted audit event. Never take this from client input.
  authorityVerified: boolean;
}
export interface ReleaseSnapshot {
  sourceRevision: string;
  sourceRevisionAfterRead: string;
  capturedAt: string;
  complete: boolean; // adapter attests complete source/staging/baseline/decision reads
  source: readonly SourceProjectIdentity[];
  staging: readonly StagedProject[];
  decisions: readonly ProjectPublicationDecision[];
  baselineProjectIds: readonly string[]; // actual current public sitemap project IDs
}
export interface ReleaseIntent {
  sourceRevision: string;
  reviewedRemovalIds: readonly string[];
  actorAccountId: string;
  auditEventId: string;
  authorityVerified: boolean; // separately verified DEV1 release decision
}
export interface ProjectSeoReleaseRepository {
  // Must be a server-authorized read-only consistent snapshot; not a request payload.
  readReleaseSnapshot(): Promise<ReleaseSnapshot>;
  readReleaseIntent(): Promise<ReleaseIntent | null>;
}
type Reason = 'missingSource' | 'missingStaging' | 'duplicateIdentity' | 'identityMismatch' |
  'inactive' | 'missingDecision' | 'ambiguousDecision' | 'invalidDecision' |
  'rejected' | 'unsafeMetadata' | 'eligible';
const reasons: Reason[] = ['missingSource','missingStaging','duplicateIdentity','identityMismatch','inactive','missingDecision','ambiguousDecision','invalidDecision','rejected','unsafeMetadata','eligible'];
const validId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(id);
const norm = (v: string) => v.trim().toLowerCase();
const identityText = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
const nonblank = (v: string) => typeof v === 'string' && v.trim().length > 0;
function group<T>(rows: readonly T[], id: (row: T) => string): Map<string,T[]> {
  const map = new Map<string,T[]>();
  for (const row of rows) {
    const key = norm(id(row));
    map.set(key, [...(map.get(key) || []),row]);
  }
  return map;
}
function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === new Set(a).size && b.length === new Set(b).size &&
    a.length === b.length && a.every(x => b.includes(x));
}
export function assessProjectSeoRelease(snapshot: ReleaseSnapshot, intent: ReleaseIntent | null, now: Date) {
  const counts = Object.fromEntries(reasons.map(r => [r,0])) as Record<Reason,number>;
  const issues: string[] = [];
  const time = now.getTime(), captured = Date.parse(snapshot.capturedAt);
  if (!Number.isFinite(time) || !Number.isFinite(captured) || time < captured || time-captured > 15*60_000)
    issues.push('stale_snapshot');
  if (!snapshot.complete || !nonblank(snapshot.sourceRevision) || snapshot.sourceRevision !== snapshot.sourceRevisionAfterRead)
    issues.push('incomplete_or_changed_source');
  if (!snapshot.source.length || !snapshot.staging.length || !snapshot.baselineProjectIds.length)
    issues.push('empty_population');
  const source = group(snapshot.source, x=>x.projectId), staging = group(snapshot.staging,x=>x.project.id);
  const decisions = group(snapshot.decisions,x=>x.projectId);
  const eventCounts = group(snapshot.decisions,x=>x.eventId);
  const baseline = snapshot.baselineProjectIds;
  if (baseline.some(x=>!validId(x)) || new Set(baseline.map(norm)).size !== baseline.length)
    issues.push('invalid_baseline');
  const eligible: IndexableProject[] = [];
  const rejected = new Set<string>();
  const identities = new Set([...source.keys(),...staging.keys()]);
  for (const key of identities) {
    const src = source.get(key) || [], staged = staging.get(key) || [], ds = decisions.get(key) || [];
    let reason: Reason;
    if (!src.length) reason = 'missingSource';
    else if (!staged.length) reason = 'missingStaging';
    else if (src.length !== 1 || staged.length !== 1) reason = 'duplicateIdentity';
    else {
      const s = src[0], t = staged[0], p = t.project;
      if (!validId(s.projectId) || s.projectId !== p.id || p.division !== 'Commercial' ||
          !nonblank(s.officialName) || !nonblank(s.locality) || !nonblank(s.sourceRowVersion) || !nonblank(t.rowVersion) ||
          identityText(s.officialName) !== identityText(p.officialName || '') ||
          identityText(s.locality) !== identityText(p.locality || '')) reason = 'identityMismatch';
      else if (!s.active) reason = 'inactive';
      else if (!ds.length) reason = 'missingDecision';
      else if (ds.length !== 1) reason = 'ambiguousDecision';
      else {
        const d = ds[0], when = Date.parse(d.decidedAt);
        if (d.projectId !== p.id || d.sourceRowVersion !== s.sourceRowVersion ||
            d.stagingRowVersion !== t.rowVersion || d.authorityVerified !== true ||
            !nonblank(d.actorAccountId) || !nonblank(d.eventId) || !nonblank(d.evidenceRef) ||
            eventCounts.get(norm(d.eventId))?.length !== 1 ||
            !Number.isFinite(when) || when > captured ||
            !['Approved','Rejected'].includes(d.outcome)) reason = 'invalidDecision';
        else if (d.outcome === 'Rejected') { reason = 'rejected'; rejected.add(p.id); }
        else {
          // Ignore raw payload approvalStatus. Only validated server-side evidence may grant it.
          const safe = indexableProjectRecords([{...p,approvalStatus:'Approved'}])[0];
          if (safe) { eligible.push(safe); reason = 'eligible'; }
          else reason = 'unsafeMetadata';
        }
      }
    }
    counts[reason]++;
  }
  if (snapshot.decisions.some(d=>!identities.has(norm(d.projectId)))) issues.push('orphan_decision');
  const eligibleIds = new Set(eligible.map(p=>p.id));
  const removals = baseline.filter(id=>!eligibleIds.has(id));
  const unexplainedRemovals = removals.filter(id=>!rejected.has(id));
  if (unexplainedRemovals.length) issues.push('unresolved_baseline_removals');
  if (removals.length && (!intent || intent.authorityVerified !== true ||
      intent.sourceRevision !== snapshot.sourceRevision || !nonblank(intent.actorAccountId) ||
      !nonblank(intent.auditEventId) || !sameSet(intent.reviewedRemovalIds,removals)))
    issues.push('removal_signoff_required');
  // Complete, reconciled dispositions required for release. Never restore a
  // rejected/unknown listing merely to retain a URL count.
  if (reasons.some(r=>r!=='eligible'&&r!=='rejected'&&counts[r]>0)) issues.push('unresolved_project_dispositions');
  if (!eligible.length) issues.push('zero_eligible_projects');
  return {
    ready: issues.length===0, issues, counts,
    baselineCount:baseline.length, proposedCount:eligible.length,
    removalCount:removals.length, unexplainedRemovalCount:unexplainedRemovals.length,
    // Do not expose candidate records unless the release gate passes.
    eligibleProjects: issues.length===0 ? eligible : [],
  };
}
export async function readProjectSeoRelease(repository: ProjectSeoReleaseRepository, now: Date) {
  const snapshot = await repository.readReleaseSnapshot();
  const intent = await repository.readReleaseIntent();
  return assessProjectSeoRelease(snapshot,intent,now);
}
