import { activeUnitConflict, isActiveIntakeUnit } from '../src/utils/propertyIntakeTerms.js';
import { databasePublicationEnabled } from './databasePublication.js';
import { historicalRecoveryPublicationRowsSql, type RecoveryPublicationRow } from './historicalRecoveryPublication.js';
import { canManageFollowUps, parseFollowUp, followUpHistory, appendFollowUp, type FollowUp, type FollowUpInput } from './enquiryOperations.js';
import type { ProjectContactRow } from './projectContactDirectory.js';
import { canUpdateEnquiryStatus, isEnquiryStatus, InvalidEnquiryStatusError } from './enquiryStatus.js';
import { sameEnquiryReplay, EnquiryRetryConflict } from './enquiryDeliveryPolicy.js';
import { isStaffRole, resolveAuthoritativeRole, type AuthenticatedPrincipal } from './roles.js';
import { createAuthSessionLookup } from './authSessionRepository.js';
import {
  BoundedKeyedSingleflightCache,
  BoundedSingleflightCache,
  classifySqlBucket,
  EgressTelemetryCollector,
  estimateRowsWireBytes,
  type EgressTelemetrySnapshot,
} from './egressCacheAndTelemetry.js';
import { recordTraffic, trafficReport } from './traffic.js';
import dns from 'dns';
import { Pool } from 'pg';
import {
  createPostgresShortsPublicHost,
  resolveDefaultShortsCursorKey,
  type ShortsPublicHost,
} from './tlcShortsPublicHost.mjs';
import {
  AccountStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  DeveloperProfile,
  DirectoryProject,
  EnquiryStatus,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  VerificationStatus,
} from '../src/types/tlc.js';
import { ServerRuntimeConfig } from './config.js';
import type {
  ClosedInventoryRecord,
  DuplicateLogRecord,
  IncompleteInventoryRecord,
} from './masterSheet.js';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes that do not support setDefaultResultOrder
}

export interface UserProfileRecord {
  userId: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  status: AccountStatus;
  company?: string;
  reraNumber?: string;
}

export interface AuditLogEntry {
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}

export const REQUIRED_TLC_TABLES = {
  authAndGovernance: ['tlc_user_profiles', 'tlc_audit_logs'],
  propertyManagement: ['tlc_properties', 'tlc_projects', 'tlc_central_media', 'tlc_enquiries'],
  reverificationInventory: ['tlc_reverification_requests', 'tlc_properties'],
  tlcConnect: ['tlc_broker_profiles', 'tlc_broker_requirements'],
} as const;

export const ALL_REQUIRED_TLC_TABLES = Array.from(
  new Set<string>([
    ...REQUIRED_TLC_TABLES.authAndGovernance,
    ...REQUIRED_TLC_TABLES.propertyManagement,
    ...REQUIRED_TLC_TABLES.reverificationInventory,
    ...REQUIRED_TLC_TABLES.tlcConnect,
  ])
);

export interface AdditiveMigrationEntry {
  order: number;
  file: string;
  requiredTables: ReadonlyArray<{ schema: 'public' | 'tlc_metrics'; table: string }>;
  requiredColumns?: ReadonlyArray<{ table: string; column: string }>;
  rlsTables?: ReadonlyArray<{ schema: 'public' | 'tlc_metrics'; table: string }>;
}

export interface AdditiveMigrationStatus {
  order: number;
  file: string;
  applied: boolean;
  tablesPresent: string[];
  tablesMissing: string[];
  columnsMissing: string[];
  rlsMissing: string[];
}

export const ADDITIVE_MIGRATION_MANIFEST: readonly AdditiveMigrationEntry[] = [
  {
    order: 1,
    file: '20261218060000_private_project_contacts.sql',
    requiredTables: [{ schema: 'tlc_metrics', table: 'project_contacts' }],
    rlsTables: [{ schema: 'tlc_metrics', table: 'project_contacts' }],
  },
  {
    order: 2,
    file: '20261218063500_sourcing_requests.sql',
    requiredTables: [{ schema: 'tlc_metrics', table: 'sourcing_requests' }],
    rlsTables: [{ schema: 'tlc_metrics', table: 'sourcing_requests' }],
  },
  {
    order: 3,
    file: '20261218220500_project_governance_audit.sql',
    requiredTables: [{ schema: 'public', table: 'project_governance_audit' }],
    requiredColumns: [
      { table: 'tlc_projects', column: 'publication_state' },
      { table: 'tlc_projects', column: 'archive_reason' },
      { table: 'tlc_projects', column: 'provenance' },
    ],
    rlsTables: [{ schema: 'public', table: 'project_governance_audit' }],
  },
  {
    order: 4,
    file: '20261219090000_crm_site_visits.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_crm_site_visits' }],
    rlsTables: [{ schema: 'public', table: 'tlc_crm_site_visits' }],
  },
  {
    order: 5,
    file: '20261219093000_crm_brokerage_ledger.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_crm_deals' },
      { schema: 'public', table: 'tlc_crm_deal_receipts' },
      { schema: 'public', table: 'tlc_crm_deal_audit' },
    ],
    rlsTables: [
      { schema: 'public', table: 'tlc_crm_deals' },
      { schema: 'public', table: 'tlc_crm_deal_receipts' },
      { schema: 'public', table: 'tlc_crm_deal_audit' },
    ],
  },
  {
    order: 6,
    file: '20261219100000_tlc_shorts_persistence.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_shorts_p1_video' },
      { schema: 'public', table: 'tlc_shorts_p1_evidence' },
      { schema: 'public', table: 'tlc_shorts_p1_audit' },
      { schema: 'public', table: 'tlc_shorts_p3_visit' },
      { schema: 'public', table: 'tlc_shorts_p3_visit_audit' },
      { schema: 'public', table: 'tlc_shorts_p5_library' },
    ],
    rlsTables: [
      { schema: 'public', table: 'tlc_shorts_p1_video' },
      { schema: 'public', table: 'tlc_shorts_p1_evidence' },
      { schema: 'public', table: 'tlc_shorts_p1_audit' },
      { schema: 'public', table: 'tlc_shorts_p3_visit' },
      { schema: 'public', table: 'tlc_shorts_p3_visit_audit' },
      { schema: 'public', table: 'tlc_shorts_p5_library' },
    ],
  },
  {
    order: 7,
    file: '20261219120000_beta_broker_intake_and_feedback.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_beta_feedback' },
      { schema: 'public', table: 'tlc_intake_invitations' },
      { schema: 'public', table: 'tlc_sourcing_intake_submissions' },
    ],
  },
  {
    order: 8,
    file: '20261219120500_developer_portal_and_visit_version.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_developer_project_contacts' },
      { schema: 'public', table: 'tlc_developer_project_claims' },
    ],
  },
  {
    order: 9,
    file: '20261219121000_crm_whatsapp_communications.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_crm_communications' }],
  },
  {
    order: 10,
    file: '20261220122200_beta_private_tables_rls.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_beta_feedback' },
      { schema: 'public', table: 'tlc_intake_invitations' },
      { schema: 'public', table: 'tlc_sourcing_intake_submissions' },
      { schema: 'public', table: 'tlc_developer_project_contacts' },
      { schema: 'public', table: 'tlc_developer_project_claims' },
      { schema: 'public', table: 'tlc_crm_communications' },
    ],
    rlsTables: [
      { schema: 'public', table: 'tlc_beta_feedback' },
      { schema: 'public', table: 'tlc_intake_invitations' },
      { schema: 'public', table: 'tlc_sourcing_intake_submissions' },
      { schema: 'public', table: 'tlc_developer_project_contacts' },
      { schema: 'public', table: 'tlc_developer_project_claims' },
      { schema: 'public', table: 'tlc_crm_communications' },
    ],
  },
  {
    order: 11,
    file: '20261221094500_project_directory_v1_foundation.sql',
    requiredTables: [
      { schema: 'public', table: 'project_field_audit' },
      { schema: 'public', table: 'project_merge_preparations' },
    ],
    requiredColumns: [
      { table: 'tlc_projects', column: 'canonical_slug' },
      { table: 'tlc_projects', column: 'merged_into_project_id' },
    ],
    rlsTables: [
      { schema: 'public', table: 'project_field_audit' },
      { schema: 'public', table: 'project_merge_preparations' },
    ],
  },
  {
    order: 12,
    file: '20261221113000_project_directory_v2_management.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_projects' }],
    requiredColumns: [
      { table: 'tlc_projects', column: 'data_quality_flagged' },
      { table: 'tlc_projects', column: 'data_quality_issue_type' },
    ],
  },
  {
    order: 13,
    file: '20261221140000_project_directory_v3_developers_and_recovery.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_developers' }],
    requiredColumns: [
      { table: 'tlc_projects', column: 'overview_description' },
      { table: 'tlc_projects', column: 'maharera_applicable' },
    ],
    rlsTables: [{ schema: 'public', table: 'tlc_developers' }],
  },
  {
    order: 14,
    file: '20261223150000_broker_collaboration_and_disputes.sql',
    requiredTables: [
      { schema: 'public', table: 'broker_collaborations' },
      { schema: 'public', table: 'referral_disputes' },
    ],
    rlsTables: [
      { schema: 'public', table: 'broker_collaborations' },
      { schema: 'public', table: 'referral_disputes' },
    ],
  },
  {
    order: 15,
    file: '20261223201000_residential_exchange_aggregates.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_residential_exchange_aggregates' }],
    rlsTables: [{ schema: 'public', table: 'tlc_residential_exchange_aggregates' }],
  },
  {
    order: 16,
    file: '20261224010000_developer_partner_hub.sql',
    requiredTables: [
      { schema: 'public', table: 'tlc_developer_reconfirmations' },
      { schema: 'public', table: 'tlc_developer_cp_offers' },
      { schema: 'public', table: 'tlc_developer_cp_empanelments' },
      { schema: 'public', table: 'tlc_developer_registration_terms' },
    ],
    rlsTables: [
      { schema: 'public', table: 'tlc_developer_reconfirmations' },
      { schema: 'public', table: 'tlc_developer_cp_offers' },
      { schema: 'public', table: 'tlc_developer_cp_empanelments' },
      { schema: 'public', table: 'tlc_developer_registration_terms' },
    ],
  },
  {
    order: 17,
    file: '20261224130000_project_claim_requests_workflow.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_developer_project_claims' }],
    requiredColumns: [
      { table: 'tlc_developer_project_claims', column: 'developer_name' },
      { table: 'tlc_developer_project_claims', column: 'verification_documents' },
      { table: 'tlc_developer_project_claims', column: 'admin_note' },
      { table: 'tlc_developer_project_claims', column: 'audit_history' },
    ],
    rlsTables: [{ schema: 'public', table: 'tlc_developer_project_claims' }],
  },
  {
    order: 18,
    file: '20261226120000_whatsapp_intake_queue.sql',
    requiredTables: [{ schema: 'public', table: 'whatsapp_intake_queue' }],
    rlsTables: [{ schema: 'public', table: 'whatsapp_intake_queue' }],
  },
  {
    order: 19,
    file: '20261228130000_whatsapp_intake_sessions.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_whatsapp_intake_sessions' }],
    rlsTables: [{ schema: 'public', table: 'tlc_whatsapp_intake_sessions' }],
  },
  {
    order: 20,
    file: '20261228140000_pune_news_articles.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_news_articles' }],
    rlsTables: [{ schema: 'public', table: 'tlc_news_articles' }],
  },
  {
    order: 21,
    file: '20261228153000_project_unit_master.sql',
    requiredTables: [{ schema: 'public', table: 'tlc_project_unit_master' }],
    rlsTables: [{ schema: 'public', table: 'tlc_project_unit_master' }],
  },
  {
    order: 22,
    file: '20261229140000_client_shortlists.sql',
    requiredTables: [{ schema: 'public', table: 'client_shortlists' }],
    rlsTables: [{ schema: 'public', table: 'client_shortlists' }],
  },
  {
    order: 23,
    file: '20261229150000_commercial_requirements.sql',
    requiredTables: [
      { schema: 'public', table: 'commercial_requirements' },
      { schema: 'public', table: 'requirement_pitches' },
    ],
    rlsTables: [
      { schema: 'public', table: 'commercial_requirements' },
      { schema: 'public', table: 'requirement_pitches' },
    ],
  },
];

export function evaluateAdditiveMigrationAudit(
  existingQualifiedTables: ReadonlySet<string>,
  tableColumns: Record<string, Array<{ column: string; type: string }>>,
  rlsQualifiedTables?: ReadonlySet<string>
): {
  totalMigrations: number;
  appliedCount: number;
  pendingCount: number;
  migrations: AdditiveMigrationStatus[];
} {
  const colsByTable = new Map<string, Set<string>>();
  for (const [tbl, cols] of Object.entries(tableColumns)) {
    colsByTable.set(
      tbl,
      new Set(cols.map((c) => c.column))
    );
  }
  const migrations: AdditiveMigrationStatus[] = ADDITIVE_MIGRATION_MANIFEST.map((entry) => {
    const tablesPresent: string[] = [];
    const tablesMissing: string[] = [];
    for (const req of entry.requiredTables) {
      const qual = `${req.schema}.${req.table}`;
      if (existingQualifiedTables.has(qual)) tablesPresent.push(qual);
      else tablesMissing.push(qual);
    }
    const columnsMissing: string[] = [];
    for (const col of entry.requiredColumns ?? []) {
      const set = colsByTable.get(col.table);
      if (!set || !set.has(col.column)) {
        columnsMissing.push(`${col.table}.${col.column}`);
      }
    }
    const rlsMissing: string[] = [];
    if (rlsQualifiedTables) {
      for (const rls of entry.rlsTables ?? []) {
        const qual = `${rls.schema}.${rls.table}`;
        if (!rlsQualifiedTables.has(qual)) {
          rlsMissing.push(qual);
        }
      }
    }
    const applied = tablesMissing.length === 0 && columnsMissing.length === 0 && rlsMissing.length === 0;
    return {
      order: entry.order,
      file: entry.file,
      applied,
      tablesPresent,
      tablesMissing,
      columnsMissing,
      rlsMissing,
    };
  });
  const appliedCount = migrations.filter((m) => m.applied).length;
  return {
    totalMigrations: migrations.length,
    appliedCount,
    pendingCount: migrations.length - appliedCount,
    migrations,
  };
}

export interface SchemaInspectionResult {
  select1Ok: boolean;
  latencyMs?: number;
  issue?: 'NOT_CONFIGURED' | 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
  pgCode?: string;
  error?: string;
  existingPublicTables: string[];
  tableColumns: Record<string, Array<{ column: string; type: string }>>;
  missingRequiredTables: string[];
  missingByFeature: {
    authAndGovernance: string[];
    propertyManagement: string[];
    reverificationInventory: string[];
    tlcConnect: string[];
  };
  superAdminProfileStatus?: {
    found: boolean;
    role: string | null;
    status: string | null;
  };
  migrationAudit?: {
    totalMigrations: number;
    appliedCount: number;
    pendingCount: number;
    migrations: AdditiveMigrationStatus[];
    rlsChecked: boolean;
  };
}

export interface TlcDataRepository {
  /** Trusted, explicitly enabled approved-video repository; never accepts a browser-supplied adapter. */
  publicShorts?: ShortsPublicHost | null;
  recordTraffic(values:(string|number)[]):Promise<void>;
  trafficReport(days:number):Promise<unknown>;
  isConfigured(): boolean;
  getRawPool?(): Pool | null;
  ping(): Promise<{
    ok: boolean;
    latencyMs?: number;
    issue?: 'NOT_CONFIGURED' | 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
    pgCode?: string;
    error?: string;
  }>;
  inspectSchemaReadOnly(): Promise<SchemaInspectionResult>;
  getUserProfile(userId: string, email: string): Promise<UserProfileRecord | null>;
  isAuthSessionLive(sessionId: string, userId: string): Promise<boolean>;
  getUserProfileById(userId: string): Promise<UserProfileRecord | null>;
  listUserProfiles(): Promise<UserProfileRecord[]>;
  updateUserProfileAccess(
    userId: string,
    patch: { role?: string; status?: AccountStatus }
  ): Promise<UserProfileRecord | null>;
  upsertUserProfile(profile: UserProfileRecord): Promise<UserProfileRecord | null>;
  completeUserOnboarding?(profile: UserProfileRecord): Promise<UserProfileRecord | null>;
  listProperties(): Promise<PropertyItem[]>;
  listDatabasePublicationRows?(): Promise<RecoveryPublicationRow[]>;
  findPublicPropertyCandidates?(key: string): Promise<PropertyItem[]>;
  searchPrivatePropertyIds(query: string): Promise<string[]>;
  getPropertyByIdOrCode(idOrCode: string): Promise<PropertyItem | null>;
  upsertProperty(item: PropertyItem): Promise<PropertyItem>;
  compareAndSetProperty(expected: PropertyItem, item: PropertyItem): Promise<PropertyItem | null>;
  commitPropertyChange(expected: PropertyItem, item: PropertyItem, audit: AuditLogEntry, resolvedBy?: string): Promise<PropertyItem | null>;
  createPropertyWithAudit(item: PropertyItem, audit: AuditLogEntry, companion?: PropertyItem): Promise<PropertyItem | null>;
  bulkUpsertProperties(
    items: PropertyItem[],
    options?: { masterSheetWins?: boolean }
  ): Promise<number>;
  reconcileMasterSheetProperties(
    syncedItems: PropertyItem[],
    closedRecords: ClosedInventoryRecord[]
  ): Promise<{
    closedUpdatedCount: number;
    sourceMissingMovedCount: number;
    reconfirmedCount: number;
    movedItems: Array<{
      id: string;
      propertyCode: string;
      projectName: string;
      previousStatus: string;
      sourceRef?: string;
    }>;
  }>;
  updatePropertyVerification(
    id: string,
    patch: {
      verificationStatus: VerificationStatus;
      availabilityStatus: AvailabilityStatus;
      verifiedBy: string;
      lastVerifiedDate: string;
      priceOrRent?: number;
      remarks?: string;
    }
  ): Promise<PropertyItem | null>;
  listProjects(): Promise<DirectoryProject[]>;
  sourcing?(project:DirectoryProject,actor:string,email:string,target:string|null,action:string,revision:number,note:string):Promise<{account_id:string;state:string}[]>;
  listAllSourcingRequests?(): Promise<
    Array<{
      projectId: string;
      projectName: string;
      locality: string;
      accountId: string;
      accountEmail: string;
      affiliation: string;
      state: 'Pending' | 'Approved' | 'Declined' | 'Revoked';
      proposal: string;
      revision: number;
      updatedAt: string;
      lastActor: string;
    }>
  >;
  listApprovalReviewNotes?(): Promise<
    Array<{
      resourceType: string;
      resourceId: string;
      action: string;
      actorId: string;
      actorEmail: string;
      note: string;
      createdAt: string;
    }>
  >;
  listPrivateProjectContactRows?(projectIds:readonly string[]):Promise<ProjectContactRow[]>;
  privateContacts?(project: DirectoryProject, change?: {revision:number;contacts:unknown[];actor:string}): Promise<{revision:number;contacts:unknown[]}|null>;
  createProjectDraft(project: DirectoryProject): Promise<boolean>;
  transitionProjectDraft?(id: string, expected: string, event: import('./projectPublication.js').PublicationEvent): Promise<boolean>;
  transitionProjectPublicationState?(id: string, expected: string, event: import('./projectPublication.js').PublicationEvent): Promise<boolean>;
  recordProjectFieldAudit?(entry: import('./projectDirectoryV1.js').ProjectFieldAuditEntry): Promise<import('./projectDirectoryV1.js').ProjectFieldAuditEntry | null>;
  listProjectFieldAudit?(projectId?: string, limit?: number): Promise<import('./projectDirectoryV1.js').ProjectFieldAuditEntry[]>;
  saveProjectMergePreparation?(plan: import('./projectDirectoryV1.js').ProjectMergePreparationPlan): Promise<import('./projectDirectoryV1.js').ProjectMergePreparationPlan>;
  listProjectMergePreparations?(limit?: number): Promise<import('./projectDirectoryV1.js').ProjectMergePreparationPlan[]>;
  applyProjectEdits(projects: DirectoryProject[]): Promise<DirectoryProject[]>;
  saveProjectEdit(project: DirectoryProject, changes: Partial<DirectoryProject>): Promise<Partial<DirectoryProject>>;
  saveProjectGovernanceFields?(project: DirectoryProject, patch: Record<string, unknown>): Promise<Partial<DirectoryProject>>;
  deleteEmptyProjectDraft?(id: string): Promise<boolean>;

