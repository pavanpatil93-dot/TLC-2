import {
  AccountStatus,
  DirectoryProject,
  PropertyItem,
  PropertyMediaItem,
  UserRole,
} from '../types/tlc';
import { matchProjectForProperty } from './projectMedia';
import { normalizeProjectNameKey } from './projectNameKey';
import { projectSpecificationFields } from './operationalSpecificationFields';
import {
  classifyDirectoryProjects,
  type ProjectClassificationLabel,
} from './projectDirectoryClassifier';

export type ProjectAdminQueueId =
  | 'all'
  | 'needs-review'
  | 'published'
  | 'drafts'
  | 'approved'
  | 'withdrawn'
  | 'verification-pending'
  | 'no-inventory'
  | 'missing-media'
  | 'duplicates'
  | 'incorrect-data'
  | 'incomplete'
  | 'archived';

export interface ProjectSummaryCounts {
  all: number;
  total: number;
  published: number;
  needsReview: number;
  drafts: number;
  underReview: number;
  verificationPending: number;
  approved: number;
  withdrawn: number;
  noInventory: number;
  activeInventory: number;
  missingMedia: number;
  duplicates: number;
  potentialDuplicates: number;
  incorrectData: number;
  incomplete: number;
  archived: number;
}

export interface ProjectCompletenessPreview {
  score: number;
  tier: 'Incomplete' | 'Basic' | 'Complete' | 'Rich';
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

export interface ProjectWorkspaceCapabilities {
  canViewWorkspace: boolean;
  canCreateDraft: boolean;
  canEditProject: boolean;
  canSubmitForReview: boolean;
  canApproveOrPublish: boolean;
  canArchiveOrRestore: boolean;
  canModerateMedia: boolean;
  canMarkIncorrect: boolean;
  canCompareDuplicates: boolean;
  canPrepareMerge: boolean;
  canManageContacts: boolean;
  canViewAudit: boolean;
  canOverrideIdentity: boolean;
  canDeleteEmptyDraft: boolean;
  isReadOnly: boolean;
  isDeveloperMode: boolean;
}

export interface EnrichedAdminProjectRow {
  project: DirectoryProject;
  canonicalSlug: string;
  publicationState: string;
  coverImageUrl: string;
  linkedProperties: PropertyItem[];
  linkedPropertyCount: number;
  leaseCount: number;
  saleCount: number;
  approvedMediaCount: number;
  pendingMediaCount: number;
  totalMediaCount: number;
  completeness: ProjectCompletenessPreview;
  duplicateWarnings: Array<{
    projectId: string;
    officialName: string;
    locality: string;
    reraNumber: string;
    confidence: 'high' | 'medium';
    score: number;
    reasons: string[];
  }>;
  hasDuplicateWarning: boolean;
  isMissingMedia: boolean;
  isNeedsReview: boolean;
  isDraftQueue: boolean;
  isUnderReview: boolean;
  isVerificationPending: boolean;
  isApproved: boolean;
  isWithdrawn: boolean;
  isNoInventory: boolean;
  isActiveInventory: boolean;
  isIncomplete: boolean;
  isIncorrectData: boolean;
  isArchived: boolean;
  isPublished: boolean;
  identityLocked: boolean;
  identityLockReasons: string[];
  updatedLabel: string;
  possessionLabel: string;
  classificationLabels?: ProjectClassificationLabel[];
  publicDirectoryEligible?: boolean;
}

export const PROJECT_ADMIN_QUEUES: Array<{ id: ProjectAdminQueueId; label: string }> = [
  { id: 'all', label: 'All Projects' },
  { id: 'needs-review', label: 'Needs Review' },
  { id: 'published', label: 'Published' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'approved', label: 'Approved' },
  { id: 'withdrawn', label: 'Withdrawn' },
  { id: 'no-inventory', label: 'No Inventory' },
  { id: 'missing-media', label: 'Missing Media' },
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'incorrect-data', label: 'Incorrect Data' },
  { id: 'archived', label: 'Archived' },
];

