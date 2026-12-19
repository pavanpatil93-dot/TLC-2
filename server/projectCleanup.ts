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

export function isProjectPubliclyVisible(project: ProjectCleanupRecord): boolean {
  if (project.division && project.division.toLowerCase() === 'residential') {
    return false;
  }
  const state = String(project.publicationState || 'Published').toLowerCase();
  return state === 'published' || state === 'active';
}

export function evaluateProjectArchiveEligibility(project: ProjectCleanupRecord): {
  eligible: boolean;
  reason?: string;
} {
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

  const nextState: ProjectGovernanceState =
    action === 'restore' || action === 'publish' ? 'Published' : 'Published';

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
