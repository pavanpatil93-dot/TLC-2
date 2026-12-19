import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';
import { isPrivateProjectDraft } from './projectDraft.js';

export interface CleanupReviewRow {
  id: string;
  name: string;
  locality: string;
  provenance: string;
  linkedUnits: number;
  duplicate: boolean;
  queue: 'active' | 'pending' | 'archived' | 'duplicates';
  archiveEligible: boolean;
  protection: string;
}
import { normalizeProjectNameKey } from '../src/utils/projectNameKey.js';
const key = (value: unknown) => typeof value === 'string' ? normalizeProjectNameKey(value).replace(/ /g, '') : '';
type ReviewProject = DirectoryProject & { publicationState?: string; provenance?: string };

export function buildCleanupReview(projects: readonly ReviewProject[], properties: readonly PropertyItem[]): CleanupReviewRow[] {
  const commercial = projects.filter(p => p.division === 'Commercial');
  const names = new Map<string, number>();
  for (const p of commercial) {
    const identity = key(p.officialName);
    if (identity) names.set(identity, (names.get(identity) ?? 0) + 1);
  }
  return commercial.map(p => {
    const aliases = new Set([key(p.officialName), key(p.alternateName)].filter(Boolean));
    const linkedUnits = properties.filter(unit => unit.projectId === p.id || aliases.has(key(unit.projectName))).length;
    const provenance = typeof p.provenance === 'string' ? p.provenance.trim().toLowerCase() : '';
    const duplicate = (names.get(key(p.officialName)) ?? 0) > 1;
    const state = p.publicationState?.toLowerCase();
    const privateDraft = isPrivateProjectDraft(p);
    const protection = linkedUnits ? 'Linked property inventory' :
      /chatgpt|gemini/i.test(provenance) ? 'Protected AI-assisted upload' :
      !provenance || !['manual','master-sheet','directory'].includes(provenance) ? 'Upload provenance unverified' :
      p.id.startsWith('prj-') ? 'Sheet identity can change' :
      privateDraft ? 'Use the separate draft review workflow' :
      !aliases.size ? 'Project identity missing' :
      'Manual source and identity review required';
    const queue: CleanupReviewRow['queue'] = state === 'archived' ? 'archived' :
      state === 'draft' || state === 'verification pending' || state === 'under review' ||
      state === 'approved' || state === 'withdrawn' || privateDraft ||
      p.verificationStatus === 'Needs Review' ? 'pending' : 'active';
    return { id:p.id, name:p.officialName, locality:p.locality, provenance:provenance || 'Unknown',
      linkedUnits, duplicate, queue, archiveEligible:false, protection };
  }).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
