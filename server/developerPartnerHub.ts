/**
 * P1-03 & P1-04: Developer progressive contact-access engine (>90% completeness),
 * 30-day inventory reconfirmation, CP brokerage offers (verified brokers only),
 * CP empanelment, project-specific client registration terms, and sourcing manager discovery.
 */

export const RECONFIRMATION_CYCLE_DAYS = 30;
export const DEVELOPER_UNLIMITED_COMPLETENESS_THRESHOLD = 90;

export type DeveloperStockReconfirmStatus = 'Active' | 'Limited' | 'Sold Out';
export type CpCommissionType = 'SALE_PERCENT' | 'LEASE_MONTHS' | 'HYBRID';
export type CpOfferStatus = 'Active' | 'Paused' | 'Archived';
export type CpEmpanelmentStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';
export type ClientRegistrationPhoneMode = 'MASKED_LAST4' | 'FULL_ON_VISIT_CONFIRM';

export interface DeveloperProjectSummary {
  id: string;
  officialName: string;
  division?: string;
  category?: string;
  subcategory?: string;
  locality?: string;
  developerName?: string;
  reraNumber?: string;
  areaRange?: string;
  priceRange?: string;
  configurationsSummary?: string;
  totalFloors?: number;
  developerStockStatus?: string;
  developerId?: string;
  publicationState?: string;
  mergedIntoProjectId?: string;
  submittedById?: string;
  authorizedAccountIds?: string[];
  updatedAt?: string;
}

export interface DeveloperProjectReconfirmation {
  projectId: string;
  stockStatus: DeveloperStockReconfirmStatus;
  availableUnitsCount?: number;
  note: string;
  reconfirmedBy: string;
  reconfirmedAt: string;
  nextDueAt: string;
}