export const PROJECT_AMENITY_OPTIONS = [
  '100% DG Power Backup',
  'Centralized HVAC / Chiller',
  'High-Speed Destination Lifts',
  'Multi-Level Covered Parking',
  'EV Charging Bays',
  'Dedicated Visitor Parking',
  '24x7 Security & Boom Barriers',
  'CCTV & Access Turnstiles',
  'Fire NOC & Sprinkler Grid',
  'STP & Rainwater Harvesting',
  'Concierge Reception Lobby',
  'Food Court / Cafeteria',
  'Conference & Auditorium Hub',
  'Fitness Center / Breakout Zone',
  'IGBC / LEED Certified Green Building',
  'Fibre-Optic Redundancy',
] as const;

export const PROJECT_DATA_QUALITY_ISSUES = [
  'Wrong Locality or Zone',
  'Incorrect Developer Attribution',
  'Invalid or Missing MahaRERA Number',
  'Duplicate Project Entry',
  'Outdated Construction / Stock Status',
  'Mismatched Building Specifications',
  'Incorrect Media Attachment',
] as const;

const INTERNAL_STAFF_SET = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.READ_ONLY,
]);

const APPROVAL_STAFF_SET = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.RESIDENTIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
]);

export function getProjectWorkspaceCapabilities(
  role: UserRole,
  status: AccountStatus = 'Active',
  portalView: 'public' | 'admin' = 'admin'
): ProjectWorkspaceCapabilities {
  const active = status === 'Active';
  const isStaff = INTERNAL_STAFF_SET.has(role) && portalView === 'admin';
  const isSuperAdmin = active && isStaff && role === UserRole.SUPER_ADMIN;
  const isApproval = active && isStaff && APPROVAL_STAFF_SET.has(role);
  const isWritableStaff = active && isStaff && role !== UserRole.READ_ONLY;
  const isReadOnly = !active || (isStaff && role === UserRole.READ_ONLY);
  const isDeveloperMode = active && role === UserRole.DEVELOPER;

  return {
    canViewWorkspace: active && (isStaff || isDeveloperMode),
    canCreateDraft: isWritableStaff,
    canEditProject: isWritableStaff || isDeveloperMode,
    canSubmitForReview: isWritableStaff || isDeveloperMode,
    canApproveOrPublish: isApproval,
    canArchiveOrRestore: isApproval,
    canModerateMedia: isApproval,
    canMarkIncorrect: isWritableStaff,
    canCompareDuplicates: isStaff,
    canPrepareMerge: isApproval,
    canManageContacts: isSuperAdmin,
    canViewAudit: isSuperAdmin,
    canOverrideIdentity: isSuperAdmin,
    canDeleteEmptyDraft: isSuperAdmin,
    isReadOnly,
    isDeveloperMode,
  };
}

export function resolveProjectStateLabel(project: DirectoryProject): string {
  const explicit = typeof project.publicationState === 'string' ? project.publicationState.trim() : '';
  if (explicit) return explicit;
  return project.id.startsWith('TLC-PRJ-DRAFT-') ? 'Draft' : 'Published';
}

export function buildProjectSlugPreview(project: Pick<DirectoryProject, 'officialName' | 'locality' | 'canonicalSlug' | 'id'>): string {
  if (typeof project.canonicalSlug === 'string' && project.canonicalSlug.trim()) {
    return project.canonicalSlug.trim().toLowerCase();
  }
  const clean = (val: string) =>
    String(val || '')
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
  const n = clean(project.officialName);
  const l = clean(project.locality);
  if (n && l) return `${n}-${l}`;
  return n || clean(project.id);
}

function hasText(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}

