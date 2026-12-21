import crypto from 'node:crypto';
import type { DirectoryProject, PropertyItem, PropertyMediaItem } from '../src/types/tlc.js';
import { normalizeProjectNameKey } from '../src/utils/projectNameKey.js';
import { doesPropertyLinkToProject, matchProjectForProperty } from '../src/utils/projectMedia.js';
import { isTestOrDummyProperty } from '../src/utils/commercialSales.js';
import { approvedRecord, isPrivateProjectDraft, projectDraftDuplicate } from './projectDraft.js';
import { isProjectPubliclyVisible, evaluateProjectArchiveEligibility } from './projectCleanup.js';

export type ProjectCompletenessTier = 'Incomplete' | 'Basic' | 'Complete' | 'Rich';

export interface ProjectCompletenessReport {
  score: number;
  tier: ProjectCompletenessTier;
  missingRequiredFields: string[];
  missingRecommendedFields: string[];
  breakdown: {
    identity: number;
    specifications: number;
    media: number;
    inventory: number;
  };
  approvedMediaCount: number;
  linkedPropertyCount: number;
}

export interface ProjectPublicationEligibility {
  eligible: boolean;
  publicationState: string;
  blockers: string[];
  completeness: ProjectCompletenessReport;
  duplicateConflict: boolean;
}

export interface ProjectDeletionEligibility {
  eligible: boolean;
  blockers: string[];
  linkedPropertyCount: number;
  linkedMediaCount: number;
  linkedContactCount: number;
  linkedEnquiryCount: number;
  publicationState: string;
  provenance: string;
}

export interface ProjectDuplicateCandidate {
  projectId: string;
  officialName: string;
  locality: string;
  reraNumber: string;
  publicationState: string;
  confidence: 'high' | 'medium';
  score: number;
  reasons: string[];
}

export interface ProjectFieldDiffItem {
  field: string;
  before: unknown;
  after: unknown;
}

export interface ProjectFieldAuditEntry {
  id?: number;
  projectId: string;
  action:
    | 'create_draft'
    | 'update_draft'
    | 'update_project'
    | 'submit_review'
    | 'approve'
    | 'publish'
    | 'return_for_correction'
    | 'unpublish'
    | 'withdraw'
    | 'reopen'
    | 'archive'
    | 'restore'
    | 'identity_lock'
    | 'identity_override'
    | 'media_approval'
    | 'merge_prepare'
    | 'mark_incorrect'
    | 'clear_incorrect'
    | 'developer_proposal'
    | 'developer_proposal_decision'
    | 'bulk_lifecycle'
    | 'delete_draft'
    | 'delete_blocked';
  actorId: string;
  actorRole: string;
  reason?: string;
  previousState?: string;
  nextState?: string;
  changedFields: ProjectFieldDiffItem[];
  createdAt: string;
}

export interface ProjectComparisonFieldRow {
  field: string;
  label: string;
  primaryValue: string | number | null;
  candidateValue: string | number | null;
  differs: boolean;
}

export interface ProjectDuplicateComparison {
  primary: {
    id: string;
    canonicalSlug: string;
    officialName: string;
    locality: string;
    publicationState: string;
    completenessScore: number;
    linkedPropertyCount: number;
    approvedMediaCount: number;
    pendingMediaCount: number;
    contactCount: number;
  };
  candidate: {
    id: string;
    canonicalSlug: string;
    officialName: string;
    locality: string;
    publicationState: string;
    completenessScore: number;
    linkedPropertyCount: number;
    approvedMediaCount: number;
    pendingMediaCount: number;
    contactCount: number;
  };
  recommendedCanonicalId: string;
  recommendationReasons: string[];
  fields: ProjectComparisonFieldRow[];
}

export interface ProjectMergePreparationPlan {
  id: string;
  sourceProjectId: string;
  targetProjectId: string;
  status: 'Prepared' | 'Reviewed' | 'Cancelled' | 'Executed';
  preparedBy: string;
  reason: string;
  createdAt: string;
  updatedAt: string;
  planSnapshot: {
    nonDestructive: true;
    sourceOfficialName: string;
    targetOfficialName: string;
    sourceCanonicalSlug: string;
    targetCanonicalSlug: string;
    slugAliasesToPreserve: string[];
    propertiesToRelinkCount: number;
    mediaToRelinkCount: number;
    contactsToReviewCount: number;
    fieldConsolidationPreview: Array<{
      field: string;
      sourceValue: string;
      targetCurrentValue: string;
    }>;
    blockers: string[];
    readyForControlledExecution: boolean;
  };
}