export interface DeveloperCpBrokerageOffer {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  commissionType: CpCommissionType;
  commissionValue: number;
  paymentTerms: string;
  notes: string;
  status: CpOfferStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperCpEmpanelment {
  id: string;
  projectId: string;
  projectName: string;
  brokerUserId: string;
  brokerProfileId?: string;
  brokerName: string;
  brokerCompany: string;
  brokerRera: string;
  proposedTeamSize?: number;
  note: string;
  status: CpEmpanelmentStatus;
  decisionReason?: string;
  decidedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperClientRegistrationTerms {
  projectId: string;
  projectName: string;
  revision: number;
  protectionWindowDays: number;
  registrationLeadNoticeHours: number;
  requireJointSiteVisit: boolean;
  clientPhoneMode: ClientRegistrationPhoneMode;
  termsSummary: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DeveloperProjectReconfirmationStatus {
  projectId: string;
  projectName: string;
  stockStatus: string;
  lastReconfirmedAt: string | null;
  nextDueAt: string | null;
  daysSinceReconfirmation: number | null;
  reconfirmationDue: boolean;
}

export interface DeveloperProjectCompletenessItem {
  projectId: string;
  projectName: string;
  completenessPct: number;
  missingFields: string[];
  hasPoc: boolean;
}

export interface DeveloperReadinessSummary {
  profileCompletenessPct: number;
  projectCompletenessPct: number;
  overallCompletenessPct: number;
  thresholdPct: number;
  unlimitedEligibleDiscovery: boolean;
  contactAccessTier: 'UNLIMITED_ELIGIBLE' | 'PROGRESSIVE_GATED';
  paidServicesEnabled: false;
  missingProfileFields: string[];
  projectChecks: DeveloperProjectCompletenessItem[];
  reconfirmations: DeveloperProjectReconfirmationStatus[];
  reconfirmationCycleDays: number;
  dueReconfirmationCount: number;
}

function nonEmpty(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function evaluateProjectCompleteness(
  project: DeveloperProjectSummary,
  pocCount: number,
): DeveloperProjectCompletenessItem {
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: 'Official project name', ok: nonEmpty(project.officialName) },
    { label: 'Locality', ok: nonEmpty(project.locality) },
    { label: 'Developer entity name', ok: nonEmpty(project.developerName) },
    { label: 'MahaRERA registration', ok: nonEmpty(project.reraNumber) },
    { label: 'Area range', ok: nonEmpty(project.areaRange) },
    { label: 'Price range', ok: nonEmpty(project.priceRange) },
    { label: 'Configurations summary', ok: nonEmpty(project.configurationsSummary) },
    { label: 'Stock status', ok: nonEmpty(project.developerStockStatus) },
    { label: 'Active Sales/Sourcing POC', ok: pocCount > 0 },
  ];
  const passed = checks.filter((c) => c.ok).length;
  return {
    projectId: project.id,
    projectName: project.officialName,
    completenessPct: Math.round((passed / checks.length) * 100),
    missingFields: checks.filter((c) => !c.ok).map((c) => c.label),
    hasPoc: pocCount > 0,
  };
}

export function computeNextReconfirmationDueAt(reconfirmedAtIso: string): string {
  const base = Date.parse(reconfirmedAtIso);
  const ts = Number.isFinite(base) ? base : Date.now();
  return new Date(ts + RECONFIRMATION_CYCLE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function evaluateReconfirmationStatus(
  project: DeveloperProjectSummary,
  record: DeveloperProjectReconfirmation | undefined,
  nowMs = Date.now(),
): DeveloperProjectReconfirmationStatus {
  const lastAt = record?.reconfirmedAt ?? (nonEmpty(project.updatedAt) ? project.updatedAt! : null);
  const parsedMs = lastAt ? Date.parse(lastAt) : NaN;
  const validLast = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : null;
  const daysSince = validLast ? Math.max(0, Math.floor((nowMs - parsedMs) / (24 * 60 * 60 * 1000))) : null;
  const nextDueAt = record?.nextDueAt ?? (validLast ? computeNextReconfirmationDueAt(validLast) : null);
  const reconfirmationDue = validLast === null || daysSince === null || daysSince > RECONFIRMATION_CYCLE_DAYS;
  return {
    projectId: project.id,
    projectName: project.officialName,
    stockStatus: record?.stockStatus ?? project.developerStockStatus ?? 'Active',
    lastReconfirmedAt: validLast,
    nextDueAt,
    daysSinceReconfirmation: daysSince,
    reconfirmationDue,
  };
}

export function evaluateDeveloperReadiness(args: {
  profile: { name?: string; company?: string; phone?: string; email?: string; reraNumber?: string };
  projects: DeveloperProjectSummary[];
  pocCountByProjectId: Record<string, number>;
  reconfirmationsByProjectId: Record<string, DeveloperProjectReconfirmation | undefined>;
  nowMs?: number;
}): DeveloperReadinessSummary {
  const profileChecks: Array<{ label: string; ok: boolean }> = [
    { label: 'Authorized contact name', ok: nonEmpty(args.profile.name) },
    { label: 'Developer company name', ok: nonEmpty(args.profile.company) },
    { label: 'Verified mobile number', ok: nonEmpty(args.profile.phone) },
    { label: 'Official email address', ok: nonEmpty(args.profile.email) },
    { label: 'RERA / Corporate registration', ok: nonEmpty(args.profile.reraNumber) },
  ];
  const profilePassed = profileChecks.filter((c) => c.ok).length;
  const profileCompletenessPct = Math.round((profilePassed / profileChecks.length) * 100);
  const missingProfileFields = profileChecks.filter((c) => !c.ok).map((c) => c.label);

  const activeProjects = args.projects.filter((p) => p.publicationState !== 'Archived');
  const eligibleProjects = activeProjects.filter((p) => p.developerStockStatus !== 'Sold Out');
  const projectChecks = eligibleProjects.map((proj) =>
    evaluateProjectCompleteness(proj, args.pocCountByProjectId[proj.id] ?? 0),
  );
  const projectCompletenessPct =
    projectChecks.length > 0
      ? Math.round(projectChecks.reduce((sum, item) => sum + item.completenessPct, 0) / projectChecks.length)
      : 0;

  const overallCompletenessPct =
    projectChecks.length > 0
      ? Math.round((profileCompletenessPct + projectCompletenessPct) / 2)
      : Math.round(profileCompletenessPct * 0.5);

  const hasEligibleActiveProject = eligibleProjects.length > 0;
  const reconfirmations = activeProjects.map((proj) =>
    evaluateReconfirmationStatus(proj, args.reconfirmationsByProjectId[proj.id], args.nowMs),
  );
  const dueReconfirmationCount = reconfirmations.filter((r) => r.reconfirmationDue).length;

  const unlimitedEligibleDiscovery =
    overallCompletenessPct > DEVELOPER_UNLIMITED_COMPLETENESS_THRESHOLD && hasEligibleActiveProject;

  return {
    profileCompletenessPct,
    projectCompletenessPct,
    overallCompletenessPct,
    thresholdPct: DEVELOPER_UNLIMITED_COMPLETENESS_THRESHOLD,
    unlimitedEligibleDiscovery,
    contactAccessTier: unlimitedEligibleDiscovery ? 'UNLIMITED_ELIGIBLE' : 'PROGRESSIVE_GATED',
    paidServicesEnabled: false,
    missingProfileFields,
    projectChecks,
    reconfirmations,
    reconfirmationCycleDays: RECONFIRMATION_CYCLE_DAYS,
    dueReconfirmationCount,
  };
}

export function validateCpBrokerageOfferInput(body: Record<string, unknown>):
  | {
      ok: true;
      value: {
        id?: string;
        projectId: string;
        commissionType: CpCommissionType;
        commissionValue: number;
        paymentTerms: string;
        notes: string;
        status: CpOfferStatus;
      };
    }
  | { ok: false; message: string } {
  const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';
  if (!projectId) {
    return { ok: false, message: 'Project ID is required for CP brokerage offer.' };
  }
  const commissionType = body.commissionType as CpCommissionType;
  if (!['SALE_PERCENT', 'LEASE_MONTHS', 'HYBRID'].includes(commissionType)) {
    return { ok: false, message: 'Invalid commissionType. Use SALE_PERCENT, LEASE_MONTHS, or HYBRID.' };
  }
  const commissionValue = Number(body.commissionValue);
  const maxVal = commissionType === 'LEASE_MONTHS' ? 6 : 10;
  if (!Number.isFinite(commissionValue) || commissionValue <= 0 || commissionValue > maxVal) {
    return {
      ok: false,
      message:
        commissionType === 'LEASE_MONTHS'
          ? 'Lease brokerage offer must be between 0.1 and 6 months rent.'
          : 'Brokerage offer percentage must be between 0.1% and 10%.',
    };
  }
  const paymentTerms = typeof body.paymentTerms === 'string' ? body.paymentTerms.trim() : '';
  if (paymentTerms.length < 3 || paymentTerms.length > 240) {
    return { ok: false, message: 'Payment terms must be 3–240 characters.' };
  }
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
  const status = (typeof body.status === 'string' ? body.status : 'Active') as CpOfferStatus;
  if (!['Active', 'Paused', 'Archived'].includes(status)) {
    return { ok: false, message: 'Offer status must be Active, Paused, or Archived.' };
  }
  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
  return {
    ok: true,
    value: {
      id,
      projectId,
      commissionType,
      commissionValue: Math.round(commissionValue * 100) / 100,
      paymentTerms,
      notes,
      status,
    },
  };
}

export function validateClientRegistrationTermsInput(body: Record<string, unknown>):
  | {
      ok: true;
      value: {
        protectionWindowDays: number;
        registrationLeadNoticeHours: number;
        requireJointSiteVisit: boolean;
        clientPhoneMode: ClientRegistrationPhoneMode;
        termsSummary: string;
      };
    }
  | { ok: false; message: string } {
  const protectionWindowDays = Number(body.protectionWindowDays);
  if (!Number.isInteger(protectionWindowDays) || protectionWindowDays < 1 || protectionWindowDays > 365) {
    return { ok: false, message: 'Client protection window must be 1–365 days.' };
  }
  const registrationLeadNoticeHours = Number(body.registrationLeadNoticeHours ?? 24);
  if (
    !Number.isInteger(registrationLeadNoticeHours) ||
    registrationLeadNoticeHours < 0 ||
    registrationLeadNoticeHours > 168
  ) {
    return { ok: false, message: 'Registration lead notice must be 0–168 hours.' };
  }
  const requireJointSiteVisit = body.requireJointSiteVisit !== false;
  const clientPhoneMode = (body.clientPhoneMode ?? 'MASKED_LAST4') as ClientRegistrationPhoneMode;
  if (!['MASKED_LAST4', 'FULL_ON_VISIT_CONFIRM'].includes(clientPhoneMode)) {
    return { ok: false, message: 'clientPhoneMode must be MASKED_LAST4 or FULL_ON_VISIT_CONFIRM.' };
  }
  const termsSummary = typeof body.termsSummary === 'string' ? body.termsSummary.trim() : '';
  if (termsSummary.length < 5 || termsSummary.length > 600) {
    return { ok: false, message: 'Registration terms summary must be 5–600 characters.' };
  }
  return {
    ok: true,
    value: {
      protectionWindowDays,
      registrationLeadNoticeHours,
      requireJointSiteVisit,
      clientPhoneMode,
      termsSummary,
    },
  };
}

export function projectSourcingManagerDiscovery<
  TContact extends { id: string; name: string; role: string; phone: string; email?: string },
>(project: DeveloperProjectSummary, contacts: TContact[]) {
  if (project.developerStockStatus === 'Sold Out') {
    return {
      projectId: project.id,
      projectName: project.officialName,
      locality: project.locality || '',
      soldOutTlcRouting: true,
      routedTo: 'TLC Concierge (+91 9766880099)',
      sourcingManagers: [] as TContact[],
    };
  }
  return {
    projectId: project.id,
    projectName: project.officialName,
    locality: project.locality || '',
    soldOutTlcRouting: false,
    routedTo: null as string | null,
    sourcingManagers: contacts.filter((c) => c.role === 'Sourcing manager'),
  };
}

// =========================================================================
// P1-05 (Rule 28): Paid Authorized Developer Broker-Database Export Infrastructure
// Pricing and instant download remain disabled until founder/finance approval.
// =========================================================================

export type DeveloperBrokerExportPackageCode =
  | 'VERIFIED_CP_ROSTER_EXPORT'
  | 'LOCALITY_CP_SHORTLIST_EXPORT';

export type DeveloperBrokerExportStatus =
  | 'Pending Super Admin Approval'
  | 'Approved (Awaiting Paid Activation)'
  | 'Rejected';

export interface DeveloperBrokerExportPackage {
  code: DeveloperBrokerExportPackageCode;
  label: string;
  description: string;
  priceInr: null;
  pricingStatus: 'Disabled during beta (Super Admin approval required)';
  paidExportEnabled: false;
  requiresSuperAdminApproval: true;
}

export interface DeveloperBrokerExportRequest {
  id: string;
  developerUserId: string;
  developerName: string;
  developerCompany: string;
  packageCode: DeveloperBrokerExportPackageCode;
  targetLocalities: string[];
  segments: string[];
  businessPurpose: string;
  readinessPctAtRequest: number;
  status: DeveloperBrokerExportStatus;
  paidExportEnabled: false;
  decisionReason?: string;
  decidedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export const DEVELOPER_BROKER_EXPORT_PACKAGES: readonly DeveloperBrokerExportPackage[] = [
  {
    code: 'VERIFIED_CP_ROSTER_EXPORT',
    label: 'Verified Commercial Channel Partner Roster',
    description:
      'Authorized export of TLC-verified, consent-enabled Pune & PCMC commercial broker partners once paid monetization is enabled.',
    priceInr: null,
    pricingStatus: 'Disabled during beta (Super Admin approval required)',
    paidExportEnabled: false,
    requiresSuperAdminApproval: true,
  },
  {
    code: 'LOCALITY_CP_SHORTLIST_EXPORT',
    label: 'Micro-Market Channel Partner Shortlist',
    description:
      'Corridor-scoped active broker roster filtered by commercial asset class and verified RERA status.',
    priceInr: null,
    pricingStatus: 'Disabled during beta (Super Admin approval required)',
    paidExportEnabled: false,
    requiresSuperAdminApproval: true,
  },
] as const;

const VALID_EXPORT_PACKAGE_CODES = new Set<DeveloperBrokerExportPackageCode>([
  'VERIFIED_CP_ROSTER_EXPORT',
  'LOCALITY_CP_SHORTLIST_EXPORT',
]);

export function validateDeveloperBrokerExportInput(body: Record<string, unknown>):
  | {
      ok: true;
      value: {
        packageCode: DeveloperBrokerExportPackageCode;
        targetLocalities: string[];
        segments: string[];
        businessPurpose: string;
      };
    }
  | { ok: false; message: string } {
  const packageCode = String(body.packageCode || '').trim() as DeveloperBrokerExportPackageCode;
  if (!VALID_EXPORT_PACKAGE_CODES.has(packageCode)) {
    return {
      ok: false,
      message: 'Select a valid broker-database export package (VERIFIED_CP_ROSTER_EXPORT or LOCALITY_CP_SHORTLIST_EXPORT).',
    };
  }
  const rawLocalities = Array.isArray(body.targetLocalities) ? body.targetLocalities : [];
  const targetLocalities = rawLocalities
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .slice(0, 10);
  const rawSegments = Array.isArray(body.segments) ? body.segments : ['Commercial'];
  const segments = rawSegments
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .slice(0, 5);
  const businessPurpose = typeof body.businessPurpose === 'string' ? body.businessPurpose.trim() : '';
  if (businessPurpose.length < 10 || businessPurpose.length > 300) {
    return {
      ok: false,
      message: 'Provide a clear commercial project outreach purpose (10 to 300 characters).',
    };
  }
  return {
    ok: true,
    value: {
      packageCode,
      targetLocalities,
      segments: segments.length > 0 ? segments : ['Commercial'],
      businessPurpose,
    },
  };
}