export function evaluateProjectCompletenessPreview(
  project: Partial<DirectoryProject>,
  approvedMediaCount = 0,
  linkedPropertyCount = 0
): ProjectCompletenessPreview {
  const mediaCount = Math.max(0, Math.trunc(approvedMediaCount));
  const propCount = Math.max(0, Math.trunc(linkedPropertyCount));

  const missingRequiredFields: string[] = [];
  const missingRecommendedFields: string[] = [];

  let identity = 0;
  if (hasText(project.officialName)) identity += 12;
  else missingRequiredFields.push('officialName');

  if (hasText(project.locality)) identity += 10;
  else missingRequiredFields.push('locality');

  if (hasText(project.developerName)) identity += 10;
  else missingRequiredFields.push('developerName');

  if (hasText(project.reraNumber)) identity += 8;
  else missingRecommendedFields.push('reraNumber');

  let specifications = 0;
  if (hasText(project.constructionStatus)) specifications += 8;
  else missingRequiredFields.push('constructionStatus');

  if (hasText(project.expectedPossession)) specifications += 5;
  else missingRecommendedFields.push('expectedPossession');

  if (hasText(project.areaRange) || hasText(project.floorPlateDetails)) specifications += 5;
  else missingRecommendedFields.push('areaRange');

  if (hasText(project.configurationsSummary)) specifications += 5;
  else missingRecommendedFields.push('configurationsSummary');

  const infraKeys: Array<keyof DirectoryProject> = [
    'parkingRatioDetails',
    'powerBackupDetails',
    'waterStpDetails',
    'liftDetails',
    'hvacDetails',
  ];
  const filledInfra = infraKeys.filter((k) => hasText(project[k]));
  specifications += Math.min(12, filledInfra.length * 3);
  for (const k of infraKeys) {
    if (!hasText(project[k])) missingRecommendedFields.push(String(k));
  }

  let media = 0;
  if (mediaCount >= 3) media = 15;
  else if (mediaCount >= 1) media = 10;
  else missingRecommendedFields.push('approvedProjectMedia');

  let inventory = 0;
  if (propCount > 0) inventory += 6;
  if (hasText(project.developerStockStatus) && project.developerStockStatus !== 'Unknown') {
    inventory += 4;
  } else {
    missingRecommendedFields.push('developerStockStatus');
  }

  const score = Math.min(100, identity + specifications + media + inventory);
  let tier: ProjectCompletenessPreview['tier'] = 'Incomplete';
  if (missingRequiredFields.length === 0 && score >= 85) tier = 'Rich';
  else if (missingRequiredFields.length === 0 && score >= 65) tier = 'Complete';
  else if (missingRequiredFields.length === 0 && score >= 40) tier = 'Basic';

  return {
    score,
    tier,
    missingRequiredFields,
    missingRecommendedFields,
    breakdown: { identity, specifications, media, inventory },
    approvedMediaCount: mediaCount,
    linkedPropertyCount: propCount,
  };
}

