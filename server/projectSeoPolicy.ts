import type { DirectoryProject } from '../src/types/tlc.js';

// Proposed server-authoritative contract: approval is distinct from a directory
// verification label. No approval is inferred from RERA, presence, or active status.
// Release requires an authorized persisted approval source (currently absent).
export type ProjectSeoRecord = DirectoryProject & { approvalStatus?: unknown };

export interface IndexableProject {
  id: string;
  officialName: string;
  locality: string;
}

function safeText(value: unknown, project: DirectoryProject): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > 180 || /[<>\u0000-\u001f\u007f]/.test(text)) return null;
  // Omit contact-like values even if accidentally copied into a public text field.
  if (/@|(?:https?:\/\/|www\.|wa\.me\/)|(?:\+?\d[\s().-]*){10,}/i.test(text)) return null;
  const lower = text.toLowerCase();
  for (const privateValue of [project.builderPocName, project.builderPocPhone]) {
    if (typeof privateValue === 'string' && privateValue.trim() &&
        lower.includes(privateValue.trim().toLowerCase())) return null;
  }
  return text;
}

export function indexableProjectRecords(projects: readonly ProjectSeoRecord[]): IndexableProject[] {
  const counts = new Map<string, number>();
  for (const project of projects) {
    if (typeof project.id !== 'string') continue;
    const key = project.id.trim().toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return projects.flatMap(project => {
    if (project.division !== 'Commercial' || project.approvalStatus !== 'Approved' ||
        !['Developer Verified', 'Portal Listed'].includes(project.verificationStatus) ||
        typeof project.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(project.id) ||
        counts.get(project.id.toLowerCase()) !== 1) return [];
    const id = safeText(project.id, project);
    const officialName = safeText(project.officialName, project);
    const locality = safeText(project.locality, project);
    return id && officialName && locality ? [{ id, officialName, locality }] : [];
  });
}