export const PROTECTED_PROJECT_IDENTITY_FIELDS = [
  'id',
  'canonicalSlug',
  'officialName',
  'locality',
  'reraNumber',
  'division',
] as const;

const IMMUTABLE_IDENTITY_FIELDS = new Set<string>(['id', 'division']);
const LOCKABLE_IDENTITY_FIELDS = new Set<string>(['canonicalSlug', 'officialName', 'locality', 'reraNumber']);

const AUDIT_EXCLUDED_FIELDS = new Set<string>([
  'builderPocPhone',
  'builderPocName',
  'publicationHistory',
]);

function slugifyProjectSegment(value: string): string {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function buildCanonicalProjectSlug(
  project: Pick<DirectoryProject, 'officialName' | 'locality' | 'canonicalSlug' | 'id'>
): string {
  if (typeof project.canonicalSlug === 'string' && project.canonicalSlug.trim()) {
    return slugifyProjectSegment(project.canonicalSlug);
  }
  const namePart = slugifyProjectSegment(project.officialName);
  const locPart = slugifyProjectSegment(project.locality);
  if (namePart && locPart) return `${namePart}-${locPart}`;
  if (namePart) return namePart;
  return slugifyProjectSegment(project.id);
}

export function resolveProjectPublicationState(project: DirectoryProject): string {
  const explicit = typeof project.publicationState === 'string' ? project.publicationState.trim() : '';
  if (explicit) return explicit;
  if (project.id.startsWith('TLC-PRJ-DRAFT-')) {
    return approvedRecord(project as any, true) ? 'Published' : 'Draft';
  }
  return 'Published';
}

export function resolveProjectProvenance(project: DirectoryProject): string {
  const explicit = typeof project.provenance === 'string' ? project.provenance.trim().toLowerCase() : '';
  if (explicit) return explicit;
  if (project.id.startsWith('prj-')) return 'master-sheet';
  if (project.id.startsWith('TLC-PRJ-DRAFT-')) return 'manual';
  return 'directory';
}

export function countLinkedPropertiesForProject(
  project: DirectoryProject,
  properties: readonly PropertyItem[],
  allProjects: readonly DirectoryProject[]
): PropertyItem[] {
  const commercialProjects = allProjects.filter((p) => p.division === 'Commercial');
  const aliases = new Set(
    [
      normalizeProjectNameKey(project.officialName || ''),
      normalizeProjectNameKey(project.alternateName || ''),
    ].filter(Boolean)
  );
  return properties.filter((unit) => {
    if (isTestOrDummyProperty(unit)) return false;
    if (unit.projectId) return doesPropertyLinkToProject(unit, project, commercialProjects);
    const matched = matchProjectForProperty(unit, commercialProjects);
    if (matched) return matched.id === project.id;
    const unitKey = normalizeProjectNameKey(unit.projectName || '');
    return Boolean(unitKey && aliases.has(unitKey));
  });
}

export function getProjectMediaBreakdown(
  project: DirectoryProject,
  centralMedia: readonly PropertyMediaItem[]
): {
  total: number;
  approved: PropertyMediaItem[];
  pending: PropertyMediaItem[];
  rejected: PropertyMediaItem[];
  coverMedia: PropertyMediaItem | null;
} {
  const targetNameKey = normalizeProjectNameKey(project.officialName || '');
  const matching = centralMedia.filter((m) => {
    if (m.propertyId || m.propertyCode) return false;
    if (m.scope !== 'PROJECT' && m.scope !== 'TOWER') return false;
    if (m.projectId) return m.projectId === project.id;
    return Boolean(targetNameKey && normalizeProjectNameKey(m.projectName || '') === targetNameKey);
  });
  const approved = matching.filter((m) => m.approvedForPublic === true && m.approvalStatus === 'Approved');
  const rejected = matching.filter((m) => m.approvalStatus === 'Rejected');
  const pending = matching.filter((m) => !approved.includes(m) && !rejected.includes(m));
  const coverMedia =
    approved.find((m) => m.isProjectCover) ||
    approved.find((m) => m.isCover) ||
    approved[0] ||
    null;
  return {
    total: matching.length,
    approved,
    pending,
    rejected,
    coverMedia,
  };
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function evaluateProjectCompleteness(
  project: DirectoryProject,
  context: {
    approvedMediaCount?: number;
    linkedPropertyCount?: number;
  } = {}
): ProjectCompletenessReport {
  const approvedMediaCount = Math.max(0, Math.trunc(context.approvedMediaCount ?? 0));
  const linkedPropertyCount = Math.max(0, Math.trunc(context.linkedPropertyCount ?? 0));

  const missingRequiredFields: string[] = [];
  const missingRecommendedFields: string[] = [];

  // Identity (40 pts)
  let identity = 0;
  if (hasText(project.officialName)) identity += 12;
  else missingRequiredFields.push('officialName');

  if (hasText(project.locality)) identity += 10;
  else missingRequiredFields.push('locality');

  if (hasText(project.developerName)) identity += 10;
  else missingRequiredFields.push('developerName');

  if (hasText(project.reraNumber)) identity += 8;
  else missingRecommendedFields.push('reraNumber');

  // Specifications (35 pts)
  let specifications = 0;
  if (hasText(project.constructionStatus)) specifications += 8;
  else missingRequiredFields.push('constructionStatus');

  if (hasText(project.expectedPossession)) specifications += 5;
  else missingRecommendedFields.push('expectedPossession');

  if (hasText(project.areaRange) || hasText(project.floorPlateDetails)) specifications += 5;
  else missingRecommendedFields.push('areaRange');

  if (hasText(project.configurationsSummary)) specifications += 5;
  else missingRecommendedFields.push('configurationsSummary');

  const buildingInfraFields: Array<[keyof DirectoryProject, string]> = [
    ['parkingRatioDetails', 'parkingRatioDetails'],
    ['powerBackupDetails', 'powerBackupDetails'],
    ['waterStpDetails', 'waterStpDetails'],
    ['liftDetails', 'liftDetails'],
    ['hvacDetails', 'hvacDetails'],
  ];
  const recordedInfra = buildingInfraFields.filter(([k]) => hasText(project[k]));
  specifications += Math.min(12, recordedInfra.length * 3);
  for (const [, label] of buildingInfraFields) {
    if (!hasText(project[label as keyof DirectoryProject])) {
      missingRecommendedFields.push(label);
    }
  }

  // Media (15 pts)
  let media = 0;
  if (approvedMediaCount >= 3) media = 15;
  else if (approvedMediaCount >= 1) media = 10;
  else missingRecommendedFields.push('approvedProjectMedia');

  // Inventory & Stock (10 pts)
  let inventory = 0;
  if (linkedPropertyCount > 0) inventory += 6;
  if (hasText(project.developerStockStatus) && project.developerStockStatus !== 'Unknown') {
    inventory += 4;
  } else {
    missingRecommendedFields.push('developerStockStatus');
  }

  const score = Math.min(100, identity + specifications + media + inventory);
  let tier: ProjectCompletenessTier = 'Incomplete';
  if (missingRequiredFields.length === 0 && score >= 85) tier = 'Rich';
  else if (missingRequiredFields.length === 0 && score >= 65) tier = 'Complete';
  else if (missingRequiredFields.length === 0 && score >= 40) tier = 'Basic';

  return {
    score,
    tier,
    missingRequiredFields,
    missingRecommendedFields,
    breakdown: { identity, specifications, media, inventory },
    approvedMediaCount,
    linkedPropertyCount,
  };
}

export function evaluateProjectPublicationEligibility(
  project: DirectoryProject,
  context: {
    allProjects: readonly DirectoryProject[];
    approvedMediaCount?: number;
    linkedPropertyCount?: number;
  }
): ProjectPublicationEligibility {
  const publicationState = resolveProjectPublicationState(project);
  const completeness = evaluateProjectCompleteness(project, {
    approvedMediaCount: context.approvedMediaCount,
    linkedPropertyCount: context.linkedPropertyCount,
  });
  const blockers: string[] = [];

  if (project.division !== 'Commercial') {
    blockers.push('Only Commercial projects are eligible for the TLC commercial directory.');
  }
  if (publicationState === 'Archived') {
    blockers.push('Archived projects must be restored before publication.');
  }
  for (const field of completeness.missingRequiredFields) {
    blockers.push(`Required field missing: ${field}`);
  }
  const others = context.allProjects.filter((p) => p.id !== project.id);
  const duplicateConflict = projectDraftDuplicate(project, others);
  if (duplicateConflict) {
    blockers.push('Matching project name and locality or MahaRERA registration already exists.');
  }
  if (project.id.startsWith('TLC-PRJ-DRAFT-') && publicationState !== 'Published' && !approvedRecord(project as any, false)) {
    blockers.push('Draft project requires sequential Super Admin review and verified HTTPS source approval before publication.');
  }

  return {
    eligible: blockers.length === 0,
    publicationState,
    blockers,
    completeness,
    duplicateConflict,
  };
}

export function isProjectIdentityLocked(
  project: DirectoryProject,
  linkedPropertyCount: number
): { locked: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const state = resolveProjectPublicationState(project);
  if (project.identityLocked === true) {
    reasons.push('Project identity is explicitly locked.');
  }
  if (['Published', 'Approved', 'Under Review'].includes(state)) {
    reasons.push(`Protected identity fields are locked while project is in ${state} state.`);
  }
  if (linkedPropertyCount > 0) {
    reasons.push(`Protected identity fields are locked because ${linkedPropertyCount} linked property record(s) reference this project.`);
  }
  return {
    locked: reasons.length > 0,
    reasons,
  };
}

export function checkProtectedIdentityMutation(
  project: DirectoryProject,
  changes: Record<string, unknown>,
  options: {
    linkedPropertyCount: number;
    isSuperAdmin: boolean;
    confirmIdentityChange?: boolean;
    identityOverrideReason?: string;
  }
): { allowed: true; overrideUsed: boolean; touchedProtectedFields: string[] } | { allowed: false; code: string; message: string; fields: string[] } {
  const touchedImmutable = Object.keys(changes).filter((field) => {
    if (!IMMUTABLE_IDENTITY_FIELDS.has(field)) return false;
    return changes[field] !== (project as unknown as Record<string, unknown>)[field];
  });
  if (touchedImmutable.length > 0) {
    return {
      allowed: false,
      code: 'IMMUTABLE_PROJECT_IDENTITY',
      message: `Immutable project identity fields cannot be modified: ${touchedImmutable.join(', ')}.`,
      fields: touchedImmutable,
    };
  }

  const touchedProtected = Object.keys(changes).filter((field) => {
    if (!LOCKABLE_IDENTITY_FIELDS.has(field)) return false;
    const prev = String((project as unknown as Record<string, unknown>)[field] ?? '').trim();
    const next = String(changes[field] ?? '').trim();
    return prev !== next;
  });

  if (touchedProtected.length === 0) {
    return { allowed: true, overrideUsed: false, touchedProtectedFields: [] };
  }

  // Draft deterministic IDs never allow name/locality rename in place
  if (
    project.id.startsWith('TLC-PRJ-DRAFT-') &&
    (touchedProtected.includes('officialName') || touchedProtected.includes('locality'))
  ) {
    return {
      allowed: false,
      code: 'DRAFT_IDENTITY_IMMUTABLE',
      message: 'Draft name and locality cannot be changed in this editor.',
      fields: touchedProtected,
    };
  }

  const lock = isProjectIdentityLocked(project, options.linkedPropertyCount);
  if (!lock.locked) {
    return { allowed: true, overrideUsed: false, touchedProtectedFields: touchedProtected };
  }

  const cleanReason = typeof options.identityOverrideReason === 'string' ? options.identityOverrideReason.trim() : '';
  if (options.isSuperAdmin && options.confirmIdentityChange === true && cleanReason.length >= 5) {
    return { allowed: true, overrideUsed: true, touchedProtectedFields: touchedProtected };
  }

  return {
    allowed: false,
    code: 'PROJECT_IDENTITY_LOCKED',
    message:
      `${lock.reasons[0]} Provide confirmIdentityChange=true and a documented identityOverrideReason (min 5 chars) as Super Admin to alter protected identity fields (${touchedProtected.join(', ')}).`,
    fields: touchedProtected,
  };
}

function tokenSet(value: string): Set<string> {
  return new Set(
    normalizeProjectNameKey(value)
      .split(' ')
      .filter((t) => t.length >= 2)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function findProjectDuplicateCandidates(
  target: DirectoryProject,
  allProjects: readonly DirectoryProject[]
): ProjectDuplicateCandidate[] {
  const targetNameKey = normalizeProjectNameKey(target.officialName || '');
  const targetAltKey = normalizeProjectNameKey(target.alternateName || '');
  const targetLocKey = normalizeProjectNameKey(target.locality || '');
  const targetRera = String(target.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const targetTokens = tokenSet(target.officialName || '');

  const candidates: ProjectDuplicateCandidate[] = [];

  for (const other of allProjects) {
    if (other.id === target.id || other.division !== 'Commercial') continue;
    const reasons: string[] = [];
    let score = 0;

    const otherNameKey = normalizeProjectNameKey(other.officialName || '');
    const otherAltKey = normalizeProjectNameKey(other.alternateName || '');
    const otherLocKey = normalizeProjectNameKey(other.locality || '');
    const otherRera = String(other.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (targetRera && /^P\d{5,}$/.test(targetRera) && targetRera === otherRera) {
      reasons.push('Exact MahaRERA registration match');
      score = Math.max(score, 100);
    }

    const sameLocality = Boolean(targetLocKey && otherLocKey && targetLocKey === otherLocKey);

    if (targetNameKey && otherNameKey && targetNameKey === otherNameKey) {
      if (sameLocality) {
        reasons.push('Exact normalized project name and locality match');
        score = Math.max(score, 95);
      } else {
        reasons.push('Exact normalized project name match across localities');
        score = Math.max(score, 78);
      }
    }

    if (
      (targetAltKey && (targetAltKey === otherNameKey || targetAltKey === otherAltKey)) ||
      (otherAltKey && otherAltKey === targetNameKey)
    ) {
      reasons.push('Alternate name / alias match');
      score = Math.max(score, sameLocality ? 88 : 72);
    }

    if (score < 85 && sameLocality) {
      const sim = jaccardSimilarity(targetTokens, tokenSet(other.officialName || ''));
      if (sim >= 0.75) {
        reasons.push(`High name similarity (${Math.round(sim * 100)}%) in same locality`);
        score = Math.max(score, Math.round(sim * 85));
      }
    }

    if (reasons.length > 0) {
      candidates.push({
        projectId: other.id,
        officialName: other.officialName,
        locality: other.locality,
        reraNumber: other.reraNumber || '',
        publicationState: resolveProjectPublicationState(other),
        confidence: score >= 85 ? 'high' : 'medium',
        score,
        reasons,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score || a.officialName.localeCompare(b.officialName));
}

export function compareProjectDuplicates(
  primary: DirectoryProject,
  candidate: DirectoryProject,
  context: {
    allProjects: readonly DirectoryProject[];
    properties: readonly PropertyItem[];
    centralMedia: readonly PropertyMediaItem[];
    contactCountByProjectId?: ReadonlyMap<string, number>;
  }
): ProjectDuplicateComparison {
  const summarize = (proj: DirectoryProject) => {
    const linkedProps = countLinkedPropertiesForProject(proj, context.properties, context.allProjects);
    const media = getProjectMediaBreakdown(proj, context.centralMedia);
    const comp = evaluateProjectCompleteness(proj, {
      approvedMediaCount: media.approved.length,
      linkedPropertyCount: linkedProps.length,
    });
    return {
      id: proj.id,
      canonicalSlug: buildCanonicalProjectSlug(proj),
      officialName: proj.officialName,
      locality: proj.locality,
      publicationState: resolveProjectPublicationState(proj),
      completenessScore: comp.score,
      linkedPropertyCount: linkedProps.length,
      approvedMediaCount: media.approved.length,
      pendingMediaCount: media.pending.length,
      contactCount: context.contactCountByProjectId?.get(proj.id) ?? 0,
    };
  };

  const pSum = summarize(primary);
  const cSum = summarize(candidate);

  const scoreAuthority = (s: ReturnType<typeof summarize>) => {
    let pts = 0;
    if (!s.id.startsWith('TLC-PRJ-DRAFT-')) pts += 100;
    if (s.publicationState === 'Published') pts += 50;
    pts += s.linkedPropertyCount * 10;
    pts += s.approvedMediaCount * 5;
    pts += s.completenessScore;
    return pts;
  };

  const pAuth = scoreAuthority(pSum);
  const cAuth = scoreAuthority(cSum);
  const recommendedCanonicalId = pAuth >= cAuth ? primary.id : candidate.id;
  const winner = recommendedCanonicalId === primary.id ? pSum : cSum;
  const loser = recommendedCanonicalId === primary.id ? cSum : pSum;

  const recommendationReasons: string[] = [];
  if (!winner.id.startsWith('TLC-PRJ-DRAFT-') && loser.id.startsWith('TLC-PRJ-DRAFT-')) {
    recommendationReasons.push('Retains stable non-draft directory identity');
  }
  if (winner.publicationState === 'Published' && loser.publicationState !== 'Published') {
    recommendationReasons.push('Already published with active public URL');
  }
  if (winner.linkedPropertyCount > loser.linkedPropertyCount) {
    recommendationReasons.push(`Has more linked properties (${winner.linkedPropertyCount} vs ${loser.linkedPropertyCount})`);
  }
  if (winner.completenessScore > loser.completenessScore) {
    recommendationReasons.push(`Higher completeness score (${winner.completenessScore} vs ${loser.completenessScore})`);
  }
  if (recommendationReasons.length === 0) {
    recommendationReasons.push('Preserves primary project identity and public URL');
  }

  const compareFields: Array<[keyof DirectoryProject, string]> = [
    ['officialName', 'Official Name'],
    ['alternateName', 'Alternate Name'],
    ['developerName', 'Developer'],
    ['locality', 'Locality'],
    ['zone', 'Zone'],
    ['reraNumber', 'MahaRERA No.'],
    ['constructionStatus', 'Construction Status'],
    ['expectedPossession', 'Expected Possession'],
    ['areaRange', 'Area Range'],
    ['priceRange', 'Price Range'],
    ['configurationsSummary', 'Configurations'],
    ['developerStockStatus', 'Developer Stock Status'],
    ['floorPlateDetails', 'Floor Plate'],
    ['parkingRatioDetails', 'Parking Ratio'],
    ['powerBackupDetails', 'Power Backup'],
    ['waterStpDetails', 'Water & STP'],
    ['liftDetails', 'Lifts'],
    ['hvacDetails', 'HVAC'],
  ];

  const fields: ProjectComparisonFieldRow[] = compareFields.map(([field, label]) => {
    const rawPrimary = primary[field];
    const rawCandidate = candidate[field];
    const pv = typeof rawPrimary === 'string' ? rawPrimary.trim() || null : typeof rawPrimary === 'number' ? rawPrimary : null;
    const cv = typeof rawCandidate === 'string' ? rawCandidate.trim() || null : typeof rawCandidate === 'number' ? rawCandidate : null;
    return {
      field: String(field),
      label,
      primaryValue: pv,
      candidateValue: cv,
      differs: String(pv ?? '').toLowerCase() !== String(cv ?? '').toLowerCase(),
    };
  });

  return {
    primary: pSum,
    candidate: cSum,
    recommendedCanonicalId,
    recommendationReasons,
    fields,
  };
}

export function prepareProjectMerge(
  source: DirectoryProject,
  target: DirectoryProject,
  context: {
    actorId: string;
    reason: string;
    allProjects: readonly DirectoryProject[];
    properties: readonly PropertyItem[];
    centralMedia: readonly PropertyMediaItem[];
    contactCountByProjectId?: ReadonlyMap<string, number>;
    now?: Date;
  }
): { ok: true; plan: ProjectMergePreparationPlan } | { ok: false; code: string; message: string } {
  if (source.id === target.id) {
    return { ok: false, code: 'MERGE_SAME_PROJECT', message: 'Source and target project must be different.' };
  }
  if (source.division !== 'Commercial' || target.division !== 'Commercial') {
    return { ok: false, code: 'MERGE_NON_COMMERCIAL', message: 'Only commercial projects can be prepared for merge.' };
  }
  const cleanReason = context.reason.trim();
  if (!cleanReason || cleanReason.length > 500) {
    return { ok: false, code: 'INVALID_MERGE_REASON', message: 'A merge preparation reason (1-500 chars) is required.' };
  }

  const sourceState = resolveProjectPublicationState(source);
  const targetState = resolveProjectPublicationState(target);
  const blockers: string[] = [];

  if (sourceState === 'Published' && isPrivateProjectDraft(target)) {
    blockers.push('Cannot merge a published project into an unpublished private draft.');
  }
  if (targetState === 'Archived') {
    blockers.push('Target canonical project is archived. Restore target before executing a merge.');
  }

  const sourceProps = countLinkedPropertiesForProject(source, context.properties, context.allProjects);
  const sourceMedia = getProjectMediaBreakdown(source, context.centralMedia);
  const sourceContacts = context.contactCountByProjectId?.get(source.id) ?? 0;

  const sourceSlug = buildCanonicalProjectSlug(source);
  const targetSlug = buildCanonicalProjectSlug(target);
  const slugAliasesToPreserve = Array.from(new Set([sourceSlug, source.id].filter((s) => s && s !== targetSlug)));

  const consolidatableFields: Array<keyof DirectoryProject> = [
    'developerName',
    'reraNumber',
    'expectedPossession',
    'areaRange',
    'priceRange',
    'configurationsSummary',
    'floorPlateDetails',
    'parkingRatioDetails',
    'visitorParkingDetails',
    'powerBackupDetails',
    'waterStpDetails',
    'liftDetails',
    'hvacDetails',
    'developerStockStatus',
  ];

  const fieldConsolidationPreview: Array<{ field: string; sourceValue: string; targetCurrentValue: string }> = [];
  for (const field of consolidatableFields) {
    const srcVal = typeof source[field] === 'string' ? String(source[field]).trim() : '';
    const tgtVal = typeof target[field] === 'string' ? String(target[field]).trim() : '';
    if (srcVal && !tgtVal) {
      fieldConsolidationPreview.push({
        field: String(field),
        sourceValue: srcVal,
        targetCurrentValue: '',
      });
    }
  }

  const nowIso = (context.now ?? new Date()).toISOString();
  const plan: ProjectMergePreparationPlan = {
    id: `prj-merge-${crypto.randomUUID().slice(0, 12)}`,
    sourceProjectId: source.id,
    targetProjectId: target.id,
    status: 'Prepared',
    preparedBy: context.actorId,
    reason: cleanReason,
    createdAt: nowIso,
    updatedAt: nowIso,
    planSnapshot: {
      nonDestructive: true,
      sourceOfficialName: source.officialName,
      targetOfficialName: target.officialName,
      sourceCanonicalSlug: sourceSlug,
      targetCanonicalSlug: targetSlug,
      slugAliasesToPreserve,
      propertiesToRelinkCount: sourceProps.length,
      mediaToRelinkCount: sourceMedia.total,
      contactsToReviewCount: sourceContacts,
      fieldConsolidationPreview,
      blockers,
      readyForControlledExecution: blockers.length === 0,
    },
  };

  return { ok: true, plan };
}

export function evaluateProjectDeletionEligibility(
  project: DirectoryProject,
  context: {
    linkedPropertyCount: number;
    linkedMediaCount: number;
    linkedContactCount: number;
    linkedEnquiryCount?: number;
  }
): ProjectDeletionEligibility {
  const publicationState = resolveProjectPublicationState(project);
  const provenance = resolveProjectProvenance(project);
  const linkedEnquiryCount = Math.max(0, Math.trunc(context.linkedEnquiryCount ?? 0));
  const blockers: string[] = [];

  if (context.linkedPropertyCount > 0) {
    blockers.push(`Blocked: ${context.linkedPropertyCount} linked property record(s) depend on this project.`);
  }
  if (context.linkedMediaCount > 0) {
    blockers.push(`Blocked: ${context.linkedMediaCount} project/tower media item(s) are linked to this project.`);
  }
  if (context.linkedContactCount > 0) {
    blockers.push(`Blocked: ${context.linkedContactCount} private project contact(s) exist.`);
  }
  if (linkedEnquiryCount > 0) {
    blockers.push(`Blocked: ${linkedEnquiryCount} enquiry record(s) reference this project.`);
  }
  if (['Published', 'Approved', 'Under Review'].includes(publicationState)) {
    blockers.push(`Blocked: project is in ${publicationState} state. Unpublish and archive before deletion review.`);
  }
  if (['chatgpt', 'gemini', 'master-sheet'].includes(provenance)) {
    blockers.push(`Blocked: protected provenance (${provenance}) cannot be deleted.`);
  }
  if (publicationState !== 'Archived' && !project.id.startsWith('TLC-PRJ-DRAFT-')) {
    blockers.push('Blocked: non-draft projects must be archived via governance workflow before deletion review.');
  }

  const archiveCheck = evaluateProjectArchiveEligibility({
    id: project.id,
    officialName: project.officialName,
    division: project.division,
    publicationState,
    provenance,
    linkedPropertyCount: context.linkedPropertyCount,
  });
  if (!archiveCheck.eligible && !project.id.startsWith('TLC-PRJ-DRAFT-') && archiveCheck.reason) {
    if (!blockers.some((b) => b.includes(archiveCheck.reason!))) {
      blockers.push(`Blocked: ${archiveCheck.reason}`);
    }
  }

  return {
    eligible: blockers.length === 0,
    blockers,
    linkedPropertyCount: context.linkedPropertyCount,
    linkedMediaCount: context.linkedMediaCount,
    linkedContactCount: context.linkedContactCount,
    linkedEnquiryCount,
    publicationState,
    provenance,
  };
}

export function computeProjectFieldDiff(
  before: Partial<DirectoryProject> | null,
  after: Partial<DirectoryProject>,
  candidateFields?: readonly string[]
): ProjectFieldDiffItem[] {
  const keys = candidateFields
    ? [...candidateFields]
    : Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after)]));
  const diff: ProjectFieldDiffItem[] = [];
  for (const key of keys) {
    if (AUDIT_EXCLUDED_FIELDS.has(key)) continue;
    const prevVal = before ? (before as Record<string, unknown>)[key] : undefined;
    const nextVal = (after as Record<string, unknown>)[key];
    if (JSON.stringify(prevVal ?? null) !== JSON.stringify(nextVal ?? null)) {
      diff.push({
        field: key,
        before: prevVal ?? null,
        after: nextVal ?? null,
      });
    }
  }
  return diff;
}

export interface ProjectSearchFilterParams {
  q?: string;
  locality?: string;
  zone?: string;
  developer?: string;
  constructionStatus?: string;
  verificationStatus?: string;
  publicationState?: string;
  developerStockStatus?: string;
  hasApprovedMedia?: boolean;
  minCompleteness?: number;
  sort?: 'name' | 'completeness' | 'units';
  offset?: number;
  limit?: number;
  staffViewer: boolean;
}

export function filterAndSearchProjects(
  projects: readonly DirectoryProject[],
  params: ProjectSearchFilterParams,
  context: {
    properties: readonly PropertyItem[];
    centralMedia: readonly PropertyMediaItem[];
  }
): {
  items: Array<
    DirectoryProject & {
      canonicalSlug: string;
      completeness: ProjectCompletenessReport;
      linkedPropertyCount: number;
      approvedMediaCount: number;
    }
  >;
  total: number;
  offset: number;
  limit: number;
} {
  const q = (params.q || '').trim().toLowerCase();
  const locality = (params.locality || '').trim().toLowerCase();
  const zone = (params.zone || '').trim().toLowerCase();
  const developer = (params.developer || '').trim().toLowerCase();
  const constructionStatus = (params.constructionStatus || '').trim().toLowerCase();
  const verificationStatus = (params.verificationStatus || '').trim().toLowerCase();
  const publicationStateFilter = params.staffViewer
    ? (params.publicationState || '').trim().toLowerCase()
    : 'published';
  const stockStatus = (params.developerStockStatus || '').trim().toLowerCase();

  const commercial = projects.filter((p) => {
    if (p.division !== 'Commercial') return false;
    if (!params.staffViewer && (isPrivateProjectDraft(p) || !isProjectPubliclyVisible(p as any))) {
      return false;
    }
    return true;
  });

  const enriched = commercial.map((proj) => {
    const linked = countLinkedPropertiesForProject(proj, context.properties, commercial);
    const media = getProjectMediaBreakdown(proj, context.centralMedia);
    const completeness = evaluateProjectCompleteness(proj, {
      approvedMediaCount: media.approved.length,
      linkedPropertyCount: linked.length,
    });
    return {
      ...proj,
      canonicalSlug: buildCanonicalProjectSlug(proj),
      completeness,
      linkedPropertyCount: linked.length,
      approvedMediaCount: media.approved.length,
    };
  });

  const filtered = enriched.filter((p) => {
    if (q) {
      const hay = [
        p.id,
        p.canonicalSlug,
        p.officialName,
        p.alternateName,
        p.developerName,
        p.locality,
        p.zone,
        p.reraNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (locality && p.locality.toLowerCase() !== locality) return false;
    if (zone && (p.zone || '').toLowerCase() !== zone) return false;
    if (developer && !(p.developerName || '').toLowerCase().includes(developer)) return false;
    if (constructionStatus && (p.constructionStatus || '').toLowerCase() !== constructionStatus) return false;
    if (verificationStatus && (p.verificationStatus || '').toLowerCase() !== verificationStatus) return false;
    if (publicationStateFilter && publicationStateFilter !== 'all') {
      const state = resolveProjectPublicationState(p).toLowerCase();
      if (state !== publicationStateFilter) return false;
    }
    if (stockStatus && (p.developerStockStatus || '').toLowerCase() !== stockStatus) return false;
    if (params.hasApprovedMedia === true && p.approvedMediaCount === 0) return false;
    if (params.hasApprovedMedia === false && p.approvedMediaCount > 0) return false;
    if (typeof params.minCompleteness === 'number' && p.completeness.score < params.minCompleteness) return false;
    return true;
  });

  const sort = params.sort || 'name';
  filtered.sort((a, b) => {
    if (sort === 'completeness') {
      return b.completeness.score - a.completeness.score || a.officialName.localeCompare(b.officialName);
    }
    if (sort === 'units') {
      return b.linkedPropertyCount - a.linkedPropertyCount || a.officialName.localeCompare(b.officialName);
    }
    return a.officialName.localeCompare(b.officialName) || a.id.localeCompare(b.id);
  });

  const offset = Math.max(0, Math.trunc(params.offset ?? 0));
  const limit = Math.min(100, Math.max(1, Math.trunc(params.limit ?? 50)));

  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    offset,
    limit,
  };
}