  bulkUpsertProjects(projects: DirectoryProject[]): Promise<number>;
  reconcileMasterSheetProjects(projects: DirectoryProject[]): Promise<number>;
  listDevelopers?(): Promise<DeveloperProfile[]>;
  upsertDeveloper?(developer: DeveloperProfile): Promise<DeveloperProfile>;
  setDeveloperArchiveStatus?(
    id: string,
    archiveStatus: 'Active' | 'Archived',
    mergedIntoDeveloperId?: string
  ): Promise<DeveloperProfile | null>;
  listCentralMedia(): Promise<PropertyMediaItem[]>;
  listApprovedCentralMedia?(): Promise<PropertyMediaItem[]>;
  getCentralMediaById?(id: string): Promise<PropertyMediaItem | null>;
  queryCentralMediaPage?(options: CentralMediaQueryOptions): Promise<CentralMediaPageResult>;
  upsertCentralMedia(media: PropertyMediaItem): Promise<PropertyMediaItem>;
  deleteCentralMedia(id: string): Promise<boolean>;
  reorderCentralMedia(orderedIds: string[]): Promise<number>;
  setProjectCoverMedia(
    mediaId: string,
    projectId: string,
    projectName: string
  ): Promise<PropertyMediaItem | null>;
  listBrokerProfiles(): Promise<BrokerProfile[]>;
  getBrokerProfilesForAccount?(
    accountId: string,
    phoneDigits?: string
  ): Promise<AccountBrokerLookupResult>;
  queryBrokerProfiles?(options: BrokerDirectoryQueryOptions): Promise<{
    items: BrokerProfile[];
    total: number;
  }>;
  getBrokerProfile(id: string): Promise<BrokerProfile | null>;
  upsertBrokerProfile(profile: BrokerProfile): Promise<BrokerProfile>;
  bulkUpsertBrokerProfiles(profiles: BrokerProfile[]): Promise<number>;
  reconcileMasterSheetBrokers(profiles: BrokerProfile[]): Promise<number>;
  deleteBrokerProfile(id: string): Promise<boolean>;
  listPropertiesBySubmitter?(submitterId: string): Promise<PropertyItem[]>;
  getEgressTelemetry?(): EgressTelemetrySnapshot;
  getEgressTelemetryCollector?(): EgressTelemetryCollector;
  resetEgressTelemetry?(): void;
  invalidateEgressCache?(
    scope?: 'all' | 'projects' | 'properties' | 'central_media' | 'brokers' | 'user_profiles'
  ): void;
  getEgressCacheEpoch?(scope: 'projects' | 'properties' | 'central_media' | 'brokers'): number;
  listBrokerRequirements(): Promise<BrokerRequirement[]>;
  upsertBrokerRequirement(req: BrokerRequirement): Promise<BrokerRequirement>;
  listReverificationRequests(): Promise<ReverificationRequest[]>;
  createReverificationRequest(req: ReverificationRequest): Promise<ReverificationRequest>;
  resolveReverificationRequestsForProperty(propertyId: string, resolvedBy: string): Promise<void>;
  listEnquiries(): Promise<PropertyEnquiry[]>;
  getEnquiryById(id: string): Promise<PropertyEnquiry | null>;
  createEnquiry(enquiry: PropertyEnquiry): Promise<PropertyEnquiry>;
  enquiryFollowUps?(id: string, actor: AuthenticatedPrincipal, input?: FollowUpInput): Promise<FollowUp[] | null>;
  updateEnquiryStatus(id: string, status: EnquiryStatus, actor: AuthenticatedPrincipal): Promise<PropertyEnquiry | null>;
  getIncompleteInventoryState(): Promise<{
    syncedAt: string | null;
    incompleteRecords: IncompleteInventoryRecord[];
    duplicateRecords: DuplicateLogRecord[];
    resolvedCount: number;
  }>;
  getLatestMasterSheetSync(): Promise<{
    lastSyncAt: string | null;
    lastSyncStatus: string;
    lastSyncActor: string | null;
    lastSyncSummary: Record<string, unknown> | null;
    lastDryRunAt: string | null;
    lastDryRunSummary: Record<string, unknown> | null;
  }>;
  getAdminDashboardStats(): Promise<{
    propertiesTotal: number;
    propertiesPublished: number;
    propertiesVerifiedUnpublished: number;
    propertiesConfirmedAvailable: number;
    propertiesReverification: number;
    propertiesSourceMissing: number;
    propertiesClosedOrArchived: number;
    incompleteInventoryCount: number;
    projectsTotal: number;
    projectsCommercial: number;
    projectsResidential: number;
    brokersDirectoryTotal: number;
    registeredBrokersCount: number;
    registeredOwnersCount: number;
    registeredClientsCount: number;
    accountsTotal: number;
    accountsActive: number;
    accountsPendingApproval: number;
    accountsSuspended: number;
    enquiriesTotal: number;
    enquiriesOpen: number;
    reverificationRequestsOpen: number;
  }>;
  recordAuditLog(entry: AuditLogEntry): Promise<void>;
  close(): Promise<void>;
}