function tokensFor(value: string): Set<string> {
  return new Set(
    normalizeProjectNameKey(value)
      .split(' ')
      .filter((t) => t.length >= 2)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return hit / (a.size + b.size - hit);
}

export function findClientDuplicateWarnings(
  candidate: Partial<DirectoryProject>,
  allProjects: readonly DirectoryProject[],
  excludeId?: string
): EnrichedAdminProjectRow['duplicateWarnings'] {
  const nameKey = normalizeProjectNameKey(candidate.officialName || '');
  const altKey = normalizeProjectNameKey(candidate.alternateName || '');
  const locKey = normalizeProjectNameKey(candidate.locality || '');
  const rera = String(candidate.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const candidateTokens = tokensFor(candidate.officialName || '');
  if (!nameKey && !rera) return [];

  const warnings: EnrichedAdminProjectRow['duplicateWarnings'] = [];
  for (const other of allProjects) {
    if (other.division !== 'Commercial' || (excludeId && other.id === excludeId)) continue;
    const otherState = resolveProjectStateLabel(other);
    if (otherState === 'Archived') continue;

    const reasons: string[] = [];
    let score = 0;
    const otherName = normalizeProjectNameKey(other.officialName || '');
    const otherAlt = normalizeProjectNameKey(other.alternateName || '');
    const otherLoc = normalizeProjectNameKey(other.locality || '');
    const otherRera = String(other.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (rera && /^P\d{5,}$/.test(rera) && rera === otherRera) {
      reasons.push('Exact MahaRERA registration match');
      score = Math.max(score, 100);
    }

    const sameLoc = Boolean(locKey && otherLoc && locKey === otherLoc);
    if (nameKey && otherName && nameKey === otherName) {
      if (sameLoc) {
        reasons.push('Exact project name and locality match');
        score = Math.max(score, 95);
      } else {
        reasons.push('Same project name in another locality');
        score = Math.max(score, 78);
      }
    }
    if ((altKey && (altKey === otherName || altKey === otherAlt)) || (otherAlt && otherAlt === nameKey)) {
      reasons.push('Matches alternate project name');
      score = Math.max(score, sameLoc ? 88 : 72);
    }
    if (score < 85 && sameLoc) {
      const sim = jaccard(candidateTokens, tokensFor(other.officialName || ''));
      if (sim >= 0.75) {
        reasons.push(`Similar project name (${Math.round(sim * 100)}%) in ${other.locality}`);
        score = Math.max(score, Math.round(sim * 85));
      }
    }

    if (reasons.length > 0) {
      warnings.push({
        projectId: other.id,
        officialName: other.officialName,
        locality: other.locality,
        reraNumber: other.reraNumber || '',
        confidence: score >= 85 ? 'high' : 'medium',
        score,
        reasons,
      });
    }
  }
  return warnings.sort((a, b) => b.score - a.score || a.officialName.localeCompare(b.officialName));
}

export function countProjectTransactionInventory(
  linkedProperties: readonly PropertyItem[]
): { leaseCount: number; saleCount: number } {
  let leaseCount = 0;
  let saleCount = 0;
  for (const unit of linkedProperties) {
    const tx = String(unit.transactionType || '').toLowerCase();
    const tab = String(unit.tab || '').toLowerCase();
    if (
      tab.includes('out') ||
      tab.includes('pre') ||
      tx.includes('sale') ||
      tx.includes('pre-leased')
    ) {
      saleCount++;
    } else if (tab.includes('lease') || tx.includes('lease') || tx.includes('rent')) {
      leaseCount++;
    }
  }
  return { leaseCount, saleCount };
}

export function buildEnrichedAdminProjectRows(
  projects: readonly DirectoryProject[],
  properties: readonly PropertyItem[],
  centralMedia: readonly PropertyMediaItem[]
): EnrichedAdminProjectRow[] {
  const commercial = projects.filter((p) => p.division === 'Commercial');
  const classifiedSummary = classifyDirectoryProjects(commercial, {
    properties,
    centralMediaLibrary: centralMedia,
  });
  const classMap = new Map(classifiedSummary.records.map((r) => [r.projectId, r]));

  return commercial.map((project) => {
    const aliases = new Set(
      [normalizeProjectNameKey(project.officialName || ''), normalizeProjectNameKey(project.alternateName || '')].filter(Boolean)
    );
    const linkedProperties = properties.filter((unit) => {
      if (unit.projectId) return unit.projectId === project.id;
      const matched = matchProjectForProperty(unit, commercial);
      if (matched) return matched.id === project.id;
      const unitKey = normalizeProjectNameKey(unit.projectName || '');
      return Boolean(unitKey && aliases.has(unitKey));
    });
    const { leaseCount, saleCount } = countProjectTransactionInventory(linkedProperties);

    const projectNameKey = normalizeProjectNameKey(project.officialName || '');
    const projectMedia = centralMedia.filter((m) => {
      if (m.propertyId || m.propertyCode) return false;
      if (m.scope !== 'PROJECT' && m.scope !== 'TOWER') return false;
      if (m.projectId) return m.projectId === project.id;
      return Boolean(projectNameKey && normalizeProjectNameKey(m.projectName || '') === projectNameKey);
    });
    const approvedMedia = projectMedia.filter(
      (m) => m.approvedForPublic === true && m.approvalStatus === 'Approved'
    );
    const approvedMediaCount = approvedMedia.length;
    const pendingMediaCount = projectMedia.filter(
      (m) => m.approvalStatus !== 'Approved' && m.approvalStatus !== 'Rejected'
    ).length;
    const coverMedia =
      approvedMedia.find((m) => m.isProjectCover) ||
      approvedMedia[0] ||
      projectMedia.find((m) => m.isProjectCover) ||
      projectMedia[0];
    const coverImageUrl = coverMedia?.url || project.coverImageUrl || '';

    const publicationState = resolveProjectStateLabel(project);
    const completeness = evaluateProjectCompletenessPreview(
      project,
      approvedMediaCount,
      linkedProperties.length
    );
    const duplicateWarnings = findClientDuplicateWarnings(project, commercial, project.id);

    const isArchived = publicationState === 'Archived';
    const isPublished = publicationState === 'Published';
    const isUnderReview = !isArchived && publicationState === 'Under Review';
    const isApproved = !isArchived && publicationState === 'Approved';
    const isWithdrawn = !isArchived && publicationState === 'Withdrawn';
    const isVerificationPending =
      !isArchived &&
      (project.verificationStatus === 'Needs Review' ||
        isUnderReview ||
        publicationState === 'Returned for Correction');
    const isNeedsReview =
      !isArchived &&
      (publicationState === 'Under Review' ||
        publicationState === 'Returned for Correction' ||
        publicationState === 'Approved' ||
        project.verificationStatus === 'Needs Review' ||
        Boolean(project.pendingDeveloperProposal));
    const isDraftQueue =
      !isArchived &&
      (publicationState === 'Draft' ||
        publicationState === 'Returned for Correction' ||
        publicationState === 'Withdrawn');
    const isNoInventory = !isArchived && linkedProperties.length === 0;
    const isActiveInventory = !isArchived && linkedProperties.length > 0;
    const isIncomplete =
      !isArchived && (completeness.tier === 'Incomplete' || completeness.score < 50);
    const isMissingMedia = !isArchived && approvedMediaCount === 0;
    const isIncorrectData = !isArchived && Boolean(project.dataQualityFlagged);
    const hasDuplicateWarning = !isArchived && duplicateWarnings.length > 0;

    const identityLockReasons: string[] = [];
    if (project.identityLocked) identityLockReasons.push('Identity explicitly locked');
    if (['Published', 'Approved', 'Under Review'].includes(publicationState)) {
      identityLockReasons.push(`Project is in ${publicationState} state`);
    }
    if (linkedProperties.length > 0) {
      identityLockReasons.push(`${linkedProperties.length} linked unit(s) depend on identity`);
    }

    const updatedRaw = project.updatedAt || project.dataQualityFlaggedAt || '';
    const updatedLabel = updatedRaw
      ? updatedRaw.slice(0, 10)
      : linkedProperties[0]?.lastUpdated?.slice(0, 10) || 'Synced';
    const possessionLabel = project.expectedPossession || project.mahareraValidityDate || 'Immediate';

    return {
      project,
      canonicalSlug: buildProjectSlugPreview(project),
      publicationState,
      coverImageUrl,
      linkedProperties,
      linkedPropertyCount: linkedProperties.length,
      leaseCount,
      saleCount,
      approvedMediaCount,
      pendingMediaCount,
      totalMediaCount: projectMedia.length,
      completeness,
      duplicateWarnings,
      hasDuplicateWarning,
      isMissingMedia,
      isNeedsReview,
      isDraftQueue,
      isUnderReview,
      isVerificationPending,
      isApproved,
      isWithdrawn,
      isNoInventory,
      isActiveInventory,
      isIncomplete,
      isIncorrectData,
      isArchived,
      isPublished,
      identityLocked: identityLockReasons.length > 0,
      identityLockReasons,
      updatedLabel,
      possessionLabel,
      classificationLabels: classMap.get(project.id)?.labels ?? [],
      publicDirectoryEligible: classMap.get(project.id)?.publicEligible ?? false,
    };
  });
}

export function computeProjectWorkspaceCounts(rows: readonly EnrichedAdminProjectRow[]): ProjectSummaryCounts {
  const activeCount = rows.filter((r) => !r.isArchived).length;
  const dupCount = rows.filter((r) => r.hasDuplicateWarning).length;
  return {
    all: activeCount,
    total: rows.length,
    published: rows.filter((r) => r.isPublished).length,
    needsReview: rows.filter((r) => r.isNeedsReview).length,
    drafts: rows.filter((r) => !r.isArchived && r.publicationState === 'Draft').length,
    underReview: rows.filter((r) => r.isUnderReview).length,
    verificationPending: rows.filter((r) => r.isVerificationPending).length,
    approved: rows.filter((r) => r.isApproved).length,
    withdrawn: rows.filter((r) => r.isWithdrawn).length,
    noInventory: rows.filter((r) => r.isNoInventory).length,
    activeInventory: rows.filter((r) => r.isActiveInventory).length,
    missingMedia: rows.filter((r) => r.isMissingMedia).length,
    duplicates: dupCount,
    potentialDuplicates: dupCount,
    incorrectData: rows.filter((r) => r.isIncorrectData).length,
    incomplete: rows.filter((r) => r.isIncomplete).length,
    archived: rows.filter((r) => r.isArchived).length,
  };
}

export interface AdminProjectFilters {
  queue: ProjectAdminQueueId;
  query: string;
  locality: string;
  zone: string;
  developerFilter?: string;
  categoryFilter?: string;
  verificationFilter?: string;
  publicationFilter?: string;
  inventoryFilter?: '' | 'active' | 'none';
  constructionStatus: string;
  completenessTier: '' | ProjectCompletenessPreview['tier'];
  sortBy: 'name' | 'developer' | 'completeness' | 'inventory' | 'lease' | 'sale' | 'updated';
  sortDir?: 'asc' | 'desc';
  classificationLabel?: '' | ProjectClassificationLabel;
}

export function filterAdminProjectRows(
  rows: readonly EnrichedAdminProjectRow[],
  filters: AdminProjectFilters
): EnrichedAdminProjectRow[] {
  const q = filters.query.trim().toLowerCase();
  const loc = filters.locality.trim().toLowerCase();
  const zone = filters.zone.trim().toLowerCase();
  const dev = (filters.developerFilter || '').trim().toLowerCase();
  const cat = (filters.categoryFilter || '').trim().toLowerCase();
  const ver = (filters.verificationFilter || '').trim().toLowerCase();
  const pub = (filters.publicationFilter || '').trim().toLowerCase();
  const status = filters.constructionStatus.trim().toLowerCase();

  const matched = rows.filter((row) => {
    switch (filters.queue) {
      case 'all':
        if (row.isArchived) return false;
        break;
      case 'published':
        if (!row.isPublished) return false;
        break;
      case 'needs-review':
        if (!row.isNeedsReview) return false;
        break;
      case 'drafts':
        if (!row.isDraftQueue) return false;
        break;
      case 'approved':
        if (!row.isApproved) return false;
        break;
      case 'withdrawn':
        if (!row.isWithdrawn) return false;
        break;
      case 'verification-pending':
        if (!row.isVerificationPending) return false;
        break;
      case 'no-inventory':
        if (!row.isNoInventory) return false;
        break;
      case 'missing-media':
        if (!row.isMissingMedia) return false;
        break;
      case 'duplicates':
        if (!row.hasDuplicateWarning) return false;
        break;
      case 'incorrect-data':
        if (!row.isIncorrectData) return false;
        break;
      case 'incomplete':
        if (!row.isIncomplete) return false;
        break;
      case 'archived':
        if (!row.isArchived) return false;
        break;
    }

    if (loc && row.project.locality.toLowerCase() !== loc) return false;
    if (zone && (row.project.zone || '').toLowerCase() !== zone) return false;
    if (dev && (row.project.developerName || '').toLowerCase() !== dev) return false;
    if (cat && (row.project.category || '').toLowerCase() !== cat) return false;
    if (ver && (row.project.verificationStatus || '').toLowerCase() !== ver) return false;
    if (pub && row.publicationState.toLowerCase() !== pub) return false;
    if (filters.inventoryFilter === 'active' && row.linkedPropertyCount === 0) return false;
    if (filters.inventoryFilter === 'none' && row.linkedPropertyCount > 0) return false;
    if (status && (row.project.constructionStatus || '').toLowerCase() !== status) return false;
    if (filters.completenessTier && row.completeness.tier !== filters.completenessTier) return false;
    if (
      filters.classificationLabel &&
      !(row.classificationLabels ?? []).includes(filters.classificationLabel)
    ) {
      return false;
    }

    if (q) {
      const hay = [
        row.project.id,
        row.canonicalSlug,
        row.project.officialName,
        row.project.alternateName,
        row.project.developerName,
        row.project.locality,
        row.project.sublocality,
        row.project.reraNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = filters.sortDir === 'desc' ? -1 : 1;
  const sorted = [...matched];
  sorted.sort((a, b) => {
    if (filters.sortBy === 'developer') {
      return (
        dir * (a.project.developerName || '').localeCompare(b.project.developerName || '') ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    if (filters.sortBy === 'completeness') {
      return (
        (filters.sortDir === 'asc'
          ? a.completeness.score - b.completeness.score
          : b.completeness.score - a.completeness.score) ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    if (filters.sortBy === 'inventory') {
      return (
        (filters.sortDir === 'asc'
          ? a.linkedPropertyCount - b.linkedPropertyCount
          : b.linkedPropertyCount - a.linkedPropertyCount) ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    if (filters.sortBy === 'lease') {
      return (
        (filters.sortDir === 'asc' ? a.leaseCount - b.leaseCount : b.leaseCount - a.leaseCount) ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    if (filters.sortBy === 'sale') {
      return (
        (filters.sortDir === 'asc' ? a.saleCount - b.saleCount : b.saleCount - a.saleCount) ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    if (filters.sortBy === 'updated') {
      return (
        (filters.sortDir === 'asc'
          ? a.updatedLabel.localeCompare(b.updatedLabel)
          : b.updatedLabel.localeCompare(a.updatedLabel)) ||
        a.project.officialName.localeCompare(b.project.officialName)
      );
    }
    return dir * a.project.officialName.localeCompare(b.project.officialName);
  });

  return sorted;
}

export function detectProtectedIdentityChanges(
  existing: DirectoryProject | null,
  draftValues: {
    officialName: string;
    locality: string;
    reraNumber: string;
    canonicalSlug?: string;
  }
): string[] {
  if (!existing) return [];
  const changed: string[] = [];
  if (draftValues.officialName.trim() !== (existing.officialName || '').trim()) changed.push('officialName');
  if (draftValues.locality.trim() !== (existing.locality || '').trim()) changed.push('locality');
  if (draftValues.reraNumber.trim() !== (existing.reraNumber || '').trim()) changed.push('reraNumber');
  return changed;
}

export const PROJECT_EDITOR_STEPS = [
  { id: 1, key: 'identity', title: 'Identity' },
  { id: 2, key: 'specifications', title: 'Specifications' },
  { id: 3, key: 'media', title: 'Media' },
  { id: 4, key: 'contacts', title: 'Contacts & Access' },
  { id: 5, key: 'review', title: 'Review & Publish' },
] as const;

export const PROJECT_SPEC_COUNT = projectSpecificationFields.length;
