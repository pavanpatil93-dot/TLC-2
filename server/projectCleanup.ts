export type ProjectGovernanceState = 'Published' | 'Verification Pending' | 'Archived' | 'Draft';

export interface ProjectCleanupRecord {
  id: string;
  officialName: string;
  division?: string;
  publicationState?: ProjectGovernanceState | string;
  provenance?: 'chatgpt' | 'gemini' | 'master-sheet' | 'manual' | string;
  linkedPropertyCount?: number;
  archiveReason?: string;
}

export interface ProjectCleanupAuditEntry {
  id?: number;
  projectId: string;
  action: 'archive' | 'restore' | 'verify' | 'publish';
  actorId: string;
  reason?: string;
  timestamp: string;
}

export class ProjectGovernanceUnavailableError extends Error {
  public readonly statusCode = 503;
  public readonly code: string;

  constructor(message: string, code = 'GOVERNANCE_UNAVAILABLE') {
    super(message);
    this.name = 'ProjectGovernanceUnavailableError';
    this.code = code;
  }
}

export function isProjectPubliclyVisible(project: ProjectCleanupRecord & { mergedIntoProjectId?: string }): boolean {
  if (project.division && project.division.toLowerCase() === 'residential') {
    return false;
  }
  if (typeof project.mergedIntoProjectId === 'string' && project.mergedIntoProjectId.trim().length > 0) {
    return false;
  }
  const state = String(project.publicationState || 'Published').toLowerCase();
  return state === 'published' || state === 'active';
}

export function evaluateProjectArchiveEligibility(project: ProjectCleanupRecord): {
  eligible: boolean;
  reason?: string;
} {
  if (!Number.isSafeInteger(project.linkedPropertyCount) || (project.linkedPropertyCount ?? -1) < 0) {
    return { eligible: false, reason: 'Complete linked inventory is required.' };
  }
  if ((project.linkedPropertyCount ?? 0) > 0) {
    return {
      eligible: false,
      reason: `Protected: ${project.linkedPropertyCount} linked property record(s) exist.`,
    };
  }
  const prov = String(project.provenance || '').toLowerCase();
  if (prov === 'chatgpt' || prov === 'gemini') {
    return {
      eligible: false,
      reason: `Protected: uploaded via ${project.provenance}.`,
    };
  }
  if (!['master-sheet', 'manual', 'directory'].includes(prov)) return { eligible: false, reason: 'Upload provenance is unverified.' };
  if (project.id.startsWith('prj-') || project.id.startsWith('TLC-PRJ-DRAFT-')) return { eligible: false, reason: 'Use stable project identity and the authorized review workflow.' };
  return { eligible: true };
}

export function transitionProjectGovernanceState(
  project: ProjectCleanupRecord,
  action: 'archive' | 'restore' | 'verify' | 'publish',
  actorId: string,
  reason?: string,
  now: Date = new Date()
): { project: ProjectCleanupRecord; audit: ProjectCleanupAuditEntry } {
  if (!actorId.trim()) {
    throw new Error('actorId is required for governance transitions.');
  }

  if (project.id.startsWith('TLC-PRJ-DRAFT-') || ['Draft','Under Review','Approved','Withdrawn','Verification Pending'].includes(project.publicationState ?? '')) {
    throw new Error('Use the separate evidence-based publication workflow.');
  }
  if (action === 'archive') {
    const check = evaluateProjectArchiveEligibility(project);
    if (!check.eligible) {
      throw new Error(check.reason || 'Project is protected from archiving.');
    }
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      throw new Error('Archive reason is required.');
    }
    return {
      project: {
        ...project,
        publicationState: 'Archived',
        archiveReason: cleanReason,
      },
      audit: {
        projectId: project.id,
        action: 'archive',
        actorId,
        reason: cleanReason,
        timestamp: now.toISOString(),
      },
    };
  }

  if (action !== 'restore' || project.publicationState !== 'Archived') {
    throw new Error('Only archived projects may be restored. Use the evidence-based publication workflow for verification and publishing.');
  }
  const nextState: ProjectGovernanceState = 'Published';

  return {
    project: {
      ...project,
      publicationState: nextState,
      archiveReason: action === 'restore' ? undefined : project.archiveReason,
    },
    audit: {
      projectId: project.id,
      action,
      actorId,
      reason: reason?.trim() || undefined,
      timestamp: now.toISOString(),
    },
  };
}