export interface CentralMediaQueryOptions {
  projectId?: string;
  scope?: string;
  approvalStatus?: string;
  approvedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface CentralMediaPageResult {
  items: PropertyMediaItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface AccountBrokerLookupResult {
  claimed: BrokerProfile | null;
  pendingClaim: BrokerProfile | null;
  phoneMatch: BrokerProfile | null;
}

export interface BrokerDirectoryQueryOptions {
  accountIdForNonAdmin?: string;
  q?: string;
  segment?: string;
  tier?: string;
  verificationStatus?: string;
  limit?: number;
  offset?: number;
}

export interface PostgresRepositoryOptions {
  poolOverride?: Pool | null;
  projectCacheTtlMs?: number;
  inventoryCacheTtlMs?: number;
  mediaCacheTtlMs?: number;
  brokerCacheTtlMs?: number;
  userProfileCacheTtlMs?: number;
  onUserProfileMutated?: (userId: string, email?: string) => void;
}

export class DatabaseUnavailableError extends Error {
  public readonly statusCode = 503;
  public readonly code: string;

  constructor(message: string, code = 'DATABASE_NOT_CONFIGURED') {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.code = code;
  }
}

/**
 * Strip sslmode query parameter from connectionString so node-postgres uses our explicit
 * TLS configuration ({ rejectUnauthorized: false }) cleanly for Supabase Pooler endpoints.
 */
function sanitizePgConnectionString(rawUrl: string): string {
  return rawUrl
    .replace(/([?&])(sslmode|channel_binding)=[^&]*&?/gi, '$1')
    .replace(/[?&]$/, '');
}

/**
 * Parameterized PostgreSQL repository connected to the Neon / Supabase Postgres database (TLC_DATABASE_POOLER_URL / TLC_DATABASE_URL).
 * Never executes destructive DDL automatically; expects the documented schema migrations.
 */
export function createPostgresRepository(
  config: ServerRuntimeConfig,
  options: PostgresRepositoryOptions = {}
): TlcDataRepository {
  const pool: Pool | null =
    options.poolOverride !== undefined
      ? options.poolOverride
      : config.databaseUrl
        ? new Pool({
            connectionString: sanitizePgConnectionString(config.databaseUrl),
            ssl:
              config.databaseUrl.includes('localhost') || config.databaseUrl.includes('127.0.0.1')
                ? false
                : { rejectUnauthorized: false },
            max: config.isVercel ? 5 : 10,
            idleTimeoutMillis: config.isVercel ? 15_000 : 30_000,
            connectionTimeoutMillis: 10_000,
            keepAlive: true,
            allowExitOnIdle: config.isVercel,
          })
        : null;

  if (pool && options.poolOverride === undefined) {
    pool.on('error', (err) => {
      console.error('[TLC DB Pool] Unexpected idle client error:', err.message);
    });
  }

  const telemetry = new EgressTelemetryCollector();
  const projectTtlMs =
    options.projectCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_PROJECT_CACHE_TTL_MS ?? 300_000) || 300_000);
  const inventoryTtlMs =
    options.inventoryCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_INVENTORY_CACHE_TTL_MS ?? 180_000) || 180_000);
  const mediaTtlMs =
    options.mediaCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_MEDIA_CACHE_TTL_MS ?? 300_000) || 300_000);
  const brokerTtlMs =
    options.brokerCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_BROKER_CACHE_TTL_MS ?? 300_000) || 300_000);
  const userProfileTtlMs =
    options.userProfileCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_USER_PROFILE_CACHE_TTL_MS ?? 20_000) || 20_000);

  const projectsCache = new BoundedSingleflightCache<DirectoryProject[]>({
    ttlMs: projectTtlMs,
    maxTtlMs: 600_000,
    bucket: 'projects',
    telemetry,
  });
  const projectEditsCache = new BoundedSingleflightCache<
    Array<{
      project_id: string;
      source_name: string;
      source_locality: string;
      changes: Partial<DirectoryProject>;
    }>
  >({
    ttlMs: projectTtlMs,
    maxTtlMs: 600_000,
    bucket: 'project_edits',
    telemetry,
  });
  const developersCache = new BoundedSingleflightCache<DeveloperProfile[]>({
    ttlMs: projectTtlMs,
    maxTtlMs: 600_000,
    bucket: 'projects',
    telemetry,
  });
  const propertiesCache = new BoundedSingleflightCache<PropertyItem[]>({
    ttlMs: inventoryTtlMs,
    maxTtlMs: 600_000,
    bucket: 'properties',
    telemetry,
  });
  const publicPublicationRowsCache = new BoundedSingleflightCache<RecoveryPublicationRow[]>({
    ttlMs: inventoryTtlMs,
    maxTtlMs: 600_000,
    bucket: 'properties_public',
    telemetry,
  });
  const centralMediaCache = new BoundedSingleflightCache<PropertyMediaItem[]>({
    ttlMs: mediaTtlMs,
    maxTtlMs: 600_000,
    bucket: 'central_media',
    telemetry,
  });
  const approvedCentralMediaCache = new BoundedSingleflightCache<PropertyMediaItem[]>({
    ttlMs: mediaTtlMs,
    maxTtlMs: 600_000,
    bucket: 'central_media',
    telemetry,
  });
  const brokersCache = new BoundedSingleflightCache<BrokerProfile[]>({
    ttlMs: brokerTtlMs,
    maxTtlMs: 600_000,
    bucket: 'brokers',
    telemetry,
  });
  const adminStatsCache = new BoundedSingleflightCache<Awaited<ReturnType<TlcDataRepository['getAdminDashboardStats']>>>({
    ttlMs: 30_000,
    maxTtlMs: 60_000,
    bucket: 'other',
    telemetry,
  });
  const userProfilesCache = new BoundedKeyedSingleflightCache<UserProfileRecord | null>({
    ttlMs: userProfileTtlMs,
    maxEntries: 1_000,
    bucket: 'user_profiles',
    telemetry,
  });

  function invalidateProjectCaches(): void {
    projectsCache.invalidate();
    projectEditsCache.invalidate();
    developersCache.invalidate();
    adminStatsCache.invalidate();
  }

  function invalidatePropertyCaches(): void {
    propertiesCache.invalidate();
    publicPublicationRowsCache.invalidate();
    adminStatsCache.invalidate();
  }

  function invalidateMediaCaches(): void {
    centralMediaCache.invalidate();
    approvedCentralMediaCache.invalidate();
  }

  function invalidateBrokerCaches(): void {
    brokersCache.invalidate();
    adminStatsCache.invalidate();
  }

  function invalidateUserProfileEntry(userId: string, email?: string): void {
    if (userId) {
      userProfilesCache.invalidateByTag(`uid:${userId}`);
    }
    if (email && email.trim()) {
      userProfilesCache.invalidateByTag(`email:${email.trim().toLowerCase()}`);
    }
    adminStatsCache.invalidate();
    options.onUserProfileMutated?.(userId, email);
  }

  function requirePool(): Pool {
    if (!pool) {
      throw new DatabaseUnavailableError(
        'Supabase PostgreSQL connection (TLC_DATABASE_POOLER_URL / TLC_DATABASE_URL) is not configured on the server.',
        'DATABASE_NOT_CONFIGURED'
      );
    }
    return pool;
  }

  function classifyPgError(err: unknown): {
    issue: 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
    pgCode?: string;
    message: string;
  } {
    const pgErr = err as { code?: string; message?: string };
    const msg = String(pgErr?.message || '');
    const pgCode = typeof pgErr?.code === 'string' ? pgErr.code : undefined;
    if (
      pgCode === '28P01' ||
      pgCode === 'XX000' ||
      /password authentication failed|tenant or user not found|SASL/i.test(msg)
    ) {
      return {
        issue: 'AUTH_FAILED',
        pgCode: pgCode ?? '28P01',
        message: /tenant or user not found/i.test(msg)
          ? 'Supabase Pooler rejected the tenant/user format (ensure username is postgres.cphnghmxnylcmpusmnvl and region matches the project).'
          : 'Supabase PostgreSQL authentication failed (28P01). Verify the database password in TLC_DATABASE_POOLER_URL and ensure special characters in the password are URL-encoded.',
      };
    }
    if (pgCode === 'ECONNREFUSED' || pgCode === 'ENETUNREACH' || pgCode === 'EHOSTUNREACH') {
      return {
        issue: 'IPV6_UNREACHABLE',
        pgCode,
        message:
          'Supabase PostgreSQL host refused or could not accept the connection (verify TLC_DATABASE_URL uses the IPv4 Session/Transaction Pooler host and port).',
      };
    }
    return {
      issue: 'CONNECTION_ERROR',
      pgCode,
      message: 'Supabase PostgreSQL connection error.',
    };
  }

  async function safeQuery<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    const p = requirePool();
    const bucket = classifySqlBucket(sql);
    try {
      const res = await p.query<T>(sql, params);
      telemetry.recordDbQuery(bucket, res.rows.length, estimateRowsWireBytes(res.rows));
      return res.rows;
    } catch (err) {
      telemetry.recordDbError(bucket);
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '42P01') {
        throw new DatabaseUnavailableError(
          'Required TLC Supabase table has not been provisioned yet. Apply /docs/SUPABASE_SCHEMA_REFERENCE.sql after approval.',
          'SCHEMA_NOT_INITIALIZED'
        );
      }
      const errMsg = String(pgErr.message || '');
      if (
        pgErr.code === 'ECONNREFUSED' ||
        pgErr.code === 'ENETUNREACH' ||
        pgErr.code === 'EHOSTUNREACH' ||
        pgErr.code === 'ETIMEDOUT' ||
        pgErr.code === 'ENOTFOUND' ||
        pgErr.code === '28P01' ||
        pgErr.code === 'XX000' ||
        /password authentication failed|tenant or user not found|circuit breaker|SASL|connection terminated due to connection timeout|timeout exceeded when trying to connect/i.test(errMsg)
      ) {
        const classified = classifyPgError(err);
        throw new DatabaseUnavailableError(classified.message, classified.issue);
      }
      throw err;
    }
  }

  return {
    publicShorts: createPostgresShortsPublicHost(
      pool,
      Boolean(pool) && process.env.TLC_SHORTS_ENABLE_PUBLIC_READ !== 'false',
      resolveDefaultShortsCursorKey(process.env)
    ),
    getEgressTelemetry() {
      return telemetry.snapshot();
    },
    getEgressTelemetryCollector() {
      return telemetry;
    },
    resetEgressTelemetry() {
      telemetry.reset();
    },
    invalidateEgressCache(scope = 'all') {
      if (scope === 'all' || scope === 'projects') invalidateProjectCaches();
      if (scope === 'all' || scope === 'properties') invalidatePropertyCaches();
      if (scope === 'all' || scope === 'central_media') invalidateMediaCaches();
      if (scope === 'all' || scope === 'brokers') invalidateBrokerCaches();
      if (scope === 'all' || scope === 'user_profiles') {
        userProfilesCache.clearAll();
        adminStatsCache.invalidate();
      }
    },
    getEgressCacheEpoch(scope) {
      if (scope === 'projects') {
        return projectsCache.getEpoch() + projectEditsCache.getEpoch() + developersCache.getEpoch();
      }
      if (scope === 'properties') {
        return propertiesCache.getEpoch() + publicPublicationRowsCache.getEpoch();
      }
      if (scope === 'brokers') {
        return brokersCache.getEpoch();
      }
      return centralMediaCache.getEpoch() + approvedCentralMediaCache.getEpoch();
    },
    recordTraffic: values => recordTraffic(requirePool(),values),
    trafficReport: days => trafficReport(requirePool(),days),
    isConfigured() {
      return Boolean(pool);
    },
    getRawPool() {
      return pool;
    },

    async ping() {
      if (!pool) {
        return {
          ok: false,
          issue: 'NOT_CONFIGURED' as const,
          error: 'TLC_DATABASE_URL is not configured.',
        };
      }
      const started = Date.now();
      try {
        const res = await pool.query<{ ok: number }>('SELECT 1 AS ok');
        return {
          ok: res.rows[0]?.ok === 1,
          latencyMs: Date.now() - started,
        };
      } catch (err) {
        const classified = classifyPgError(err);
        return {
          ok: false,
          latencyMs: Date.now() - started,
          issue: classified.issue,
          pgCode: classified.pgCode,
          error: classified.message,
        };
      }
    },

    async inspectSchemaReadOnly(): Promise<SchemaInspectionResult> {
      const emptyMissing = {
        authAndGovernance: [...REQUIRED_TLC_TABLES.authAndGovernance],
        propertyManagement: [...REQUIRED_TLC_TABLES.propertyManagement],
        reverificationInventory: [...REQUIRED_TLC_TABLES.reverificationInventory],
        tlcConnect: [...REQUIRED_TLC_TABLES.tlcConnect],
      };
      if (!pool) {
        return {
          select1Ok: false,
          issue: 'NOT_CONFIGURED',
          error: 'TLC_DATABASE_URL is not configured.',
          existingPublicTables: [],
          tableColumns: {},
          missingRequiredTables: [...ALL_REQUIRED_TLC_TABLES],
          missingByFeature: emptyMissing,
        };
      }
      const started = Date.now();
      try {
        const pingRes = await pool.query<{ ok: number }>('SELECT 1 AS ok');
        const select1Ok = pingRes.rows[0]?.ok === 1;
        const latencyMs = Date.now() - started;

        const tablesRes = await pool.query<{ table_schema: string; table_name: string }>(
          `SELECT table_schema, table_name
           FROM information_schema.tables
           WHERE table_schema IN ('public', 'tlc_metrics') AND table_type = 'BASE TABLE'
           ORDER BY table_schema ASC, table_name ASC`
        );
        const existingPublicTables = tablesRes.rows
          .filter((r) => r.table_schema === 'public')
          .map((r) => r.table_name);
        const existingSet = new Set(existingPublicTables);
        const existingQualifiedSet = new Set(
          tablesRes.rows.map((r) => `${r.table_schema}.${r.table_name}`)
        );

        let rlsQualifiedSet: Set<string> | undefined;
        try {
          const rlsRes = await pool.query<{ schema_name: string; table_name: string }>(
            `SELECT n.nspname AS schema_name, c.relname AS table_name
             FROM pg_catalog.pg_class c
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname IN ('public', 'tlc_metrics')
               AND c.relkind IN ('r', 'p')
               AND c.relrowsecurity = true`
          );
          rlsQualifiedSet = new Set(
            rlsRes.rows.map((r) => `${r.schema_name}.${r.table_name}`)
          );
        } catch {
          rlsQualifiedSet = undefined;
        }

        const colsRes = await pool.query<{
          table_name: string;
          column_name: string;
          data_type: string;
        }>(
          `SELECT table_name, column_name, data_type
           FROM information_schema.columns
           WHERE table_schema = 'public'
           ORDER BY table_name ASC, ordinal_position ASC`
        );
        const tableColumns: Record<string, Array<{ column: string; type: string }>> = {};
        for (const row of colsRes.rows) {
          if (!tableColumns[row.table_name]) tableColumns[row.table_name] = [];
          tableColumns[row.table_name].push({ column: row.column_name, type: row.data_type });
        }

        let superAdminProfileStatus: {
          found: boolean;
          role: string | null;
          status: string | null;
        } = { found: false, role: null, status: null };

        if (existingSet.has('tlc_user_profiles')) {
          try {
            const adminRows = await pool.query<{ role: string; status: string }>(
              `SELECT role, status
               FROM tlc_user_profiles
               WHERE LOWER(email) = 'pawan@theleasingcompany.in'
               LIMIT 1`
            );
            if (adminRows.rows[0]) {
              superAdminProfileStatus = {
                found: true,
                role: adminRows.rows[0].role,
                status: adminRows.rows[0].status,
              };
            }
          } catch {
            // Non-blocking read-only check
          }
        }

        return {
          select1Ok,
          latencyMs,
          existingPublicTables,
          tableColumns,
          missingRequiredTables: ALL_REQUIRED_TLC_TABLES.filter((t) => !existingSet.has(t)),
          missingByFeature: {
            authAndGovernance: REQUIRED_TLC_TABLES.authAndGovernance.filter((t) => !existingSet.has(t)),
            propertyManagement: REQUIRED_TLC_TABLES.propertyManagement.filter((t) => !existingSet.has(t)),
            reverificationInventory: REQUIRED_TLC_TABLES.reverificationInventory.filter(
              (t) => !existingSet.has(t)
            ),
            tlcConnect: REQUIRED_TLC_TABLES.tlcConnect.filter((t) => !existingSet.has(t)),
          },
          superAdminProfileStatus,
          migrationAudit: {
            ...evaluateAdditiveMigrationAudit(existingQualifiedSet, tableColumns, rlsQualifiedSet),
            rlsChecked: rlsQualifiedSet !== undefined,
          },
        };
      } catch (err) {
        const classified = classifyPgError(err);
        return {
          select1Ok: false,
          latencyMs: Date.now() - started,
          issue: classified.issue,
          pgCode: classified.pgCode,
          error: classified.message,
          existingPublicTables: [],
          tableColumns: {},
          missingRequiredTables: [...ALL_REQUIRED_TLC_TABLES],
          missingByFeature: emptyMissing,
        };
      }
    },

    async isAuthSessionLive(sessionId: string, userId: string): Promise<boolean> {
      return createAuthSessionLookup((sql, params) => safeQuery<{live: boolean}>(sql, params))(sessionId, userId);
    },

    async getUserProfile(userId: string, email: string): Promise<UserProfileRecord | null> {
      // Fail closed on missing or broken DB connection so role lookup can never silently downgrade a user
      requirePool();
      const normEmail = (email || '').trim().toLowerCase();
      const key = `lookup:${userId}::${normEmail}`;
      return userProfilesCache.getOrLoad(key, async () => {
        const rows = await safeQuery<{
          user_id: string;
          email: string;
          name: string;
          phone: string;
          role: string;
          status: AccountStatus;
          company: string | null;
          rera_number: string | null;
        }>(
          `SELECT user_id, email, name, phone, role, status, company, rera_number
           FROM tlc_user_profiles
           WHERE user_id = $1 OR LOWER(email) = LOWER($2)
           LIMIT 1`,
          [userId, email]
        );
        const r = rows[0];
        if (!r) {
          return {
            value: null,
            tags: [`uid:${userId}`, ...(normEmail ? [`email:${normEmail}`] : [])],
          };
        }
        const record: UserProfileRecord = {
          userId: r.user_id,
          email: r.email,
          name: r.name,
          phone: r.phone || '',
          role: r.role,
          status: r.status,
          company: r.company ?? undefined,
          reraNumber: r.rera_number ?? undefined,
        };
        const rowEmail = (r.email || '').trim().toLowerCase();
        return {
          value: record,
          tags: Array.from(
            new Set([
              `uid:${userId}`,
              `uid:${r.user_id}`,
              ...(normEmail ? [`email:${normEmail}`] : []),
              ...(rowEmail ? [`email:${rowEmail}`] : []),
            ])
          ),
        };
      });
    },

    async getUserProfileById(userId: string): Promise<UserProfileRecord | null> {
      if (!pool) return null;
      try {
        return await userProfilesCache.getOrLoad(`byid:${userId}`, async () => {
          const rows = await safeQuery<{
            user_id: string;
            email: string;
            name: string;
            phone: string;
            role: string;
            status: AccountStatus;
            company: string | null;
            rera_number: string | null;
          }>(
            `SELECT user_id, email, name, phone, role, status, company, rera_number
             FROM tlc_user_profiles
             WHERE user_id = $1
             LIMIT 1`,
            [userId]
          );
          const r = rows[0];
          if (!r) return { value: null, tags: [`uid:${userId}`] };
          const record: UserProfileRecord = {
            userId: r.user_id,
            email: r.email,
            name: r.name,
            phone: r.phone || '',
            role: r.role,
            status: r.status,
            company: r.company ?? undefined,
            reraNumber: r.rera_number ?? undefined,
          };
          const rowEmail = (r.email || '').trim().toLowerCase();
          return {
            value: record,
            tags: [`uid:${userId}`, ...(rowEmail ? [`email:${rowEmail}`] : [])],
          };
        });
      } catch {
        return null;
      }
    },

    async listUserProfiles(): Promise<UserProfileRecord[]> {
      const rows = await safeQuery<{
        user_id: string;
        email: string;
        name: string;
        phone: string;
        role: string;
        status: AccountStatus;
        company: string | null;
        rera_number: string | null;
      }>(
        `SELECT user_id, email, name, phone, role, status, company, rera_number
         FROM tlc_user_profiles
         ORDER BY updated_at DESC, created_at DESC`
      );
      return rows.map((r) => ({
        userId: r.user_id,
        email: r.email,
        name: r.name,
        phone: r.phone || '',
        role: r.role,
        status: r.status,
        company: r.company ?? undefined,
        reraNumber: r.rera_number ?? undefined,
      }));
    },

    async updateUserProfileAccess(
      userId: string,
      patch: { role?: string; status?: AccountStatus }
    ): Promise<UserProfileRecord | null> {
      const rows = await safeQuery<{
        user_id: string;
        email: string;
        name: string;
        phone: string;
        role: string;
        status: AccountStatus;
        company: string | null;
        rera_number: string | null;
      }>(
        `UPDATE tlc_user_profiles
         SET
           role = COALESCE($2, role),
           status = COALESCE($3, status),
           updated_at = NOW()
         WHERE user_id = $1
         RETURNING user_id, email, name, phone, role, status, company, rera_number`,
        [userId, patch.role ?? null, patch.status ?? null]
      );
      const r = rows[0];
      invalidateUserProfileEntry(userId, r?.email);
      if (!r) return null;
      return {
        userId: r.user_id,
        email: r.email,
        name: r.name,
        phone: r.phone || '',
        role: r.role,
        status: r.status,
        company: r.company ?? undefined,
        reraNumber: r.rera_number ?? undefined,
      };
    },

    async upsertUserProfile(profile: UserProfileRecord): Promise<UserProfileRecord | null> {
      if (!pool) return null;
      try {
        await safeQuery(
          `INSERT INTO tlc_user_profiles (user_id, email, name, phone, role, status, company, rera_number, updated_at)
           VALUES ($1, LOWER($2), $3, $4, $5, $6, $7, $8, NOW())
           ON CONFLICT (user_id)
           DO UPDATE SET
             email = EXCLUDED.email,
             name = EXCLUDED.name,
             phone = EXCLUDED.phone,
             company = COALESCE(NULLIF(EXCLUDED.company, ''), tlc_user_profiles.company),
             rera_number = COALESCE(NULLIF(EXCLUDED.rera_number, ''), tlc_user_profiles.rera_number),
             updated_at = NOW()`,
          [
            profile.userId,
            profile.email,
            profile.name,
            profile.phone,
            profile.role,
            profile.status,
            profile.company ?? null,
            profile.reraNumber ?? null,
          ]
        );
        invalidateUserProfileEntry(profile.userId, profile.email);
        return profile;
      } catch {
        return null;
      }
    },

    async completeUserOnboarding(profile: UserProfileRecord): Promise<UserProfileRecord | null> {
      if (!pool) return null;
      try {
        const rows = await safeQuery<{
          user_id: string;
          email: string;
          name: string;
          phone: string;
          role: string;
          status: AccountStatus;
          company: string | null;
          rera_number: string | null;
        }>(
          `UPDATE tlc_user_profiles
           SET name = $2,
               phone = $3,
               role = $4,
               status = $5,
               company = NULLIF($6, ''),
               rera_number = NULLIF($7, ''),
               updated_at = NOW()
           WHERE user_id = $1
             AND role = 'Registered Client'
             AND status = 'Active'
             AND COALESCE(phone, '') = ''
           RETURNING user_id, email, name, phone, role, status, company, rera_number`,
          [
            profile.userId,
            profile.name,
            profile.phone,
            profile.role,
            profile.status,
            profile.company ?? '',
            profile.reraNumber ?? '',
          ]
        );
        const r = rows[0];
        invalidateUserProfileEntry(profile.userId, r?.email || profile.email);
        if (!r) return null;
        return {
          userId: r.user_id,
          email: r.email,
          name: r.name,
          phone: r.phone || '',
          role: r.role,
          status: r.status,
          company: r.company ?? undefined,
          reraNumber: r.rera_number ?? undefined,
        };
      } catch {
        return null;
      }
    },

    async searchPrivatePropertyIds(query) {
      const text = query.toLowerCase().replace(/\s+/g, ' ');
      const digits = /^[+0-9 ().-]+$/.test(query) ? query.replace(/\D/g, '') : '';
      const phone = digits.replace(/^(?:91|0)(?=\d{10}$)/, '');
      const rows = await safeQuery<{ id: string }>(
        `SELECT id FROM tlc_properties
         WHERE strpos(lower(regexp_replace(coalesce(payload->>'ownerName', ''), '[[:space:]]+', ' ', 'g')), $1) > 0
            OR strpos(lower(coalesce(payload->>'unitNumber', '')), $1) > 0
            OR ($2 <> '' AND strpos(regexp_replace(coalesce(payload->>'ownerPhone', ''), '[^0-9]', '', 'g'), $2) > 0)`,
        [text, phone.length >= 7 ? phone : '']
      );
      return rows.map(row => row.id);
    },

    async listProperties(): Promise<PropertyItem[]> {
      return propertiesCache.getOrLoad(async () => {
        const rows = await safeQuery<{ payload: PropertyItem }>(
          `SELECT payload FROM tlc_properties ORDER BY updated_at DESC`
        );
        return rows.map((r) => r.payload);
      });
    },

    async listPropertiesBySubmitter(submitterId: string): Promise<PropertyItem[]> {
      const cleanId = (submitterId || '').trim();
      if (!cleanId) return [];
      const rows = await safeQuery<{ payload: PropertyItem }>(
        `SELECT payload
         FROM tlc_properties
         WHERE payload->>'submittedById' = $1
         ORDER BY updated_at DESC`,
        [cleanId]
      );
      return rows.map((r) => r.payload);
    },

    async listDatabasePublicationRows(): Promise<RecoveryPublicationRow[]> {
      return publicPublicationRowsCache.getOrLoad(async () =>
        safeQuery<{ payload: PropertyItem; recovery_approved: boolean }>(
          historicalRecoveryPublicationRowsSql
        )
      );
    },

    async findPublicPropertyCandidates(key: string): Promise<PropertyItem[]> {
      // Include every row sharing a candidate's canonical code or exact ID,
      // even if it is not eligible for publication, to preserve ambiguity checks.
      // Evaluated against singleflight-cached listProperties() to eliminate 3x full-table sequential scans per slug token.
      const cleanKey = String(key ?? '').toLowerCase();
      const all = await this.listProperties();
      const hasUnusualAscii = all.some(
        (row) =>
          /[^\x20-\x7E]/.test(String(row.id ?? '')) ||
          /[^\x20-\x7E]/.test(String(row.propertyCode ?? ''))
      );
      if (hasUnusualAscii) {
        return all;
      }
      const candidates = all.filter(
        (row) =>
          String(row.id ?? '').toLowerCase() === cleanKey ||
          String(row.propertyCode ?? '').trim().toLowerCase() === cleanKey
      );
      if (candidates.length === 0) return [];
      const candidateIds = new Set(candidates.map((c) => String(c.id ?? '').trim()));
      const candidateCodes = new Set(
        candidates.map((c) => String(c.propertyCode ?? '').trim().toUpperCase())
      );
      return all.filter(
        (p) =>
          candidateIds.has(String(p.id ?? '').trim()) ||
          candidateCodes.has(String(p.propertyCode ?? '').trim().toUpperCase())
      );
    },

    async getPropertyByIdOrCode(idOrCode: string): Promise<PropertyItem | null> {
      const rows = await safeQuery<{ payload: PropertyItem }>(
        `SELECT payload
         FROM tlc_properties
         WHERE id = $1 OR LOWER(property_code) = LOWER($1)
         LIMIT 1`,
        [idOrCode]
      );
      return rows[0]?.payload ?? null;
    },

    async upsertProperty(item: PropertyItem): Promise<PropertyItem> {
      const rows = await safeQuery<{payload: PropertyItem}>(
        `INSERT INTO tlc_properties (id, property_code, verification_status, availability_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           property_code = EXCLUDED.property_code,
           verification_status = EXCLUDED.verification_status,
           availability_status = EXCLUDED.availability_status,
           payload = EXCLUDED.payload,
           updated_at = NOW() RETURNING payload`,
        [
          item.id,
          item.propertyCode,
          item.verificationStatus,
          item.availabilityStatus,
          JSON.stringify(item),
        ]
      );
      if (rows[0]?.payload.id !== item.id) throw new Error('Property save was not confirmed.');
      invalidatePropertyCaches();
      return rows[0].payload;
    },

    // Existing-record-only optimistic CAS: exact stored JSONB, ID and code.
    // No schema change, INSERT fallback, or implicit identity replacement.
    async compareAndSetProperty(expected: PropertyItem, item: PropertyItem): Promise<PropertyItem | null> {
      if (!expected.id || !expected.propertyCode || item.id !== expected.id || item.propertyCode !== expected.propertyCode)
        throw new Error('Immutable property identity required.');
      const rows = await safeQuery<{payload: PropertyItem}>(
        `UPDATE tlc_properties SET verification_status=$3, availability_status=$4, payload=$5::jsonb, updated_at=NOW()
         WHERE id=$1 AND property_code=$2 AND payload=$6::jsonb RETURNING payload`,
        [expected.id, expected.propertyCode, item.verificationStatus, item.availabilityStatus, JSON.stringify(item), JSON.stringify(expected)]
      );
      if (rows[0]) invalidatePropertyCaches();
      return rows[0]?.payload ?? null;
    },

    // Atomic existing-record CAS, mandatory audit and optional request resolution.
    // No sheet calls, migration, insert fallback or swallowed audit error.
    async commitPropertyChange(expected, item, audit, resolvedBy) {
      if (!expected.id || !expected.propertyCode || item.id !== expected.id || item.propertyCode !== expected.propertyCode ||
          audit.resourceType !== 'property' || audit.resourceId !== expected.id) throw Error('Immutable property identity required.');
      const client=await requirePool().connect();
      try {
        await client.query('BEGIN');
        if (['projectId','projectName','location','towerName','unitNumber','floor','transactionType'].some(key =>
            expected[key as keyof PropertyItem] !== item[key as keyof PropertyItem]) || (!isActiveIntakeUnit(expected) && isActiveIntakeUnit(item))) {
          await client.query('LOCK TABLE tlc_properties IN SHARE ROW EXCLUSIVE MODE');
          const candidates = await client.query<{payload: PropertyItem}>(
            `SELECT payload FROM tlc_properties WHERE id<>$1 AND regexp_replace(lower(trim(payload->>'unitNumber')), '[[:space:]]+', ' ', 'g')=regexp_replace(lower(trim($2)), '[[:space:]]+', ' ', 'g')`,
            [item.id, item.unitNumber ?? '']
          );
          if (candidates.rows.some(row => activeUnitConflict(item, row.payload))) {
            await client.query('ROLLBACK');
            return null;
          }
        }
        const result=await client.query<{payload: PropertyItem}>(
          `UPDATE tlc_properties SET verification_status=$3, availability_status=$4, payload=$5::jsonb, updated_at=NOW()
           WHERE id=$1 AND property_code=$2 AND payload=$6::jsonb RETURNING payload`,
          [expected.id,expected.propertyCode,item.verificationStatus,item.availabilityStatus,JSON.stringify(item),JSON.stringify(expected)]
        );
        if(result.rowCount!==1){await client.query('ROLLBACK');return null;}
        // Verify exact JSONB readback (including protected fields) before commit.
        const confirmed=await client.query(
          'SELECT id FROM tlc_properties WHERE id=$1 AND property_code=$2 AND payload=$3::jsonb AND verification_status=$4 AND availability_status=$5',
          [item.id,item.propertyCode,JSON.stringify(item),item.verificationStatus,item.availabilityStatus]
        );
        if(confirmed.rowCount!==1)throw Error('Property persistence not confirmed.');
        if(resolvedBy!==undefined){
          await client.query(
            `UPDATE tlc_reverification_requests SET status='Completed',
             payload=payload || jsonb_build_object('status','Completed','completedAt',$2::text,'completedBy',$3::text)
             WHERE property_id=$1 AND status='Requested'`,
            [item.id,new Date().toISOString().slice(0,10),resolvedBy]
          );
        }
        await client.query(
          `INSERT INTO tlc_audit_logs(actor_id,actor_email,actor_role,action,resource_type,resource_id,metadata,created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,NOW())`,
          [audit.actorId,audit.actorEmail,audit.actorRole,audit.action,audit.resourceType,audit.resourceId,JSON.stringify(audit.metadata??{})]
        );
        await client.query('COMMIT');
        invalidatePropertyCaches();
        return result.rows[0].payload;
      }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    },

    // Insert-only creation. Serialize against competing property writes even
    // where a normalized code uniqueness constraint has not been approved.
    async createPropertyWithAudit(item,audit,companion) {
      if(!item.id?.trim()||!item.propertyCode?.trim()||audit.resourceType!=='property'||audit.resourceId!==item.id)throw Error('Invalid property identity.');
      const client=await requirePool().connect();
      try{
        await client.query('BEGIN');
        await client.query('LOCK TABLE tlc_properties IN SHARE ROW EXCLUSIVE MODE');
        const entries=[{item,audit}];
        if(companion) entries.push({item:companion,audit:{...audit,resourceId:companion.id,
          metadata:{propertyCode:companion.propertyCode,approvalStatus:companion.approvalStatus}}});
        let primary:PropertyItem|null=null;
        for(const {item,audit} of entries){
          const duplicate=await client.query('SELECT id FROM tlc_properties WHERE id=$1 OR lower(trim(property_code))=lower(trim($2))',[item.id,item.propertyCode]);
          if(duplicate.rowCount){await client.query('ROLLBACK');return null;}
          if(item.unitNumber?.trim()){
            const candidates=await client.query<{payload:PropertyItem}>(`SELECT payload FROM tlc_properties WHERE regexp_replace(lower(trim(payload->>'unitNumber')), '[[:space:]]+', ' ', 'g')=regexp_replace(lower(trim($1)), '[[:space:]]+', ' ', 'g')`,[item.unitNumber]);
            if(candidates.rows.some(row=>activeUnitConflict(item,row.payload))){await client.query('ROLLBACK');return null;}
          }
          const saved=await client.query<{payload:PropertyItem}>(
            'INSERT INTO tlc_properties(id,property_code,verification_status,availability_status,payload,updated_at) VALUES ($1,$2,$3,$4,$5::jsonb,NOW()) RETURNING payload',
            [item.id,item.propertyCode,item.verificationStatus,item.availabilityStatus,JSON.stringify(item)]);
          const confirmed=await client.query('SELECT id FROM tlc_properties WHERE id=$1 AND property_code=$2 AND payload=$3::jsonb AND verification_status=$4 AND availability_status=$5',
            [item.id,item.propertyCode,JSON.stringify(item),item.verificationStatus,item.availabilityStatus]);
          if(saved.rowCount!==1||confirmed.rowCount!==1)throw Error('Property creation not confirmed.');
          await client.query(
            `INSERT INTO tlc_audit_logs(actor_id,actor_email,actor_role,action,resource_type,resource_id,metadata,created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,NOW())`,
            [audit.actorId,audit.actorEmail,audit.actorRole,audit.action,audit.resourceType,audit.resourceId,JSON.stringify(audit.metadata??{})]);
          primary ??= saved.rows[0].payload;
        }
        await client.query('COMMIT');
        invalidatePropertyCaches();
        return primary;
      }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    },

    async bulkUpsertProperties(
      items: PropertyItem[],
      options?: { masterSheetWins?: boolean }
    ): Promise<number> {
      const masterSheetWins = options?.masterSheetWins === true;
      if (databasePublicationEnabled() && !masterSheetWins) {
        throw new DatabaseUnavailableError(
          'Legacy property import is disabled while the database is authoritative.',
          'INVENTORY_SYNC_WRITE_DISABLED'
        );
      }
      if (items.length === 0) return 0;
      const chunkSize = 200;
      let total = 0;
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const ids = chunk.map((it) => it.id);
        const codes = chunk.map((it) => it.propertyCode);
        const verifs = chunk.map((it) => it.verificationStatus);
        const avails = chunk.map((it) => it.availabilityStatus);
        const payloads = chunk.map((it) => JSON.stringify(it));

        if (masterSheetWins) {
          await safeQuery(
            `INSERT INTO tlc_properties (id, property_code, verification_status, availability_status, payload, updated_at)
             SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[], $6::timestamptz[])
             ON CONFLICT (id)
             DO UPDATE SET
               property_code = EXCLUDED.property_code,
               verification_status = EXCLUDED.verification_status,
               availability_status = EXCLUDED.availability_status,
               payload = EXCLUDED.payload || CASE WHEN tlc_properties.payload ? 'adminFollowUpAt'
                 THEN jsonb_build_object('adminFollowUpAt', tlc_properties.payload->'adminFollowUpAt')
                 ELSE '{}'::jsonb END,
               updated_at = NOW()`,
            [ids, codes, verifs, avails, payloads, chunk.map(() => new Date().toISOString())]
          );
          total += chunk.length;
          continue;
        }

        await safeQuery(
          `INSERT INTO tlc_properties (id, property_code, verification_status, availability_status, payload, updated_at)
           SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[], $6::timestamptz[])
           ON CONFLICT (id)
           DO UPDATE SET
             property_code = EXCLUDED.property_code,
             verification_status = CASE
               WHEN (
                 (
                   tlc_properties.verification_status = 'Verified'
                   AND COALESCE(tlc_properties.payload->>'verifiedBy', '') NOT IN ('', 'TLC Master Sheet', 'Master Sheet Sync', 'Master Sheet Pending', 'System')
                 )
                 OR COALESCE(tlc_properties.payload->>'approvalStatus', '') = 'Rejected'
                 OR COALESCE(tlc_properties.payload->>'archiveStatus', 'Active') = 'Archived'
               ) AND EXCLUDED.availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
               THEN tlc_properties.verification_status
               ELSE EXCLUDED.verification_status
             END,
             availability_status = CASE
               WHEN (
                 (
                   tlc_properties.verification_status = 'Verified'
                   AND COALESCE(tlc_properties.payload->>'verifiedBy', '') NOT IN ('', 'TLC Master Sheet', 'Master Sheet Sync', 'Master Sheet Pending', 'System')
                 )
                 OR COALESCE(tlc_properties.payload->>'approvalStatus', '') = 'Rejected'
                 OR COALESCE(tlc_properties.payload->>'archiveStatus', 'Active') = 'Archived'
               ) AND EXCLUDED.availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
               THEN tlc_properties.availability_status
               ELSE EXCLUDED.availability_status
             END,
             payload = CASE
               WHEN (
                 (
                   tlc_properties.verification_status = 'Verified'
                   AND COALESCE(tlc_properties.payload->>'verifiedBy', '') NOT IN ('', 'TLC Master Sheet', 'Master Sheet Sync', 'Master Sheet Pending', 'System')
                 )
                 OR COALESCE(tlc_properties.payload->>'approvalStatus', '') = 'Rejected'
                 OR COALESCE(tlc_properties.payload->>'archiveStatus', 'Active') = 'Archived'
               ) AND EXCLUDED.availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
               THEN jsonb_set(
                 jsonb_set(
                   jsonb_set(
                     jsonb_set(
                       EXCLUDED.payload,
                       '{verificationStatus}',
                       to_jsonb(tlc_properties.verification_status)
                     ),
                     '{availabilityStatus}',
                     to_jsonb(tlc_properties.availability_status)
                   ),
                   '{approvalStatus}',
                   COALESCE(tlc_properties.payload->'approvalStatus', '"Approved"'::jsonb)
                 ),
                 '{archiveStatus}',
                 COALESCE(tlc_properties.payload->'archiveStatus', '"Active"'::jsonb)
               )
               ELSE EXCLUDED.payload
             END || CASE WHEN tlc_properties.payload ? 'adminFollowUpAt'
               THEN jsonb_build_object('adminFollowUpAt', tlc_properties.payload->'adminFollowUpAt')
               ELSE '{}'::jsonb END,
             updated_at = NOW()`,
          [ids, codes, verifs, avails, payloads, chunk.map(() => new Date().toISOString())]
        );
        total += chunk.length;
      }
      invalidatePropertyCaches();
      return total;
    },

    async reconcileMasterSheetProperties(
      syncedItems: PropertyItem[],
      closedRecords: ClosedInventoryRecord[]
    ) {
      if (databasePublicationEnabled()) throw new DatabaseUnavailableError('Legacy property reconciliation is disabled while the database is authoritative.', 'INVENTORY_SYNC_WRITE_DISABLED');
      const existingAll = await this.listProperties();
      const syncedIds = new Set(syncedItems.map((i) => i.id));
      const syncedCodes = new Set(
        syncedItems.map((i) => i.propertyCode.trim().toLowerCase()).filter(Boolean)
      );
      const closedById = new Map<string, ClosedInventoryRecord>();
      const closedByCode = new Map<string, ClosedInventoryRecord>();
      for (const c of closedRecords) {
        closedById.set(c.resolvedId, c);
        if (c.propertyCode.trim()) {
          closedByCode.set(c.propertyCode.trim().toLowerCase(), c);
        }
      }

      const today = new Date().toISOString().slice(0, 10);
      let closedUpdatedCount = 0;
      let sourceMissingMovedCount = 0;
      let reconfirmedCount = 0;
      const movedItems: Array<{
        id: string;
        propertyCode: string;
        projectName: string;
        previousStatus: string;
        sourceRef?: string;
      }> = [];

      for (const existing of existingAll) {
        const isMasterSheetRow =
          existing.id.startsWith('ms-') || Boolean(existing.sourceRef && existing.sourceRef.trim());
        if (!isMasterSheetRow) continue;
        if (existing.archiveStatus === 'Archived') continue;

        const codeKey = (existing.propertyCode || '').trim().toLowerCase();
        const inActiveSynced = syncedIds.has(existing.id) || (codeKey && syncedCodes.has(codeKey));
        if (inActiveSynced) {
          if (existing.sourceMissingFromMasterSheet) {
            reconfirmedCount += 1;
          }
          continue;
        }

        const matchedClosed = closedById.get(existing.id) || (codeKey ? closedByCode.get(codeKey) : undefined);
        if (matchedClosed) {
          if (existing.availabilityStatus !== matchedClosed.availabilityStatus) {
            await this.upsertProperty({
              ...existing,
              availabilityStatus: matchedClosed.availabilityStatus,
              approvalNote: `Updated to ${matchedClosed.availabilityStatus} from Master Sheet (${matchedClosed.sourceRef}) on ${today}`,
              sourceMissingFromMasterSheet: false,
              sourceMissingDetectedAt: undefined,
              lastUpdated: today,
            });
            closedUpdatedCount += 1;
          }
          continue;
        }

        const alreadyClosed =
          existing.availabilityStatus === AvailabilityStatus.SOLD ||
          existing.availabilityStatus === AvailabilityStatus.LEASED ||
          existing.availabilityStatus === AvailabilityStatus.WITHDRAWN ||
          existing.availabilityStatus === AvailabilityStatus.NOT_AVAILABLE;
        if (alreadyClosed) continue;

        if (!existing.sourceMissingFromMasterSheet || existing.verificationStatus === VerificationStatus.VERIFIED) {
          await this.upsertProperty({
            ...existing,
            verificationStatus: VerificationStatus.PENDING,
            availabilityStatus: AvailabilityStatus.NOT_CONFIRMED,
            approvalStatus: 'Pending Review',
            approvalNote: `Moved to Admin Review on ${today}: absent from latest eligible Master Sheet snapshot.`,
            sourceMissingFromMasterSheet: true,
            sourceMissingDetectedAt: existing.sourceMissingDetectedAt || today,
            lastUpdated: today,
          });
          sourceMissingMovedCount += 1;
          movedItems.push({
            id: existing.id,
            propertyCode: existing.propertyCode,
            projectName: existing.projectName,
            previousStatus: `${existing.verificationStatus} / ${existing.availabilityStatus}`,
            sourceRef: existing.sourceRef,
          });
        }
      }

      return {
        closedUpdatedCount,
        sourceMissingMovedCount,
        reconfirmedCount,
        movedItems,
      };
    },

    async updatePropertyVerification(id, patch) {
      const existing = await this.getPropertyByIdOrCode(id);
      if (!existing) return null;
      const updated: PropertyItem = {
        ...existing,
        verificationStatus: patch.verificationStatus,
        availabilityStatus: patch.availabilityStatus,
        approvalStatus:
          patch.verificationStatus === VerificationStatus.VERIFIED ? 'Approved' : existing.approvalStatus,
        sourceMissingFromMasterSheet: false,
        sourceMissingDetectedAt: undefined,
        verifiedBy: patch.verifiedBy,
        lastVerifiedDate: patch.lastVerifiedDate,
        priceOrRent: patch.priceOrRent ?? existing.priceOrRent,
        remarks: patch.remarks ?? existing.remarks,
        lastUpdated: patch.lastVerifiedDate,
      };
      await this.upsertProperty(updated);
      return updated;
    },

    async listAllSourcingRequests() {
      if (!pool) return [];
      try {
        const rows = await safeQuery<{
          project_id: string;
          source_name: string;
          locality: string;
          account_id: string;
          account_email: string;
          affiliation: string;
          state: 'Pending' | 'Approved' | 'Declined' | 'Revoked';
          proposal: string;
          revision: number;
          updated_at: Date | string;
          last_actor: string;
        }>(
          `SELECT project_id, source_name, locality, account_id, account_email, affiliation,
                  state, proposal, revision, updated_at, last_actor
           FROM tlc_metrics.sourcing_requests
           ORDER BY updated_at DESC`
        );
        return rows.map((r) => ({
          projectId: String(r.project_id),
          projectName: String(r.source_name),
          locality: String(r.locality),
          accountId: String(r.account_id),
          accountEmail: String(r.account_email),
          affiliation: String(r.affiliation ?? ''),
          state: r.state,
          proposal: String(r.proposal ?? ''),
          revision: Number(r.revision ?? 1),
          updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
          lastActor: String(r.last_actor ?? ''),
        }));
      } catch {
        return [];
      }
    },

    async listApprovalReviewNotes() {
      if (!pool) return [];
      try {
        const rows = await safeQuery<{
          resource_type: string;
          resource_id: string;
          action: string;
          actor_id: string;
          actor_email: string;
          metadata: Record<string, unknown> | null;
          created_at: Date | string;
        }>(
          `SELECT resource_type, resource_id, action, actor_id, actor_email, metadata, created_at
           FROM tlc_audit_logs
           WHERE action IN (
             'ADMIN_DEVELOPER_ACCOUNT_APPROVED',
             'ADMIN_DEVELOPER_ACCOUNT_REJECTED',
             'ADMIN_DEVELOPER_DOCUMENTS_REQUESTED',
             'ADMIN_SOURCING_APPROVED',
             'ADMIN_SOURCING_REJECTED',
             'ADMIN_SOURCING_DOCUMENTS_REQUESTED'
           )
           ORDER BY created_at DESC
           LIMIT 300`
        );
        return rows.map((r) => ({
          resourceType: String(r.resource_type),
          resourceId: String(r.resource_id),
          action: String(r.action),
          actorId: String(r.actor_id),
          actorEmail: String(r.actor_email ?? ''),
          note: typeof r.metadata?.note === 'string' ? r.metadata.note : '',
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        }));
      } catch {
        return [];
      }
    },

    async sourcing(project,actor,email,target,action,revision,note) {
      const key=[project.id,project.officialName,project.locality];
      if(action==='list'){
        return safeQuery<{account_id:string;state:string}>(
          `SELECT account_id,account_email,affiliation,state,proposal,revision,updated_at
           FROM tlc_metrics.sourcing_requests WHERE project_id=$1 AND source_name=$2 AND locality=$3
           AND ($4::text IS NULL OR account_id=$4) ORDER BY updated_at DESC`,[...key,target]);
      }
      if(action==='apply'){
        return safeQuery<{account_id:string;state:string}>(
          `INSERT INTO tlc_metrics.sourcing_requests(project_id,source_name,locality,account_id,account_email,affiliation,last_actor)
           VALUES($1,$2,$3,$4,$5,$6,$4) ON CONFLICT DO NOTHING RETURNING account_id,state`,[...key,actor,email,note]);
      }
      return safeQuery<{account_id:string;state:string}>(
        `UPDATE tlc_metrics.sourcing_requests SET
         state=CASE $6 WHEN 'approve' THEN 'Approved' WHEN 'decline' THEN 'Declined' WHEN 'revoke' THEN 'Revoked' ELSE state END,
         proposal=CASE $6 WHEN 'submit' THEN $7 WHEN 'review' THEN '' ELSE proposal END,
         revision=revision+1,updated_at=now(),last_actor=$8
         WHERE project_id=$1 AND source_name=$2 AND locality=$3 AND account_id=$4 AND revision=$5
         AND ((state='Pending' AND $6 IN ('approve','decline')) OR
              (state='Approved' AND $6='revoke') OR
              (state='Approved' AND $6='submit' AND proposal='' AND account_id=$8 AND account_email=$9) OR
              ($6='review' AND proposal<>''))
         RETURNING account_id,state`,[...key,target,revision,action,note,actor,email]);
    },

    async listPrivateProjectContactRows(projectIds) {
      if (!projectIds.length) return [];
      return safeQuery<ProjectContactRow>(
        'SELECT project_id,source_name,source_locality,contacts,revision FROM tlc_metrics.project_contacts WHERE project_id=ANY($1::text[]) ORDER BY project_id',
        [[...projectIds]]);
    },

    async privateContacts(project, change) {
      const identity = [project.id, project.officialName, project.locality];
      if (!change) {
        const [row] = await safeQuery<{revision:number;contacts:unknown[];matches:boolean}>(
          `SELECT revision,contacts,source_name=$2 AND source_locality=$3 AS matches
             FROM tlc_metrics.project_contacts WHERE project_id=$1`,identity);
        if (!row) return {revision:0,contacts:[]};
        return row.matches ? {revision:row.revision,contacts:row.contacts} : null;
      }
      const values = [...identity,JSON.stringify(change.contacts),change.actor];
      const [saved] = await safeQuery<{revision:number;contacts:unknown[]}>(
        change.revision===0
          ? `INSERT INTO tlc_metrics.project_contacts(project_id,source_name,source_locality,contacts,updated_by)
             VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT DO NOTHING RETURNING revision,contacts`
          : `UPDATE tlc_metrics.project_contacts SET contacts=$4::jsonb,updated_by=$5,
             revision=revision+1,updated_at=now()
             WHERE project_id=$1 AND source_name=$2 AND source_locality=$3 AND revision=$6 RETURNING revision,contacts`,
        change.revision===0 ? values : [...values,change.revision]);
      if (saved) invalidateProjectCaches();
      return saved ?? null;
    },

    async applyProjectEdits(projects) {
      const edits = await projectEditsCache.getOrLoad(async () =>
        safeQuery<{
          project_id: string;
          source_name: string;
          source_locality: string;
          changes: Partial<DirectoryProject>;
        }>('SELECT project_id, source_name, source_locality, changes FROM tlc_metrics.project_edits')
      );
      const byId = new Map(edits.map(edit => [edit.project_id, edit]));
      return projects.map(project => {
        const edit = byId.get(project.id);
        return edit && edit.source_name === project.officialName && edit.source_locality === project.locality
          ? { ...project, ...edit.changes }
          : project;
      });
    },

    async saveProjectEdit(project, changes) {
      // Draft specifications live in the same row as publication state, so a
      // concurrent review cannot approve a stale overlay. Existing sheet edits
      // retain their original overlay mechanism.
      if (project.id.startsWith('TLC-PRJ-DRAFT-')) {
        const rows = await safeQuery<{payload: DirectoryProject}>(
          `UPDATE tlc_projects SET payload = (payload - 'returnReason') || $2::jsonb ||
             jsonb_build_object('publicationState','Draft',
               'publicationHistory', COALESCE(payload->'publicationHistory','[]'::jsonb)),
             updated_at=NOW()
           WHERE id=$1 AND payload->>'division'='Commercial'
             AND COALESCE(payload->>'publicationState','Draft') IN ('Draft', 'Returned for Correction')
           RETURNING payload`, [project.id, JSON.stringify(changes)]);
        if (!rows.length) throw new Error('Only private drafts in Draft or Returned for Correction state can be edited.');
        invalidateProjectCaches();
        return rows[0].payload;
      }
      const rows = await safeQuery<{changes: Partial<DirectoryProject>}>(
        `INSERT INTO tlc_metrics.project_edits AS existing (project_id, source_name, source_locality, changes)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (project_id) DO UPDATE SET
           changes = CASE WHEN existing.source_name = EXCLUDED.source_name
                            AND existing.source_locality = EXCLUDED.source_locality
                          THEN existing.changes || EXCLUDED.changes ELSE EXCLUDED.changes END,
           source_name = EXCLUDED.source_name, source_locality = EXCLUDED.source_locality
         RETURNING changes`,
        [project.id, project.officialName, project.locality, JSON.stringify(changes)]
      );
      invalidateProjectCaches();
      return rows[0].changes;
    },

    async listProjects(): Promise<DirectoryProject[]> {
      return projectsCache.getOrLoad(async () => {
        // Strip duplicate 'payload' and indexed base columns from to_jsonb(t) so wire
        // transfer never sends project JSONB twice while preserving every governance column.
        const rows = await safeQuery<{
          payload: DirectoryProject;
          row_json: Record<string, unknown>;
        }>(
          `SELECT payload, (to_jsonb(t) - 'payload' - 'official_name' - 'location' - 'locality' - 'division') AS row_json
           FROM tlc_projects t
           ORDER BY official_name ASC`
        );
        return rows.map((r) => {
          const merged: Record<string, unknown> = { ...(r.payload as unknown as Record<string, unknown>) };
          if (typeof r.row_json?.publication_state === 'string' && r.row_json.publication_state.trim()) {
            merged.publicationState = r.row_json.publication_state.trim();
          }
          if (typeof r.row_json?.archive_reason === 'string' && r.row_json.archive_reason.trim()) {
            merged.archiveReason = r.row_json.archive_reason.trim();
          }
          if (typeof r.row_json?.provenance === 'string' && r.row_json.provenance.trim()) {
            merged.provenance = r.row_json.provenance.trim();
          }
          if (typeof r.row_json?.canonical_slug === 'string' && r.row_json.canonical_slug.trim()) {
            merged.canonicalSlug = r.row_json.canonical_slug.trim();
          }
          if (typeof r.row_json?.identity_locked === 'boolean') {
            merged.identityLocked = r.row_json.identity_locked;
          }
          if (typeof r.row_json?.return_reason === 'string' && r.row_json.return_reason.trim()) {
            merged.returnReason = r.row_json.return_reason.trim();
          }
          if (typeof r.row_json?.completeness_score === 'number') {
            merged.completenessScore = r.row_json.completeness_score;
          }
          if (typeof r.row_json?.completeness_tier === 'string' && r.row_json.completeness_tier.trim()) {
            merged.completenessTier = r.row_json.completeness_tier.trim();
          }
          if (typeof r.row_json?.merged_into_project_id === 'string' && r.row_json.merged_into_project_id.trim()) {
            merged.mergedIntoProjectId = r.row_json.merged_into_project_id.trim();
          }
          if (Array.isArray(r.row_json?.amenities) && r.row_json.amenities.length > 0 && !Array.isArray(merged.amenities)) {
            merged.amenities = r.row_json.amenities;
          }
          if (typeof r.row_json?.data_quality_flagged === 'boolean') {
            merged.dataQualityFlagged = r.row_json.data_quality_flagged;
          }
          if (typeof r.row_json?.data_quality_issue_type === 'string' && r.row_json.data_quality_issue_type.trim()) {
            merged.dataQualityIssueType = r.row_json.data_quality_issue_type.trim();
          }
          if (typeof r.row_json?.data_quality_note === 'string' && r.row_json.data_quality_note.trim()) {
            merged.dataQualityNote = r.row_json.data_quality_note.trim();
          }
          if (typeof r.row_json?.data_quality_flagged_by === 'string' && r.row_json.data_quality_flagged_by.trim()) {
            merged.dataQualityFlaggedBy = r.row_json.data_quality_flagged_by.trim();
          }
          if (r.row_json?.data_quality_flagged_at) {
            merged.dataQualityFlaggedAt = String(r.row_json.data_quality_flagged_at);
          }
          if (typeof r.row_json?.submitted_by_id === 'string' && r.row_json.submitted_by_id.trim()) {
            merged.submittedById = r.row_json.submitted_by_id.trim();
          }
          if (Array.isArray(r.row_json?.authorized_account_ids) && r.row_json.authorized_account_ids.length > 0 && !Array.isArray(merged.authorizedAccountIds)) {
            merged.authorizedAccountIds = r.row_json.authorized_account_ids;
          }
          if (r.row_json?.pending_developer_proposal && merged.pendingDeveloperProposal === undefined) {
            merged.pendingDeveloperProposal = r.row_json.pending_developer_proposal;
          }
          if (r.row_json?.updated_at && !merged.updatedAt) {
            merged.updatedAt = String(r.row_json.updated_at);
          }
          return merged as unknown as DirectoryProject;
        });
      });
    },

    async saveProjectGovernanceFields(project, patch) {
      if (project.id.startsWith('TLC-PRJ-DRAFT-')) {
        const rows = await safeQuery<{ payload: DirectoryProject }>(
          `UPDATE tlc_projects SET payload = payload || $2::jsonb, updated_at = NOW()
           WHERE id = $1 AND payload->>'division' = 'Commercial'
           RETURNING payload`,
          [project.id, JSON.stringify(patch)]
        );
        invalidateProjectCaches();
        return rows[0]?.payload ?? patch;
      }
      const rows = await safeQuery<{ changes: Partial<DirectoryProject> }>(
        `INSERT INTO tlc_metrics.project_edits AS existing (project_id, source_name, source_locality, changes)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (project_id) DO UPDATE SET
           changes = CASE WHEN existing.source_name = EXCLUDED.source_name
                            AND existing.source_locality = EXCLUDED.source_locality
                          THEN existing.changes || EXCLUDED.changes ELSE EXCLUDED.changes END,
           source_name = EXCLUDED.source_name, source_locality = EXCLUDED.source_locality
         RETURNING changes`,
        [project.id, project.officialName, project.locality, JSON.stringify(patch)]
      );
      invalidateProjectCaches();
      return rows[0]?.changes ?? patch;
    },

    async deleteEmptyProjectDraft(id: string): Promise<boolean> {
      if (!id.startsWith('TLC-PRJ-DRAFT-')) return false;
      const rows = await safeQuery<{ id: string }>(
        `DELETE FROM tlc_projects
         WHERE id = $1
           AND payload->>'division' = 'Commercial'
           AND COALESCE(payload->>'publicationState', 'Draft') IN ('Draft', 'Returned for Correction', 'Withdrawn', 'Archived')
         RETURNING id`,
        [id]
      );
      if (rows.length === 1) invalidateProjectCaches();
      return rows.length === 1;
    },

    // Atomic state and audit append for private draft records.
    async transitionProjectDraft(id: string, expected: string, event: import('./projectPublication.js').PublicationEvent): Promise<boolean> {
      if (!id.startsWith('TLC-PRJ-DRAFT-') || event.from !== expected) return false;
      const extraPatch: Record<string, unknown> = {};
      if (event.to === 'Returned for Correction') extraPatch.returnReason = event.reason;
      if (event.to === 'Published') extraPatch.identityLocked = true;
      const rows = await safeQuery<{id:string}>(
        `UPDATE tlc_projects SET payload = (
            CASE WHEN $3::text <> 'Returned for Correction' THEN payload - 'returnReason' ELSE payload END
          ) || jsonb_build_object(
            'publicationState', $3::text,
            'publicationHistory', COALESCE(payload->'publicationHistory', '[]'::jsonb) || jsonb_build_array($4::jsonb)
          ) || $5::jsonb,
          updated_at = NOW()
          WHERE id = $1 AND payload->>'division' = 'Commercial'
          AND COALESCE(payload->>'publicationState', 'Draft') = $2
          RETURNING id`, [id, expected, event.to, JSON.stringify(event), JSON.stringify(extraPatch)]);
      if (rows.length === 1) invalidateProjectCaches();
      return rows.length === 1;
    },

    // Atomic state transition for any commercial project stored in tlc_projects (draft or published).
    async transitionProjectPublicationState(id: string, expected: string, event: import('./projectPublication.js').PublicationEvent): Promise<boolean> {
      if (event.from !== expected) return false;
      const extraPatch: Record<string, unknown> = {};
      if (event.to === 'Returned for Correction') extraPatch.returnReason = event.reason;
      if (event.to === 'Published') extraPatch.identityLocked = true;
      const defaultState = id.startsWith('TLC-PRJ-DRAFT-') ? 'Draft' : 'Published';
      const rows = await safeQuery<{id:string}>(
        `UPDATE tlc_projects SET payload = (
            CASE WHEN $3::text <> 'Returned for Correction' THEN payload - 'returnReason' ELSE payload END
          ) || jsonb_build_object(
            'publicationState', $3::text,
            'publicationHistory', COALESCE(payload->'publicationHistory', '[]'::jsonb) || jsonb_build_array($4::jsonb)
          ) || $5::jsonb,
          updated_at = NOW()
          WHERE id = $1 AND payload->>'division' = 'Commercial'
          AND COALESCE(payload->>'publicationState', $6::text) = $2
          RETURNING id`, [id, expected, event.to, JSON.stringify(event), JSON.stringify(extraPatch), defaultState]);
      if (rows.length === 1) {
        // Best-effort sync to additive governance columns if migration is present
        try {
          await safeQuery(
            `UPDATE tlc_projects SET publication_state = $2,
               return_reason = CASE WHEN $2 = 'Returned for Correction' THEN $3 ELSE NULL END,
               identity_locked = CASE WHEN $2 = 'Published' THEN TRUE ELSE identity_locked END
             WHERE id = $1`,
            [id, event.to, event.reason]
          );
        } catch (colErr: any) {
          if (colErr?.code !== '42703') {
            // Ignore only missing optional additive column on older schema
          }
        }
        invalidateProjectCaches();
        return true;
      }
      return false;
    },

    async recordProjectFieldAudit(entry) {
      try {
        const rows = await safeQuery<{ id: string; created_at: Date | string }>(
          `INSERT INTO public.project_field_audit (
             project_id, action, actor_id, actor_role, reason, previous_state, next_state, changed_fields, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::timestamptz)
           RETURNING id, created_at`,
          [
            entry.projectId,
            entry.action,
            entry.actorId,
            entry.actorRole,
            entry.reason ?? null,
            entry.previousState ?? null,
            entry.nextState ?? null,
            JSON.stringify(entry.changedFields ?? []),
            entry.createdAt,
          ]
        );
        return rows[0] ? { ...entry, id: Number(rows[0].id) } : entry;
      } catch (err: any) {
        if (err?.code === '42P01' || err?.code === '42703') {
          return null;
        }
        throw err;
      }
    },

    async listProjectFieldAudit(projectId?: string, limit = 50) {
      const bounded = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 50)));
      const cleanId = projectId?.trim() ? projectId.trim() : null;
      try {
        const rows = await safeQuery<{
          id: string;
          project_id: string;
          action: import('./projectDirectoryV1.js').ProjectFieldAuditEntry['action'];
          actor_id: string;
          actor_role: string;
          reason: string | null;
          previous_state: string | null;
          next_state: string | null;
          changed_fields: import('./projectDirectoryV1.js').ProjectFieldDiffItem[];
          created_at: Date | string;
        }>(
          `SELECT id, project_id, action, actor_id, actor_role, reason, previous_state, next_state, changed_fields, created_at
           FROM public.project_field_audit
           WHERE ($1::text IS NULL OR project_id = $1)
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [cleanId, bounded]
        );
        return rows.map((row) => ({
          id: Number(row.id),
          projectId: row.project_id,
          action: row.action,
          actorId: row.actor_id,
          actorRole: row.actor_role,
          ...(row.reason ? { reason: row.reason } : {}),
          ...(row.previous_state ? { previousState: row.previous_state } : {}),
          ...(row.next_state ? { nextState: row.next_state } : {}),
          changedFields: Array.isArray(row.changed_fields) ? row.changed_fields : [],
          createdAt:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : new Date(row.created_at).toISOString(),
        }));
      } catch (err: any) {
        if (err?.code === '42P01') return [];
        throw err;
      }
    },

    async saveProjectMergePreparation(plan) {
      const rows = await safeQuery<{ id: string }>(
        `INSERT INTO public.project_merge_preparations (
           id, source_project_id, target_project_id, status, prepared_by, reason, plan_snapshot, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::timestamptz, $9::timestamptz)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           reason = EXCLUDED.reason,
           plan_snapshot = EXCLUDED.plan_snapshot,
           updated_at = NOW()
         RETURNING id`,
        [
          plan.id,
          plan.sourceProjectId,
          plan.targetProjectId,
          plan.status,
          plan.preparedBy,
          plan.reason,
          JSON.stringify(plan.planSnapshot),
          plan.createdAt,
          plan.updatedAt,
        ]
      );
      if (rows.length !== 1) throw new Error('Merge preparation persistence was not confirmed.');
      invalidateProjectCaches();
      return plan;
    },

    async listProjectMergePreparations(limit = 50) {
      const bounded = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 50)));
      try {
        const rows = await safeQuery<{
          id: string;
          source_project_id: string;
          target_project_id: string;
          status: import('./projectDirectoryV1.js').ProjectMergePreparationPlan['status'];
          prepared_by: string;
          reason: string;
          plan_snapshot: import('./projectDirectoryV1.js').ProjectMergePreparationPlan['planSnapshot'];
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `SELECT id, source_project_id, target_project_id, status, prepared_by, reason, plan_snapshot, created_at, updated_at
           FROM public.project_merge_preparations
           ORDER BY created_at DESC
           LIMIT $1`,
          [bounded]
        );
        return rows.map((row) => ({
          id: row.id,
          sourceProjectId: row.source_project_id,
          targetProjectId: row.target_project_id,
          status: row.status,
          preparedBy: row.prepared_by,
          reason: row.reason,
          planSnapshot: row.plan_snapshot,
          createdAt:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : new Date(row.created_at).toISOString(),
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : new Date(row.updated_at).toISOString(),
        }));
      } catch (err: any) {
        if (err?.code === '42P01') return [];
        throw err;
      }
    },

    async createProjectDraft(project) {
      if (!project.id.startsWith('TLC-PRJ-DRAFT-') || project.division !== 'Commercial' || project.verificationStatus !== 'Needs Review') throw Error('Invalid project draft');
      const rows = await safeQuery<{id:string}>(`INSERT INTO tlc_projects (id, official_name, location, payload, updated_at) VALUES ($1,$2,$3,$4::jsonb,NOW()) ON CONFLICT (id) DO NOTHING RETURNING id`,[project.id,project.officialName,project.locality,JSON.stringify(project)]);
      if (rows.length === 1) invalidateProjectCaches();
      return rows.length===1;
    },

    async bulkUpsertProjects(projects: DirectoryProject[]): Promise<number> {
      if (projects.length === 0) return 0;
      const chunkSize = 200;
      let total = 0;
      for (let i = 0; i < projects.length; i += chunkSize) {
        const chunk = projects.slice(i, i + chunkSize);
        const nowIso = new Date().toISOString();
        await safeQuery(
          `INSERT INTO tlc_projects (id, official_name, location, payload, updated_at)
           SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::jsonb[], $5::timestamptz[])
           ON CONFLICT (id)
           DO UPDATE SET
             official_name = EXCLUDED.official_name,
             location = EXCLUDED.location,
             payload = EXCLUDED.payload
               || CASE WHEN tlc_projects.payload ? 'publicationState'
                       THEN jsonb_build_object('publicationState', tlc_projects.payload->'publicationState')
                       ELSE '{}'::jsonb END
               || CASE WHEN tlc_projects.payload ? 'archiveReason'
                       THEN jsonb_build_object('archiveReason', tlc_projects.payload->'archiveReason')
                       ELSE '{}'::jsonb END
               || CASE WHEN tlc_projects.payload ? 'provenance'
                       THEN jsonb_build_object('provenance', tlc_projects.payload->'provenance')
                       ELSE '{}'::jsonb END
               || CASE WHEN tlc_projects.payload ? 'canonicalSlug'
                       THEN jsonb_build_object('canonicalSlug', tlc_projects.payload->'canonicalSlug')
                       ELSE '{}'::jsonb END
               || CASE WHEN tlc_projects.payload ? 'identityLocked'
                       THEN jsonb_build_object('identityLocked', tlc_projects.payload->'identityLocked')
                       ELSE '{}'::jsonb END
               || CASE WHEN tlc_projects.payload ? 'returnReason'
                       THEN jsonb_build_object('returnReason', tlc_projects.payload->'returnReason')
                       ELSE '{}'::jsonb END,
             updated_at = NOW()`,
          [
            chunk.map((p) => p.id),
            chunk.map((p) => p.officialName),
            chunk.map((p) => p.locality),
            chunk.map((p) => JSON.stringify(p)),
            chunk.map(() => nowIso),
          ]
        );
        total += chunk.length;
      }
      invalidateProjectCaches();
      return total;
    },

    async reconcileMasterSheetProjects(projects: DirectoryProject[]): Promise<number> {
      if (projects.length === 0) return 0;
      const p = requirePool();
      const client = await p.connect();
      try {
        await client.query('BEGIN');
        const chunkSize = 200;
        const nowIso = new Date().toISOString();
        for (let i = 0; i < projects.length; i += chunkSize) {
          const chunk = projects.slice(i, i + chunkSize);
          await client.query(
            `INSERT INTO tlc_projects (id, official_name, location, payload, updated_at)
             SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::jsonb[], $5::timestamptz[])
             ON CONFLICT (id)
             DO UPDATE SET
               official_name = EXCLUDED.official_name,
               location = EXCLUDED.location,
               payload = EXCLUDED.payload
                 || CASE WHEN tlc_projects.payload ? 'publicationState'
                         THEN jsonb_build_object('publicationState', tlc_projects.payload->'publicationState')
                         ELSE '{}'::jsonb END
                 || CASE WHEN tlc_projects.payload ? 'archiveReason'
                         THEN jsonb_build_object('archiveReason', tlc_projects.payload->'archiveReason')
                         ELSE '{}'::jsonb END
                 || CASE WHEN tlc_projects.payload ? 'provenance'
                         THEN jsonb_build_object('provenance', tlc_projects.payload->'provenance')
                         ELSE '{}'::jsonb END
                 || CASE WHEN tlc_projects.payload ? 'canonicalSlug'
                         THEN jsonb_build_object('canonicalSlug', tlc_projects.payload->'canonicalSlug')
                         ELSE '{}'::jsonb END
                 || CASE WHEN tlc_projects.payload ? 'identityLocked'
                         THEN jsonb_build_object('identityLocked', tlc_projects.payload->'identityLocked')
                         ELSE '{}'::jsonb END
                 || CASE WHEN tlc_projects.payload ? 'returnReason'
                         THEN jsonb_build_object('returnReason', tlc_projects.payload->'returnReason')
                         ELSE '{}'::jsonb END,
               updated_at = NOW()`,
            [
              chunk.map((prj) => prj.id),
              chunk.map((prj) => prj.officialName),
              chunk.map((prj) => prj.locality),
              chunk.map((prj) => JSON.stringify(prj)),
              chunk.map(() => nowIso),
            ]
          );
        }
        // Remove orphaned historical Master Sheet project rows whose index-based IDs shifted, preserving manually added TLC-PRJ-* rows and Super Admin archived records
        const activeIds = projects.map((prj) => prj.id);
        await client.query(
          `DELETE FROM tlc_projects
           WHERE id LIKE 'prj-%'
             AND COALESCE(payload->>'publicationState', 'Published') <> 'Archived'
             AND NOT (id = ANY($1::text[]))`,
          [activeIds]
        );
        await client.query('COMMIT');
        invalidateProjectCaches();
        return projects.length;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },

    async listDevelopers(): Promise<DeveloperProfile[]> {
      return developersCache.getOrLoad(async () => {
        try {
          const rows = await safeQuery<{
            id: string;
            name: string;
            canonical_slug: string | null;
            developer_group: string;
            specialization: string;
            hq_city: string;
            address: string;
            website_url: string;
            logo_url: string;
            description: string;
            verification_status: string;
            archive_status: 'Active' | 'Archived';
            authorized_reps: DeveloperProfile['authorizedReps'];
            merged_into_developer_id: string | null;
            created_at: string;
            updated_at: string;
          }>(
            `SELECT
               id, name, canonical_slug, developer_group, specialization, hq_city, address,
               website_url, logo_url, description, verification_status, archive_status,
               authorized_reps, merged_into_developer_id, created_at, updated_at
             FROM tlc_developers
             ORDER BY name ASC`
          );
          return rows.map((r) => ({
            id: r.id,
            name: r.name,
            ...(r.canonical_slug ? { canonicalSlug: r.canonical_slug } : {}),
            group: r.developer_group || '',
            specialization: r.specialization || '',
            hqCity: r.hq_city || 'Pune',
            address: r.address || '',
            websiteUrl: r.website_url || '',
            ...(r.logo_url ? { logoUrl: r.logo_url } : {}),
            ...(r.description ? { description: r.description } : {}),
            verificationStatus: r.verification_status || 'Needs Review',
            archiveStatus: r.archive_status || 'Active',
            ...(r.merged_into_developer_id ? { mergedIntoDeveloperId: r.merged_into_developer_id } : {}),
            authorizedReps: Array.isArray(r.authorized_reps) ? r.authorized_reps : [],
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
          }));
        } catch (err: unknown) {
          const pgCode = (err as { code?: string })?.code;
          if (pgCode === '42P01') return [];
          throw err;
        }
      });
    },

    async upsertDeveloper(developer: DeveloperProfile): Promise<DeveloperProfile> {
      await safeQuery(
        `INSERT INTO tlc_developers (
          id, name, canonical_slug, developer_group, specialization, hq_city, address,
          website_url, logo_url, description, verification_status, archive_status,
          authorized_reps, merged_into_developer_id, payload, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12,
          $13::jsonb, $14, $15::jsonb, NOW(), NOW()
        )
        ON CONFLICT (id)
        DO UPDATE SET
          name = EXCLUDED.name,
          canonical_slug = EXCLUDED.canonical_slug,
          developer_group = EXCLUDED.developer_group,
          specialization = EXCLUDED.specialization,
          hq_city = EXCLUDED.hq_city,
          address = EXCLUDED.address,
          website_url = EXCLUDED.website_url,
          logo_url = EXCLUDED.logo_url,
          description = EXCLUDED.description,
          verification_status = EXCLUDED.verification_status,
          archive_status = EXCLUDED.archive_status,
          authorized_reps = EXCLUDED.authorized_reps,
          merged_into_developer_id = EXCLUDED.merged_into_developer_id,
          payload = EXCLUDED.payload,
          updated_at = NOW()`,
        [
          developer.id,
          developer.name,
          developer.canonicalSlug || null,
          developer.group || '',
          developer.specialization || '',
          developer.hqCity || 'Pune',
          developer.address || '',
          developer.websiteUrl || '',
          developer.logoUrl || '',
          developer.description || '',
          developer.verificationStatus || 'Needs Review',
          developer.archiveStatus || 'Active',
          JSON.stringify(developer.authorizedReps || []),
          developer.mergedIntoDeveloperId || null,
          JSON.stringify(developer),
        ]
      );
      developersCache.invalidate();
      return developer;
    },

    async setDeveloperArchiveStatus(
      id: string,
      archiveStatus: 'Active' | 'Archived',
      mergedIntoDeveloperId?: string
    ): Promise<DeveloperProfile | null> {
      const rows = await safeQuery<{ payload: DeveloperProfile }>(
        `UPDATE tlc_developers
         SET archive_status = $2,
             merged_into_developer_id = COALESCE($3, merged_into_developer_id),
             payload = jsonb_set(payload, '{archiveStatus}', to_jsonb($2::text)),
             updated_at = NOW()
         WHERE id = $1
         RETURNING payload`,
        [id, archiveStatus, mergedIntoDeveloperId || null]
      );
      if (!rows.length) return null;
      developersCache.invalidate();
      return {
        ...rows[0].payload,
        archiveStatus,
        ...(mergedIntoDeveloperId ? { mergedIntoDeveloperId } : {}),
      };
    },

    async listCentralMedia(): Promise<PropertyMediaItem[]> {
      return centralMediaCache.getOrLoad(async () => {
        const rows = await safeQuery<{ payload: PropertyMediaItem }>(
          `SELECT
             CASE
               WHEN approval_status = 'Approved'
                AND COALESCE((payload->>'approvedForPublic')::boolean, false) = true
                AND COALESCE(payload->>'scope', 'PROJECT') IN ('PROJECT', 'TOWER')
                AND COALESCE(payload->>'propertyId', '') = ''
                AND COALESCE(payload->>'propertyCode', '') = ''
                AND COALESCE(payload->>'url', '') LIKE 'data:image/%'
               THEN jsonb_set(payload, '{url}', to_jsonb('/api/public/central-media/' || id))
               ELSE payload
             END AS payload
           FROM tlc_central_media
           ORDER BY
             COALESCE((payload->>'isProjectCover')::boolean, false) DESC,
             COALESCE((payload->>'displayOrder')::int, 999999) ASC,
             updated_at DESC`
        );
        return rows.map((r) => r.payload);
      });
    },

    async listApprovedCentralMedia(): Promise<PropertyMediaItem[]> {
      return approvedCentralMediaCache.getOrLoad(async () => {
        const rows = await safeQuery<{ payload: PropertyMediaItem }>(
          `SELECT
             CASE
               WHEN COALESCE(payload->>'scope', 'PROJECT') IN ('PROJECT', 'TOWER')
                AND COALESCE(payload->>'propertyId', '') = ''
                AND COALESCE(payload->>'propertyCode', '') = ''
                AND COALESCE(payload->>'url', '') LIKE 'data:image/%'
               THEN jsonb_set(payload, '{url}', to_jsonb('/api/public/central-media/' || id))
               ELSE payload
             END AS payload
           FROM tlc_central_media
           WHERE approval_status = 'Approved'
             AND COALESCE((payload->>'approvedForPublic')::boolean, false) = true
           ORDER BY
             COALESCE((payload->>'isProjectCover')::boolean, false) DESC,
             COALESCE((payload->>'displayOrder')::int, 999999) ASC,
             updated_at DESC`
        );
        return rows.map((r) => r.payload);
      });
    },

    async getCentralMediaById(id: string): Promise<PropertyMediaItem | null> {
      const cleanId = (id || '').trim();
      if (!cleanId) return null;
      const rows = await safeQuery<{ payload: PropertyMediaItem }>(
        `SELECT payload FROM tlc_central_media WHERE id = $1 LIMIT 1`,
        [cleanId]
      );
      return rows[0]?.payload ?? null;
    },

    async queryCentralMediaPage(options: CentralMediaQueryOptions = {}): Promise<CentralMediaPageResult> {
      const limit = Math.min(500, Math.max(1, Math.trunc(Number(options.limit) || 200)));
      const offset = Math.max(0, Math.trunc(Number(options.offset) || 0));
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (options.projectId && options.projectId.trim()) {
        params.push(options.projectId.trim());
        conditions.push(`project_id = $${params.length}`);
      }
      if (options.scope && options.scope.trim() && options.scope !== 'ALL') {
        params.push(options.scope.trim());
        conditions.push(`scope = $${params.length}`);
      }
      if (options.approvalStatus && options.approvalStatus.trim() && options.approvalStatus !== 'ALL') {
        params.push(options.approvalStatus.trim());
        conditions.push(`approval_status = $${params.length}`);
      }
      if (options.approvedOnly === true) {
        conditions.push(
          `approval_status = 'Approved' AND COALESCE((payload->>'approvedForPublic')::boolean, false) = true`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit, offset);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const rows = await safeQuery<{ payload: PropertyMediaItem; total_count: number | string }>(
        `SELECT
           CASE
             WHEN approval_status = 'Approved'
              AND COALESCE((payload->>'approvedForPublic')::boolean, false) = true
              AND COALESCE(payload->>'scope', 'PROJECT') IN ('PROJECT', 'TOWER')
              AND COALESCE(payload->>'propertyId', '') = ''
              AND COALESCE(payload->>'propertyCode', '') = ''
              AND COALESCE(payload->>'url', '') LIKE 'data:image/%'
             THEN jsonb_set(payload, '{url}', to_jsonb('/api/public/central-media/' || id))
             ELSE payload
           END AS payload,
           COUNT(*) OVER()::int AS total_count
         FROM tlc_central_media
         ${whereSql}
         ORDER BY
           COALESCE((payload->>'isProjectCover')::boolean, false) DESC,
           COALESCE((payload->>'displayOrder')::int, 999999) ASC,
           updated_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      );

      let total = rows.length > 0 ? Number(rows[0].total_count) || rows.length : 0;
      if (rows.length === 0 && offset > 0) {
        const countRows = await safeQuery<{ total_count: number | string }>(
          `SELECT COUNT(*)::int AS total_count FROM tlc_central_media ${whereSql}`,
          params.slice(0, params.length - 2)
        );
        total = Number(countRows[0]?.total_count) || 0;
      }

      const items = rows.map((r) => r.payload);
      return {
        items,
        total,
        limit,
        offset,
        hasMore: offset + items.length < total,
      };
    },

    async upsertCentralMedia(media: PropertyMediaItem): Promise<PropertyMediaItem> {
      await safeQuery(
        `INSERT INTO tlc_central_media (id, project_id, scope, approval_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           project_id = EXCLUDED.project_id,
           scope = EXCLUDED.scope,
           approval_status = EXCLUDED.approval_status,
           payload = CASE
             WHEN COALESCE(EXCLUDED.payload->>'url', '') LIKE '/api/public/central-media/%'
              AND COALESCE(tlc_central_media.payload->>'url', '') LIKE 'data:image/%'
             THEN jsonb_set(EXCLUDED.payload, '{url}', to_jsonb(tlc_central_media.payload->>'url'))
             ELSE EXCLUDED.payload
           END,
           updated_at = NOW()`,
        [
          media.id,
          media.projectId || '',
          media.scope || 'PROJECT',
          media.approvalStatus || (media.approvedForPublic ? 'Approved' : 'Pending Review'),
          JSON.stringify(media),
        ]
      );
      invalidateMediaCaches();
      return media;
    },

    async deleteCentralMedia(id: string): Promise<boolean> {
      const rows = await safeQuery<{ id: string }>(
        `DELETE FROM tlc_central_media WHERE id = $1 RETURNING id`,
        [id]
      );
      if (rows.length > 0) invalidateMediaCaches();
      return rows.length > 0;
    },

    async reorderCentralMedia(orderedIds: string[]): Promise<number> {
      if (orderedIds.length === 0) return 0;
      let updated = 0;
      for (let i = 0; i < orderedIds.length; i += 1) {
        const id = orderedIds[i];
        const rows = await safeQuery<{ id: string }>(
          `UPDATE tlc_central_media
           SET payload = jsonb_set(payload, '{displayOrder}', to_jsonb($2::int)),
               updated_at = NOW()
           WHERE id = $1
           RETURNING id`,
          [id, i]
        );
        if (rows.length > 0) updated += 1;
      }
      if (updated > 0) invalidateMediaCaches();
      return updated;
    },

    async setProjectCoverMedia(
      mediaId: string,
      projectId: string,
      projectName: string
    ): Promise<PropertyMediaItem | null> {
      const cleanId = (mediaId || '').trim();
      if (!cleanId) return null;
      const cleanProjId = (projectId || '').trim();
      const normName = (projectName || '').trim().toLowerCase();

      // Query strictly the target project's media rows instead of scanning the entire table
      const projectMediaRows = await safeQuery<{ payload: PropertyMediaItem }>(
        `SELECT payload
         FROM tlc_central_media
         WHERE id = $1
            OR ($2 <> '' AND project_id = $2)
            OR ($2 = '' AND $3 <> '' AND COALESCE(project_id, '') = '' AND LOWER(BTRIM(COALESCE(payload->>'projectName', ''))) = $3)`,
        [cleanId, cleanProjId, normName]
      );
      const scoped = projectMediaRows.map((r) => r.payload);
      const target = scoped.find((m) => m.id === cleanId);
      if (!target) return null;

      for (const m of scoped) {
        const sameProject = cleanProjId
          ? m.projectId === cleanProjId
          : !m.projectId && normName && (m.projectName || '').trim().toLowerCase() === normName;
        if (!sameProject && m.id !== cleanId) continue;
        const shouldBeCover = m.id === cleanId;
        if (Boolean(m.isProjectCover) !== shouldBeCover) {
          await this.upsertCentralMedia({
            ...m,
            isProjectCover: shouldBeCover,
            displayOrder: shouldBeCover ? 0 : m.displayOrder,
          });
        }
      }
      invalidateMediaCaches();
      return { ...target, isProjectCover: true, displayOrder: 0 };
    },

    async listBrokerProfiles(): Promise<BrokerProfile[]> {
      return brokersCache.getOrLoad(async () => {
        const rows = await safeQuery<{ payload: BrokerProfile }>(
          `SELECT payload FROM tlc_broker_profiles ORDER BY updated_at DESC`
        );
        return rows.map((r) => r.payload);
      });
    },

    async getBrokerProfilesForAccount(
      accountId: string,
      phoneDigits?: string
    ): Promise<AccountBrokerLookupResult> {
      const cleanAcc = (accountId || '').trim();
      const cleanPhone = (phoneDigits || '').replace(/\D/g, '').slice(-10);
      const validPhone = /^[6-9]\d{9}$/.test(cleanPhone) ? cleanPhone : '';
      if (!cleanAcc && !validPhone) {
        return { claimed: null, pendingClaim: null, phoneMatch: null };
      }
      const rows = await safeQuery<{ payload: BrokerProfile }>(
        `SELECT payload
         FROM tlc_broker_profiles
         WHERE ($1 <> '' AND (
                 payload->>'claimedByAccountId' = $1
              OR payload->'claimRequest'->>'accountId' = $1
         ))
            OR ($2 <> '' AND (
                 RIGHT(REGEXP_REPLACE(COALESCE(payload->>'phone', ''), '[^0-9]', '', 'g'), 10) = $2
              OR RIGHT(REGEXP_REPLACE(COALESCE(payload->>'whatsappPhone', ''), '[^0-9]', '', 'g'), 10) = $2
            ))
         ORDER BY updated_at DESC
         LIMIT 10`,
        [cleanAcc, validPhone]
      );
      const list = rows.map((r) => r.payload);
      const claimed = cleanAcc
        ? list.find((p) => p.claimedByAccountId === cleanAcc) ?? null
        : null;
      const pendingClaim = cleanAcc
        ? claimed ?? list.find((p) => p.claimRequest?.accountId === cleanAcc) ?? null
        : null;
      const phoneMatch = validPhone
        ? list.find(
            (p) =>
              (p.phone || '').replace(/\D/g, '').slice(-10) === validPhone ||
              (p.whatsappPhone || '').replace(/\D/g, '').slice(-10) === validPhone
          ) ?? null
        : null;
      return { claimed, pendingClaim, phoneMatch };
    },

    async queryBrokerProfiles(options: BrokerDirectoryQueryOptions = {}): Promise<{
      items: BrokerProfile[];
      total: number;
    }> {
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (options.accountIdForNonAdmin !== undefined) {
        params.push(options.accountIdForNonAdmin);
        conditions.push(`payload->>'claimedByAccountId' = $${params.length}`);
      }
      if (options.verificationStatus && options.verificationStatus !== 'All') {
        params.push(options.verificationStatus);
        conditions.push(`verification_status = $${params.length}`);
      }
      if (options.segment && options.segment !== 'All') {
        params.push(options.segment);
        conditions.push(`COALESCE(payload->'segments', '[]'::jsonb) ? $${params.length}`);
      }
      if (options.tier && options.tier !== 'All') {
        params.push(options.tier);
        conditions.push(`COALESCE(payload->>'betaPriorityTier', '') = $${params.length}`);
      }
      const q = (options.q || '').trim().toLowerCase();
      if (q) {
        const pattern = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
        params.push(pattern);
        const idx = params.length;
        conditions.push(
          `(LOWER(name) LIKE $${idx} ESCAPE '\\'
            OR LOWER(COALESCE(payload->>'company', '')) LIKE $${idx} ESCAPE '\\'
            OR COALESCE(payload->>'phone', '') LIKE $${idx} ESCAPE '\\'
            OR LOWER(COALESCE(payload->>'reraNumber', '')) LIKE $${idx} ESCAPE '\\'
            OR LOWER(COALESCE((payload->'workingLocations')::text, '')) LIKE $${idx} ESCAPE '\\')`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const hasLimit = Number.isFinite(options.limit) && Number(options.limit) > 0;
      const limit = hasLimit ? Math.min(500, Math.max(1, Math.trunc(Number(options.limit)))) : 500;
      const offset =
        Number.isFinite(options.offset) && Number(options.offset) > 0
          ? Math.trunc(Number(options.offset))
          : 0;

      params.push(limit, offset);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const rows = await safeQuery<{ payload: BrokerProfile; total_count: number | string }>(
        `SELECT payload, COUNT(*) OVER()::int AS total_count
         FROM tlc_broker_profiles
         ${whereSql}
         ORDER BY
           CASE
             WHEN COALESCE(payload->>'claimStatus', 'None') = 'Pending Review' THEN 0
             WHEN verification_status IN ('Verified', 'Pending Verification') THEN 1
             WHEN NULLIF(COALESCE(payload->>'claimedByAccountId', ''), '') IS NOT NULL THEN 2
             ELSE 3
           END ASC,
           updated_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      );

      let total = rows.length > 0 ? Number(rows[0].total_count) || rows.length : 0;
      if (rows.length === 0 && offset > 0) {
        const countRows = await safeQuery<{ total_count: number | string }>(
          `SELECT COUNT(*)::int AS total_count FROM tlc_broker_profiles ${whereSql}`,
          params.slice(0, params.length - 2)
        );
        total = Number(countRows[0]?.total_count) || 0;
      }

      return {
        items: rows.map((r) => r.payload),
        total,
      };
    },

    async getBrokerProfile(id: string): Promise<BrokerProfile | null> {
      const rows = await safeQuery<{ payload: BrokerProfile }>(
        `SELECT payload FROM tlc_broker_profiles WHERE id = $1 LIMIT 1`,
        [id]
      );
      return rows[0]?.payload ?? null;
    },

    async upsertBrokerProfile(profile: BrokerProfile): Promise<BrokerProfile> {
      await safeQuery(
        `INSERT INTO tlc_broker_profiles (id, name, directory_sheet, verification_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           name = EXCLUDED.name,
           directory_sheet = EXCLUDED.directory_sheet,
           verification_status = EXCLUDED.verification_status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [
          profile.id,
          profile.name,
          profile.directorySheet,
          profile.verificationStatus,
          JSON.stringify(profile),
        ]
      );
      invalidateBrokerCaches();
      return profile;
    },

    async bulkUpsertBrokerProfiles(profiles: BrokerProfile[]): Promise<number> {
      if (profiles.length === 0) return 0;
      const chunkSize = 200;
      let total = 0;
      for (let i = 0; i < profiles.length; i += chunkSize) {
        const chunk = profiles.slice(i, i + chunkSize);
        const nowIso = new Date().toISOString();
        await safeQuery(
          `INSERT INTO tlc_broker_profiles (id, name, directory_sheet, verification_status, payload, updated_at)
           SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[], $6::timestamptz[])
           ON CONFLICT (id)
           DO UPDATE SET
             name = CASE
               WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                 OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                 OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
               THEN tlc_broker_profiles.name
               ELSE EXCLUDED.name
             END,
             directory_sheet = CASE
               WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                 OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                 OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
               THEN tlc_broker_profiles.directory_sheet
               ELSE EXCLUDED.directory_sheet
             END,
             verification_status = CASE
               WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                 OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                 OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
               THEN tlc_broker_profiles.verification_status
               ELSE EXCLUDED.verification_status
             END,
             payload = CASE
               WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                 OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                 OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
                 OR COALESCE(tlc_broker_profiles.payload->>'accessStatus', 'Active') != 'Active'
                 OR COALESCE(tlc_broker_profiles.payload->>'contactSharingEnabled', 'false') = 'true'
               THEN tlc_broker_profiles.payload
               ELSE EXCLUDED.payload
             END,
             updated_at = NOW()`,
          [
            chunk.map((b) => b.id),
            chunk.map((b) => b.name),
            chunk.map((b) => b.directorySheet),
            chunk.map((b) => b.verificationStatus),
            chunk.map((b) => JSON.stringify(b)),
            chunk.map(() => nowIso),
          ]
        );
        total += chunk.length;
      }
      invalidateBrokerCaches();
      return total;
    },

    async reconcileMasterSheetBrokers(profiles: BrokerProfile[]): Promise<number> {
      if (profiles.length === 0) return 0;
      const p = requirePool();
      const client = await p.connect();
      try {
        await client.query('BEGIN');
        const chunkSize = 200;
        const nowIso = new Date().toISOString();
        for (let i = 0; i < profiles.length; i += chunkSize) {
          const chunk = profiles.slice(i, i + chunkSize);
          await client.query(
            `INSERT INTO tlc_broker_profiles (id, name, directory_sheet, verification_status, payload, updated_at)
             SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[], $6::timestamptz[])
             ON CONFLICT (id)
             DO UPDATE SET
               name = CASE
                 WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                   OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                   OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
                 THEN tlc_broker_profiles.name
                 ELSE EXCLUDED.name
               END,
               directory_sheet = CASE
                 WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                   OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                   OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
                 THEN tlc_broker_profiles.directory_sheet
                 ELSE EXCLUDED.directory_sheet
               END,
               verification_status = CASE
                 WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                   OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                   OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
                 THEN tlc_broker_profiles.verification_status
                 ELSE EXCLUDED.verification_status
               END,
               payload = CASE
                 WHEN tlc_broker_profiles.verification_status IN ('Verified', 'Pending Verification')
                   OR COALESCE(tlc_broker_profiles.payload->>'claimStatus', 'None') != 'None'
                   OR NULLIF(COALESCE(tlc_broker_profiles.payload->>'claimedByAccountId', ''), '') IS NOT NULL
                   OR COALESCE(tlc_broker_profiles.payload->>'accessStatus', 'Active') != 'Active'
                   OR COALESCE(tlc_broker_profiles.payload->>'contactSharingEnabled', 'false') = 'true'
                 THEN tlc_broker_profiles.payload
                 ELSE EXCLUDED.payload
               END,
               updated_at = NOW()`,
            [
              chunk.map((b) => b.id),
              chunk.map((b) => b.name),
              chunk.map((b) => b.directorySheet),
              chunk.map((b) => b.verificationStatus),
              chunk.map((b) => JSON.stringify(b)),
              chunk.map(() => nowIso),
            ]
          );
        }
        // Reconcile away stale unclaimed/unverified Master-Sheet duplicate rows not present in the canonical deduplicated set
        const activeIds = profiles.map((b) => b.id);
        await client.query(
          `DELETE FROM tlc_broker_profiles
           WHERE verification_status = 'Unclaimed'
             AND COALESCE(payload->>'claimStatus', 'None') IN ('None', 'Rejected')
             AND NULLIF(COALESCE(payload->>'claimedByAccountId', ''), '') IS NULL
             AND COALESCE(payload->>'dataSource', 'Master Sheet Snapshot') NOT IN ('Admin Added', 'Broker Registration')
             AND NOT (id = ANY($1::text[]))`,
          [activeIds]
        );
        await client.query('COMMIT');
        invalidateBrokerCaches();
        return profiles.length;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },

    async deleteBrokerProfile(id: string): Promise<boolean> {
      const p = requirePool();
      const result = await p.query(`DELETE FROM tlc_broker_profiles WHERE id = $1`, [id]);
      const deleted = (result.rowCount ?? 0) > 0;
      if (deleted) invalidateBrokerCaches();
      return deleted;
    },

    async listBrokerRequirements(): Promise<BrokerRequirement[]> {
      const rows = await safeQuery<{ payload: BrokerRequirement }>(
        `SELECT payload FROM tlc_broker_requirements ORDER BY updated_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async upsertBrokerRequirement(req: BrokerRequirement): Promise<BrokerRequirement> {
      await safeQuery(
        `INSERT INTO tlc_broker_requirements (id, status, payload, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [req.id, req.status, JSON.stringify(req)]
      );
      return req;
    },

    async listReverificationRequests(): Promise<ReverificationRequest[]> {
      const rows = await safeQuery<{ payload: ReverificationRequest }>(
        `SELECT payload FROM tlc_reverification_requests ORDER BY created_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async createReverificationRequest(req: ReverificationRequest): Promise<ReverificationRequest> {
      await safeQuery(
        `INSERT INTO tlc_reverification_requests (id, property_id, status, payload, created_at)
         VALUES ($1, $2, $3, $4::jsonb, NOW())`,
        [req.id, req.propertyId, req.status, JSON.stringify(req)]
      );
      adminStatsCache.invalidate();
      return req;
    },

    async resolveReverificationRequestsForProperty(propertyId: string, resolvedBy: string) {
      const all = await this.listReverificationRequests();
      const nowIso = new Date().toISOString();
      let changed = false;
      for (const req of all) {
        if (req.propertyId === propertyId && req.status === 'Requested') {
          const updated: ReverificationRequest = {
            ...req,
            status: 'Completed',
            completedAt: nowIso.slice(0, 10),
            completedBy: resolvedBy,
          };
          await safeQuery(
            `UPDATE tlc_reverification_requests
             SET status = $2, payload = $3::jsonb
             WHERE id = $1`,
            [req.id, updated.status, JSON.stringify(updated)]
          );
          changed = true;
        }
      }
      if (changed) adminStatsCache.invalidate();
    },

    async listEnquiries(): Promise<PropertyEnquiry[]> {
      const rows = await safeQuery<{ payload: PropertyEnquiry }>(
        `SELECT payload FROM tlc_enquiries ORDER BY created_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async getEnquiryById(id: string): Promise<PropertyEnquiry | null> {
      const rows = await safeQuery<{ payload: PropertyEnquiry }>(
        `SELECT payload FROM tlc_enquiries WHERE id = $1 LIMIT 1`,
        [id]
      );
      return rows[0]?.payload ?? null;
    },

    async createEnquiry(enquiry: PropertyEnquiry): Promise<PropertyEnquiry> {
      const args = [enquiry.id, enquiry.propertyId || enquiry.projectId || 'GENERAL', enquiry.requesterId, enquiry.status, JSON.stringify(enquiry)];
      if (!enquiry.retryFingerprint) {
        await safeQuery(`INSERT INTO tlc_enquiries (id, property_id, requester_id, status, payload, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())`, args);
        adminStatsCache.invalidate();
        return enquiry;
      }
      // PostgreSQL primary key serializes concurrent retries without a migration.
      const inserted = await safeQuery<{payload: PropertyEnquiry}>(
        `INSERT INTO tlc_enquiries (id, property_id, requester_id, status, payload, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW()) ON CONFLICT (id) DO NOTHING RETURNING payload`, args);
      if (inserted[0]) {
        adminStatsCache.invalidate();
        return inserted[0].payload;
      }
      // Separate statement observes the committed winner under normal read-committed isolation.
      const existing = await safeQuery<{payload: PropertyEnquiry}>(`SELECT payload FROM tlc_enquiries WHERE id = $1 AND requester_id = $2`, [enquiry.id, enquiry.requesterId]);
      if (!existing[0] || !sameEnquiryReplay(existing[0].payload, enquiry)) throw new EnquiryRetryConflict();
      return existing[0].payload;
    },

    async enquiryFollowUps(id, actor, input) {
      if (!canManageFollowUps(actor)) return null;
      const change = input === undefined ? undefined : parseFollowUp(input);
      if (change === null) throw Error('Invalid follow-up');
      const client = await requirePool().connect();
      try {
        await client.query('BEGIN');
        const profiles = await client.query<{email:string;role:string;status:string}>(
          'SELECT email, role, status FROM tlc_user_profiles WHERE user_id=$1 FOR SHARE',[actor.id]);
        const profile=profiles.rows[0];
        if(profiles.rowCount!==1 || !profile || profile.status!=='Active' ||
           profile.email.trim().toLowerCase()!==actor.email.trim().toLowerCase() ||
           resolveAuthoritativeRole(profile.role,actor.email)!==actor.role) {
          await client.query('ROLLBACK'); return null;
        }
        const result=await client.query<{payload:PropertyEnquiry}>(
          "SELECT payload FROM tlc_enquiries WHERE id=$1 AND jsonb_typeof(payload)='object' AND payload->>'id'=$1 FOR UPDATE",[id]);
        if(result.rowCount!==1){await client.query('ROLLBACK');return null;}
        const history=followUpHistory(result.rows[0].payload);
        const next=change?appendFollowUp(history,change,actor.id,new Date().toISOString()):history;
        if(next!==history) await client.query("UPDATE tlc_enquiries SET payload=jsonb_set(payload,'{tlcFollowUps}',$2::jsonb,true) WHERE id=$1",[id,JSON.stringify(next)]);
        await client.query('COMMIT'); return next;
      } catch(err) {await client.query('ROLLBACK').catch(()=>{});throw err;}
      finally {client.release();}
    },

    async updateEnquiryStatus(id: string, status: EnquiryStatus, actor: AuthenticatedPrincipal): Promise<PropertyEnquiry | null> {
      if (!isEnquiryStatus(status)) throw new InvalidEnquiryStatusError();
      if (!canUpdateEnquiryStatus(actor)) return null;
      const client = await requirePool().connect();
      try {
        await client.query('BEGIN');
        // Serialize against persisted role/status changes. No metadata fallback
        // is accepted for a privileged mutation. Ownership is checked on the
        // current row in the UPDATE itself, not on an earlier list snapshot.
        const profiles = await client.query<{email:string; role:string; status:string}>(
          'SELECT email, role, status FROM tlc_user_profiles WHERE user_id=$1 FOR SHARE',
          [actor.id]
        );
        const profile = profiles.rows[0];
        if (profiles.rowCount !== 1 || !profile || profile.status !== 'Active' ||
            profile.email.trim().toLowerCase() !== actor.email.trim().toLowerCase() ||
            resolveAuthoritativeRole(profile.role, actor.email) !== actor.role) {
          await client.query('ROLLBACK');
          return null;
        }
        const result = await client.query<{payload:PropertyEnquiry}>(
          `UPDATE tlc_enquiries
           SET status = $2,
               payload = jsonb_set(jsonb_set(payload, '{status}', to_jsonb($2::text), true),
                                  '{updatedAt}', to_jsonb($3::text), true)
           WHERE id = $1 AND jsonb_typeof(payload) = 'object'
             AND payload->>'id' = $1
             AND ($4::boolean OR payload->>'ownerAccountId' = $5)
           RETURNING payload`,
          [id, status, new Date().toISOString().slice(0, 10), isStaffRole(actor.role), actor.id]
        );
        if (result.rowCount !== 1) { await client.query('ROLLBACK'); return null; }
        await client.query('COMMIT');
        adminStatsCache.invalidate();
        return result.rows[0].payload;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },

    async getLatestMasterSheetSync() {
      if (!pool) {
        return {
          lastSyncAt: null,
          lastSyncStatus: 'Not Configured',
          lastSyncActor: null,
          lastSyncSummary: null,
          lastDryRunAt: null,
          lastDryRunSummary: null,
        };
      }
      try {
        const [syncRows, dryRunRows] = await Promise.all([
          safeQuery<{
            actor_email: string;
            metadata: Record<string, unknown> | null;
            created_at: string;
          }>(
            `SELECT actor_email, metadata, created_at
             FROM tlc_audit_logs
             WHERE action IN ('SYNC_AUTHORIZED_MASTER_SHEET', 'SYNC_MASTER_SHEET_PROJECTS')
             ORDER BY created_at DESC
             LIMIT 1`
          ),
          safeQuery<{
            metadata: Record<string, unknown> | null;
            created_at: string;
          }>(
            `SELECT metadata, created_at
             FROM tlc_audit_logs
             WHERE action = 'MASTER_SHEET_DRY_RUN'
             ORDER BY created_at DESC
             LIMIT 1`
          ),
        ]);
        const lastSync = syncRows[0];
        const lastDry = dryRunRows[0];
        return {
          lastSyncAt: lastSync ? new Date(lastSync.created_at).toISOString() : null,
          lastSyncStatus: lastSync ? 'Synced' : 'Never Run',
          lastSyncActor: lastSync?.actor_email ?? null,
          lastSyncSummary: lastSync?.metadata ?? null,
          lastDryRunAt: lastDry ? new Date(lastDry.created_at).toISOString() : null,
          lastDryRunSummary: lastDry?.metadata ?? null,
        };
      } catch {
        return {
          lastSyncAt: null,
          lastSyncStatus: 'Unknown',
          lastSyncActor: null,
          lastSyncSummary: null,
          lastDryRunAt: null,
          lastDryRunSummary: null,
        };
      }
    },

    async getIncompleteInventoryState() {
      if (!pool) {
        return {
          syncedAt: null,
          incompleteRecords: [] as IncompleteInventoryRecord[],
          duplicateRecords: [] as DuplicateLogRecord[],
          resolvedCount: 0,
        };
      }
      try {
        const queueRows = await safeQuery<{
          metadata: {
            syncedAt?: string;
            incompleteRecords?: IncompleteInventoryRecord[];
            duplicateRecords?: DuplicateLogRecord[];
          } | null;
          created_at: string;
        }>(
          `SELECT metadata, created_at
           FROM tlc_audit_logs
           WHERE action = 'MASTER_SHEET_INCOMPLETE_QUEUE'
           ORDER BY created_at DESC
           LIMIT 1`
        );
        const latest = queueRows[0];
        if (!latest || !latest.metadata) {
          return {
            syncedAt: null,
            incompleteRecords: [] as IncompleteInventoryRecord[],
            duplicateRecords: [] as DuplicateLogRecord[],
            resolvedCount: 0,
          };
        }

        const warmProperties = propertiesCache.peek();
        const [resolvedRows, existingCodeRows] = await Promise.all([
          safeQuery<{ resource_id: string }>(
            `SELECT resource_id
             FROM tlc_audit_logs
             WHERE action IN ('RESOLVE_INCOMPLETE_PROPERTY', 'DISMISS_INCOMPLETE_PROPERTY')
               AND created_at >= $1`,
            [latest.created_at]
          ),
          warmProperties
            ? Promise.resolve(warmProperties.map((p) => ({ property_code: p.propertyCode })))
            : safeQuery<{ property_code: string }>(`SELECT property_code FROM tlc_properties`),
        ]);

        const resolvedIds = new Set(resolvedRows.map((r) => String(r.resource_id || '').trim()).filter(Boolean));
        const existingCodes = new Set(
          existingCodeRows.map((r) => String(r.property_code || '').trim().toLowerCase()).filter(Boolean)
        );
        const rawIncomplete = Array.isArray(latest.metadata.incompleteRecords)
          ? latest.metadata.incompleteRecords
          : [];
        const activeIncomplete = rawIncomplete.filter(
          (rec) =>
            !resolvedIds.has(rec.tempId) &&
            !(rec.propertyCode && existingCodes.has(rec.propertyCode.trim().toLowerCase()))
        );
        const duplicateRecords = Array.isArray(latest.metadata.duplicateRecords)
          ? latest.metadata.duplicateRecords
          : [];

        return {
          syncedAt: latest.metadata.syncedAt || new Date(latest.created_at).toISOString(),
          incompleteRecords: activeIncomplete,
          duplicateRecords,
          resolvedCount: Math.max(0, rawIncomplete.length - activeIncomplete.length),
        };
      } catch {
        return {
          syncedAt: null,
          incompleteRecords: [] as IncompleteInventoryRecord[],
          duplicateRecords: [] as DuplicateLogRecord[],
          resolvedCount: 0,
        };
      }
    },

    async getAdminDashboardStats() {
      return adminStatsCache.getOrLoad(async () => {
        const [propStats, projStats, acctStats, brokerStats, enqStats, revStats, incompleteState] =
          await Promise.all([
            safeQuery<{
              total: string;
              published: string;
              verified_unpublished: string;
              reverification: string;
              source_missing: string;
              closed: string;
            }>(
              `SELECT
                 COUNT(*)::text AS total,
                 COUNT(*) FILTER (
                   WHERE verification_status = 'Verified'
                     AND COALESCE(payload->>'portfolio', '') = 'Commercial'
                     AND COALESCE(payload->>'tab', '') IN ('Off Lease', 'Off Out', 'Shop Lease', 'Shop Out', 'Pre - Leased')
                     AND COALESCE(payload->>'approvalStatus', '') = 'Approved'
                     AND availability_status IN ('Available', 'Under Negotiation', 'On Hold', 'Token Received')
                     AND COALESCE(payload->>'archiveStatus', 'Active') != 'Archived'
                     AND COALESCE((payload->>'sourceMissingFromMasterSheet')::boolean, false) = false
                     AND property_code !~* '^TEST[-_\\s]'
                     AND COALESCE(payload->>'projectName', '') !~* '^\\s*TEST\\s+SAMPLE\\y'
                     AND COALESCE(payload->>'remarks', '') !~* '(DUMMY\\s+TEST\\s+LISTING|SAFE\\s+TO\\s+DELETE)'
                     AND COALESCE(TRIM(payload->>'projectName'), '') != ''
                     AND COALESCE(TRIM(payload->>'location'), '') != ''
                     AND (
                       COALESCE((payload->>'carpetAreaSqFt')::numeric, 0) > 0
                       OR COALESCE((payload->>'builtUpAreaSqFt')::numeric, 0) > 0
                       OR COALESCE((payload->>'saleableAreaSqFt')::numeric, 0) > 0
                     )
                     AND COALESCE((payload->>'priceOrRent')::numeric, 0) > 0
                 )::text AS published,
                 COUNT(*) FILTER (
                   WHERE verification_status = 'Verified'
                     AND COALESCE(payload->>'archiveStatus', 'Active') != 'Archived'
                     AND availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
                     AND property_code !~* '^TEST[-_\\s]'
                     AND COALESCE(payload->>'projectName', '') !~* '^\\s*TEST\\s+SAMPLE\\y'
                     AND COALESCE(payload->>'remarks', '') !~* '(DUMMY\\s+TEST\\s+LISTING|SAFE\\s+TO\\s+DELETE)'
                     AND NOT (
                       COALESCE(payload->>'approvalStatus', '') = 'Approved'
                       AND availability_status IN ('Available', 'Under Negotiation', 'On Hold', 'Token Received')
                       AND COALESCE((payload->>'sourceMissingFromMasterSheet')::boolean, false) = false
                     )
                 )::text AS verified_unpublished,
                 COUNT(*) FILTER (
                   WHERE verification_status != 'Verified'
                     AND availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
                     AND COALESCE(payload->>'archiveStatus', 'Active') != 'Archived'
                     AND COALESCE((payload->>'sourceMissingFromMasterSheet')::boolean, false) = false
                     AND property_code !~* '^TEST[-_\\s]'
                     AND COALESCE(payload->>'projectName', '') !~* '^\\s*TEST\\s+SAMPLE\\y'
                     AND COALESCE(payload->>'remarks', '') !~* '(DUMMY\\s+TEST\\s+LISTING|SAFE\\s+TO\\s+DELETE)'
                 )::text AS reverification,
                 COUNT(*) FILTER (
                   WHERE COALESCE((payload->>'sourceMissingFromMasterSheet')::boolean, false) = true
                     AND COALESCE(payload->>'archiveStatus', 'Active') != 'Archived'
                     AND availability_status NOT IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
                 )::text AS source_missing,
                 COUNT(*) FILTER (
                   WHERE availability_status IN ('Sold', 'Leased', 'Withdrawn', 'Not Available')
                      OR COALESCE(payload->>'archiveStatus', 'Active') = 'Archived'
                 )::text AS closed
               FROM tlc_properties`
            ),
            safeQuery<{
              total: string;
              commercial: string;
              residential: string;
            }>(
              `SELECT
                 COUNT(*)::text AS total,
                 COUNT(*) FILTER (WHERE COALESCE(payload->>'division', 'Commercial') = 'Commercial')::text AS commercial,
                 COUNT(*) FILTER (WHERE payload->>'division' = 'Residential')::text AS residential
               FROM tlc_projects`
            ),
            safeQuery<{
              total: string;
              active: string;
              pending: string;
              suspended: string;
              brokers: string;
              owners: string;
              clients: string;
            }>(
              `SELECT
                 COUNT(*)::text AS total,
                 COUNT(*) FILTER (WHERE status = 'Active')::text AS active,
                 COUNT(*) FILTER (WHERE status = 'Pending Approval')::text AS pending,
                 COUNT(*) FILTER (WHERE status = 'Suspended')::text AS suspended,
                 COUNT(*) FILTER (WHERE LOWER(role) = 'broker')::text AS brokers,
                 COUNT(*) FILTER (WHERE LOWER(role) IN ('property owner', 'owner', 'developer'))::text AS owners,
                 COUNT(*) FILTER (WHERE LOWER(role) IN ('client', 'tenant', 'buyer'))::text AS clients
               FROM tlc_user_profiles`
            ),
            safeQuery<{ total: string }>(`SELECT COUNT(*)::text AS total FROM tlc_broker_profiles`),
            safeQuery<{
              total: string;
              open: string;
            }>(
              `SELECT
                 COUNT(*)::text AS total,
                 COUNT(*) FILTER (WHERE status != 'Closed')::text AS open
               FROM tlc_enquiries`
            ),
            safeQuery<{ open: string }>(
              `SELECT COUNT(*) FILTER (WHERE status = 'Requested')::text AS open
               FROM tlc_reverification_requests`
            ),
            this.getIncompleteInventoryState(),
          ]);

        const p = propStats[0] || {
          total: '0',
          published: '0',
          verified_unpublished: '0',
          reverification: '0',
          source_missing: '0',
          closed: '0',
        };
        const prj = projStats[0] || { total: '0', commercial: '0', residential: '0' };
        const acc = acctStats[0] || {
          total: '0',
          active: '0',
          pending: '0',
          suspended: '0',
          brokers: '0',
          owners: '0',
          clients: '0',
        };
        const brk = brokerStats[0] || { total: '0' };
        const enq = enqStats[0] || { total: '0', open: '0' };
        const rev = revStats[0] || { open: '0' };
        const publishedCount = Number(p.published) || 0;

        return {
          propertiesTotal: Number(p.total) || 0,
          propertiesPublished: publishedCount,
          propertiesVerifiedUnpublished: Number(p.verified_unpublished) || 0,
          propertiesConfirmedAvailable: publishedCount,
          propertiesReverification: Number(p.reverification) || 0,
          propertiesSourceMissing: Number(p.source_missing) || 0,
          propertiesClosedOrArchived: Number(p.closed) || 0,
          incompleteInventoryCount: incompleteState.incompleteRecords.length,
          projectsTotal: Number(prj.total) || 0,
          projectsCommercial: Number(prj.commercial) || 0,
          projectsResidential: Number(prj.residential) || 0,
          brokersDirectoryTotal: Number(brk.total) || 0,
          registeredBrokersCount: Number(acc.brokers) || 0,
          registeredOwnersCount: Number(acc.owners) || 0,
          registeredClientsCount: Number(acc.clients) || 0,
          accountsTotal: Number(acc.total) || 0,
          accountsActive: Number(acc.active) || 0,
          accountsPendingApproval: Number(acc.pending) || 0,
          accountsSuspended: Number(acc.suspended) || 0,
          enquiriesTotal: Number(enq.total) || 0,
          enquiriesOpen: Number(enq.open) || 0,
          reverificationRequestsOpen: Number(rev.open) || 0,
        };
      });
    },

    async recordAuditLog(entry: AuditLogEntry): Promise<void> {
      if (!pool) return;
      try {
        await safeQuery(
          `INSERT INTO tlc_audit_logs (actor_id, actor_email, actor_role, action, resource_type, resource_id, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())`,
          [
            entry.actorId,
            entry.actorEmail,
            entry.actorRole,
            entry.action,
            entry.resourceType,
            entry.resourceId,
            JSON.stringify(entry.metadata ?? {}),
          ]
        );
      } catch {
        // Audit log failures should not crash non-critical reads if audit table is pending provisioning
      }
    },

    async close(): Promise<void> {
      if (pool) {
        await pool.end();
      }
    },
  };
}

/**
 * Scoped single-account/phone broker lookup that uses indexed/filtered SQL in
 * production (`getBrokerProfilesForAccount`) and falls back gracefully to
 * `listBrokerProfiles()` for lightweight in-memory test doubles.
 */
export async function resolveAccountBrokerProfiles(
  db: Partial<Pick<TlcDataRepository, 'getBrokerProfilesForAccount' | 'listBrokerProfiles'>>,
  accountId: string,
  phoneDigits?: string
): Promise<AccountBrokerLookupResult> {
  if (typeof db.getBrokerProfilesForAccount === 'function') {
    return db.getBrokerProfilesForAccount(accountId, phoneDigits);
  }
  const profiles =
    typeof db.listBrokerProfiles === 'function'
      ? await db.listBrokerProfiles().catch(() => [] as BrokerProfile[])
      : [];
  const cleanAcc = (accountId || '').trim();
  const cleanPhone = (phoneDigits || '').replace(/\D/g, '').slice(-10);
  const validPhone = /^[6-9]\d{9}$/.test(cleanPhone) ? cleanPhone : '';
  const claimed = cleanAcc
    ? profiles.find((p) => p.claimedByAccountId === cleanAcc) ?? null
    : null;
  const pendingClaim = cleanAcc
    ? claimed ?? profiles.find((p) => p.claimRequest?.accountId === cleanAcc) ?? null
    : null;
  const phoneMatch = validPhone
    ? profiles.find(
        (p) =>
          (p.phone || '').replace(/\D/g, '').slice(-10) === validPhone ||
          (p.whatsappPhone || '').replace(/\D/g, '').slice(-10) === validPhone
      ) ?? null
    : null;
  return { claimed, pendingClaim, phoneMatch };
}

/**
 * Scoped property lookup for a single submitter account, preferring SQL
 * `WHERE payload->>'submittedById' = $1` when available.
 */
export async function resolveSubmitterProperties(
  db: Partial<Pick<TlcDataRepository, 'listPropertiesBySubmitter' | 'listProperties'>>,
  submitterId: string
): Promise<PropertyItem[]> {
  const cleanId = (submitterId || '').trim();
  if (!cleanId) return [];
  if (typeof db.listPropertiesBySubmitter === 'function') {
    return db.listPropertiesBySubmitter(cleanId);
  }
  if (typeof db.listProperties === 'function') {
    const all = await db.listProperties();
    return all.filter((p) => p.submittedById === cleanId);
  }
  return [];
}

