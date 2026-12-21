import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DeveloperProfile,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
  type PuneMicroMarket,
  type UserAccount,
} from '../src/types/tlc';
import { createTlcApiApp, type TlcServerDeps } from '../server/app';
import type { ProjectCleanupAuditEntry, ProjectCleanupRecord } from '../server/projectCleanup';
import type { ProjectCleanupRepository } from '../server/projectCleanupRoute';
import type {
  ProjectFieldAuditEntry,
  ProjectMergePreparationPlan,
} from '../server/projectDirectoryV1';
import {
  buildEnrichedAdminProjectRows,
  computeProjectWorkspaceCounts,
  detectProtectedIdentityChanges,
  evaluateProjectCompletenessPreview,
  filterAdminProjectRows,
  findClientDuplicateWarnings,
  getProjectWorkspaceCapabilities,
} from '../src/utils/projectManagementWorkspace';
import {
  buildProjectEditorStorageKey,
  clearProjectEditorAutosave,
  hasAutosaveDraftDiff,
  loadProjectEditorAutosave,
  saveProjectEditorAutosave,
  type ProjectEditorFormValues,
} from '../src/utils/projectEditorAutosave';
import { ProjectFiveStepEditor } from '../src/components/ProjectFiveStepEditor';
import {
  ProjectAuditHistoryModal,
  ProjectDataQualitySidePanel,
  ProjectDuplicateCompareModal,
  ProjectSafeDeleteDraftModal,
} from '../src/components/ProjectGovernanceSidePanels';
import { TlcProvider } from '../src/store/useTlcStore';
import { AdminProjectManagementWorkspace } from '../src/components/AdminProjectManagementWorkspace';

const PUBLISHED_PROJECT: DirectoryProject = {
  id: 'tlc-prj-panchshil-business-bay',
  canonicalSlug: 'panchshil-business-bay-yerwada',
  officialName: 'Panchshil Business Bay',
  alternateName: 'Business Bay Pune',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Yerwada',
  reraNumber: 'P52100044110',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Ready to Move',
  expectedPossession: 'Immediate',
  areaRange: '2,500 – 45,000 sq.ft.',
  priceRange: '₹95 – ₹115 / sq.ft.',
  configurationsSummary: 'Grade A Commercial Towers',
  developerStockStatus: 'Available',
  publicationState: 'Published',
  provenance: 'directory',
  authorizedAccountIds: ['actor-developer-assigned'],
};

const UNDER_REVIEW_PROJECT: DirectoryProject = {
  id: 'TLC-PRJ-DRAFT-UNDER-REV',
  officialName: 'Kharadi Horizon Commerce',
  developerId: 'dev-horizon',
  developerName: 'Horizon Commercials',
  division: 'Commercial',
  category: 'Commercial',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100055990',
  verificationStatus: 'Needs Review',
  constructionStatus: 'Under Construction',
  expectedPossession: 'Dec 2027',
  publicationState: 'Under Review',
  provenance: 'directory',
};

const FLAGGED_DUP_PROJECT: DirectoryProject = {
  id: 'TLC-PRJ-DRAFT-DUP-FLAG',
  officialName: 'Panchshil Business Bay',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  zone: 'East Pune',
  locality: 'Yerwada',
  reraNumber: 'P52100044110',
  verificationStatus: 'Portal Listed',
  constructionStatus: 'Ready to Move',
  publicationState: 'Draft',
  dataQualityFlagged: true,
  dataQualityIssueType: 'Duplicate Project Entry',
  dataQualityNote: 'Matches canonical Panchshil Business Bay RERA ID.',
  provenance: 'directory',
};

const ARCHIVED_PROJECT: DirectoryProject = {
  id: 'tlc-prj-archived-baner',
  officialName: 'Legacy Commerce Baner',
  developerId: 'dev-legacy',
  developerName: 'Legacy Builders',
  division: 'Commercial',
  category: 'Commercial',
  zone: 'West Pune',
  locality: 'Baner',
  reraNumber: 'P52100010001',
  verificationStatus: 'Portal Listed',
  constructionStatus: 'Completed',
  publicationState: 'Archived',
  provenance: 'directory',
};

const EMPTY_DELETABLE_DRAFT: DirectoryProject = {
  id: 'TLC-PRJ-DRAFT-EMPTY-1',
  officialName: 'Disposable Test Plaza',
  developerId: 'dev-test',
  developerName: 'Test Commercial',
  division: 'Commercial',
  category: 'Commercial',
  zone: 'West Pune',
  locality: 'Wakad',
  reraNumber: '',
  verificationStatus: 'Portal Listed',
  constructionStatus: 'New Launch',
  publicationState: 'Draft',
  provenance: 'directory',
};

const LINKED_UNIT: PropertyItem = {
  id: 'prop-bb-101',
  propertyCode: 'TLC-BB-101',
  dateAdded: '2026-12-20',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: PUBLISHED_PROJECT.id,
  projectName: PUBLISHED_PROJECT.officialName,
  location: PUBLISHED_PROJECT.locality,
  towerName: 'Tower A',
  unitNumber: '101',
  floor: '1st Floor',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_LEASE,
  carpetAreaSqFt: 3200,
  builtUpAreaSqFt: 4100,
  priceMode: 'public',
  priceOrRent: 320000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 320000,
  deposit: 1200000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.WARM_SHELL,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'TLC Admin',
  ownerName: 'CONFIDENTIAL_OWNER',
  ownerPhone: '9822000001',
  source: 'Direct Owner',
  remarks: '',
  images: [],
  submittedById: 'actor-super-admin',
  submittedByName: 'Super Admin',
  submittedByRole: UserRole.SUPER_ADMIN,
  lastUpdated: '2026-12-20',
  approvalStatus: 'Approved',
};

const APPROVED_PHOTO: PropertyMediaItem = {
  id: 'cm-bb-1',
  url: 'https://example.invalid/bb-cover.jpg',
  category: 'Building Elevation',
  scope: 'PROJECT',
  projectId: PUBLISHED_PROJECT.id,
  projectName: PUBLISHED_PROJECT.officialName,
  isCover: true,
  isProjectCover: true,
  approvedForPublic: true,
  approvalStatus: 'Approved',
  watermarked: true,
  uploadedBy: 'TLC Ops',
  addedAt: '2026-12-20',
};

async function startCycle2Server() {
  const prevAuthEnv = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';

  const projects = new Map<string, DirectoryProject>(
    [
      PUBLISHED_PROJECT,
      UNDER_REVIEW_PROJECT,
      FLAGGED_DUP_PROJECT,
      ARCHIVED_PROJECT,
      EMPTY_DELETABLE_DRAFT,
    ].map((p) => [p.id, structuredClone(p)])
  );
  const properties: PropertyItem[] = [structuredClone(LINKED_UNIT)];
  const media = new Map<string, PropertyMediaItem>([[APPROVED_PHOTO.id, structuredClone(APPROVED_PHOTO)]]);
  const contactsByProject = new Map<string, Array<{ name: string; role: string; phone: string }>>([
    [PUBLISHED_PROJECT.id, [{ name: 'Panchshil Leasing', role: 'Sales', phone: '9822099988' }]],
  ]);
  const fieldAuditLog: ProjectFieldAuditEntry[] = [];
  const governanceAuditLog: ProjectCleanupAuditEntry[] = [];
  const mergePlans: ProjectMergePreparationPlan[] = [];

  const cleanupRepo: ProjectCleanupRepository = {
    mutationsEnabled: true,
    async getProjectForCleanup(projectId: string): Promise<ProjectCleanupRecord | null> {
      const p = projects.get(projectId);
      if (!p) return null;
      return {
        id: p.id,
        officialName: p.officialName,
        division: p.division,
        publicationState: p.publicationState ?? 'Published',
        provenance: p.provenance ?? 'directory',
        archiveReason: p.archiveReason,
        linkedPropertyCount: properties.filter((u) => u.projectId === p.id).length,
      };
    },
    async saveProjectGovernance(project: ProjectCleanupRecord, audit: ProjectCleanupAuditEntry) {
      const existing = projects.get(project.id);
      if (!existing) throw new Error('Not found');
      projects.set(project.id, {
        ...existing,
        publicationState: project.publicationState,
        archiveReason: project.archiveReason,
      });
      governanceAuditLog.unshift({ ...audit, id: governanceAuditLog.length + 1 });
    },
    async listProjectGovernanceAudit(projectId?: string, limit = 50) {
      return governanceAuditLog.filter((e) => !projectId || e.projectId === projectId).slice(0, limit);
    },
  };

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    projectCleanupRepo: cleanupRepo,
    authService: {
      verifyAccessToken: async (token: string) => {
        const actors: Record<string, { id: string; email: string; name: string; role: UserRole; status: 'Active' | 'Suspended'; tokenVerified: boolean }> = {
          'super-token': { id: 'actor-super', email: 'super@example.invalid', name: 'Super Admin', role: UserRole.SUPER_ADMIN, status: 'Active', tokenVerified: true },
          'manager-token': { id: 'actor-manager', email: 'manager@example.invalid', name: 'Commercial Manager', role: UserRole.COMMERCIAL_MANAGER, status: 'Active', tokenVerified: true },
          'sales-token': { id: 'actor-sales', email: 'sales@example.invalid', name: 'Sales Exec', role: UserRole.SALES_EXECUTIVE, status: 'Active', tokenVerified: true },
          'readonly-token': { id: 'actor-readonly', email: 'ro@example.invalid', name: 'Read Only Staff', role: UserRole.READ_ONLY, status: 'Active', tokenVerified: true },
          'dev-assigned-token': { id: 'actor-developer-assigned', email: 'dev1@example.invalid', name: 'Assigned Dev', role: UserRole.DEVELOPER, status: 'Active', tokenVerified: true },
          'dev-other-token': { id: 'actor-developer-other', email: 'dev2@example.invalid', name: 'Unassigned Dev', role: UserRole.DEVELOPER, status: 'Active', tokenVerified: true },
          'broker-token': { id: 'actor-broker', email: 'broker@example.invalid', name: 'Broker', role: UserRole.BROKER, status: 'Active', tokenVerified: true },
        };
        return actors[token] ?? null;
      },
    },
    db: {
      isConfigured: () => true,
      listProjects: async () => [...projects.values()].map((p) => structuredClone(p)),
      listProperties: async () => properties.map((p) => structuredClone(p)),
      listCentralMedia: async () => [...media.values()].map((m) => structuredClone(m)),
      upsertCentralMedia: async (item: PropertyMediaItem) => {
        media.set(item.id, structuredClone(item));
        return structuredClone(item);
      },
      setProjectCoverMedia: async (mediaId: string) => media.get(mediaId) ?? null,
      listEnquiries: async () => [],
      listPrivateProjectContactRows: async (ids: readonly string[]) =>
        ids
          .filter((id) => contactsByProject.has(id))
          .map((id) => ({
            project_id: id,
            source_name: projects.get(id)?.officialName ?? '',
            source_locality: projects.get(id)?.locality ?? '',
            contacts: contactsByProject.get(id) ?? [],
          })),
      privateContacts: async (project: DirectoryProject) => ({
        revision: 1,
        contacts: contactsByProject.get(project.id) ?? [],
      }),
      applyProjectEdits: async (rows: DirectoryProject[]) => rows,
      createProjectDraft: async (draft: DirectoryProject) => {
        if (projects.has(draft.id)) return false;
        projects.set(draft.id, structuredClone(draft));
        return true;
      },
      saveProjectEdit: async (project: DirectoryProject, changes: Partial<DirectoryProject>) => {
        const cur = projects.get(project.id);
        if (!cur) throw new Error('Not found');
        if (project.id.startsWith('TLC-PRJ-DRAFT-')) {
          const curState = cur.publicationState ?? 'Draft';
          if (!['Draft', 'Returned for Correction'].includes(curState)) {
            throw new Error('Only private drafts in Draft or Returned for Correction state can be edited.');
          }
          const updated: DirectoryProject = {
            ...cur,
            ...changes,
            publicationState: 'Draft',
            returnReason: undefined,
          };
          projects.set(project.id, updated);
          return updated;
        }
        const updated: DirectoryProject = { ...cur, ...changes };
        projects.set(project.id, updated);
        return changes;
      },
      saveProjectGovernanceFields: async (project: DirectoryProject, patch: Record<string, unknown>) => {
        const cur = projects.get(project.id);
        if (!cur) return null;
        const updated = { ...cur, ...patch } as DirectoryProject;
        projects.set(project.id, updated);
        return structuredClone(updated);
      },
      deleteEmptyProjectDraft: async (projectId: string) => {
        if (!projectId.startsWith('TLC-PRJ-DRAFT-')) return false;
        return projects.delete(projectId);
      },
      transitionProjectDraft: async (id: string, expected: string, event: any) => {
        const cur = projects.get(id) as any;
        if (!cur || !id.startsWith('TLC-PRJ-DRAFT-')) return false;
        if ((cur.publicationState ?? 'Draft') !== expected) return false;
        cur.publicationState = event.to;
        cur.publicationHistory = [...(cur.publicationHistory ?? []), event];
        if (event.to === 'Returned for Correction') cur.returnReason = event.reason;
        else delete cur.returnReason;
        if (event.to === 'Published') cur.identityLocked = true;
        return true;
      },
      transitionProjectPublicationState: async (id: string, expected: string, event: any) => {
        const cur = projects.get(id) as any;
        if (!cur) return false;
        const curState = cur.publicationState ?? (id.startsWith('TLC-PRJ-DRAFT-') ? 'Draft' : 'Published');
        if (curState !== expected) return false;
        cur.publicationState = event.to;
        cur.publicationHistory = [...(cur.publicationHistory ?? []), event];
        if (event.to === 'Returned for Correction') cur.returnReason = event.reason;
        else delete cur.returnReason;
        if (event.to === 'Published') cur.identityLocked = true;
        return true;
      },
      recordProjectFieldAudit: async (entry: ProjectFieldAuditEntry) => {
        const saved = { ...entry, id: fieldAuditLog.length + 1 };
        fieldAuditLog.unshift(saved);
        return saved;
      },
      listProjectFieldAudit: async (projectId?: string, limit = 50) =>
        fieldAuditLog.filter((e) => !projectId || e.projectId === projectId).slice(0, limit),
      saveProjectMergePreparation: async (plan: ProjectMergePreparationPlan) => {
        mergePlans.unshift(structuredClone(plan));
        return plan;
      },
      listProjectMergePreparations: async (limit = 50) => mergePlans.slice(0, limit),
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set(properties.map((p) => p.propertyCode)),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  return {
    base: `http://127.0.0.1:${address.port}`,
    projects,
    fieldAuditLog,
    close: async () => {
      if (prevAuthEnv === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
      else process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevAuthEnv;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('Cycle 2 additive migration contains only additive columns, widened audit check, and zero destructive DDL', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261221113000_project_directory_v2_management.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const executableSql = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  assert.match(executableSql, /ADD COLUMN IF NOT EXISTS amenities/i);
  assert.match(executableSql, /ADD COLUMN IF NOT EXISTS data_quality_flagged/i);
  assert.match(executableSql, /ADD COLUMN IF NOT EXISTS pending_developer_proposal/i);
  assert.match(executableSql, /mark_incorrect/i);
  assert.match(executableSql, /delete_draft/i);
  assert.doesNotMatch(executableSql, /\b(DROP\s+TABLE|TRUNCATE|DELETE\s+FROM)\b/i);
});

test('Cycle 2 client RBAC matrix & 9 admin queues + 6 summary counts classify accurately', () => {
  const superCaps = getProjectWorkspaceCapabilities(UserRole.SUPER_ADMIN, 'Active', 'admin');
  assert.equal(superCaps.canViewWorkspace, true);
  assert.equal(superCaps.canDeleteEmptyDraft, true);
  assert.equal(superCaps.canManageContacts, true);
  assert.equal(superCaps.canOverrideIdentity, true);

  const mgrCaps = getProjectWorkspaceCapabilities(UserRole.COMMERCIAL_MANAGER, 'Active', 'admin');
  assert.equal(mgrCaps.canApproveOrPublish, true);
  assert.equal(mgrCaps.canArchiveOrRestore, true);
  assert.equal(mgrCaps.canDeleteEmptyDraft, false);
  assert.equal(mgrCaps.canManageContacts, false);

  const salesCaps = getProjectWorkspaceCapabilities(UserRole.SALES_EXECUTIVE, 'Active', 'admin');
  assert.equal(salesCaps.canCreateDraft, true);
  assert.equal(salesCaps.canMarkIncorrect, true);
  assert.equal(salesCaps.canApproveOrPublish, false);

  const roCaps = getProjectWorkspaceCapabilities(UserRole.READ_ONLY, 'Active', 'admin');
  assert.equal(roCaps.canViewWorkspace, true);
  assert.equal(roCaps.isReadOnly, true);
  assert.equal(roCaps.canCreateDraft, false);

  const devCaps = getProjectWorkspaceCapabilities(UserRole.DEVELOPER, 'Active', 'public');
  assert.equal(devCaps.isDeveloperMode, true);
  assert.equal(devCaps.canApproveOrPublish, false);

  const enriched = buildEnrichedAdminProjectRows(
    [PUBLISHED_PROJECT, UNDER_REVIEW_PROJECT, FLAGGED_DUP_PROJECT, ARCHIVED_PROJECT, EMPTY_DELETABLE_DRAFT],
    [LINKED_UNIT],
    [APPROVED_PHOTO]
  );
  const counts = computeProjectWorkspaceCounts(enriched);
  assert.equal(counts.all, 4); // excludes archived
  assert.equal(counts.published, 1);
  assert.equal(counts.needsReview, 1); // UNDER_REVIEW_PROJECT
  assert.equal(counts.drafts, 2); // FLAGGED_DUP_PROJECT + EMPTY_DELETABLE_DRAFT
  assert.equal(counts.noInventory, 3); // all 4 active except PUBLISHED_PROJECT which has 1 unit
  assert.equal(counts.missingMedia, 3); // all 4 active except PUBLISHED_PROJECT
  assert.equal(counts.duplicates, 2); // PUBLISHED_PROJECT & FLAGGED_DUP_PROJECT share RERA/name
  assert.equal(counts.incorrectData, 1); // FLAGGED_DUP_PROJECT
  assert.equal(counts.archived, 1);

  const dupRows = filterAdminProjectRows(enriched, {
    queue: 'duplicates',
    query: '',
    locality: '',
    zone: '',
    constructionStatus: '',
    completenessTier: '',
    sortBy: 'completeness',
  });
  assert.equal(dupRows.length, 2);
  assert.equal(dupRows[0].project.id, PUBLISHED_PROJECT.id);

  // Zero-inventory completeness still achieves Basic/Complete when specs & developer exist
  const zeroUnitComp = evaluateProjectCompletenessPreview(PUBLISHED_PROJECT, 1, 0);
  assert.ok(zeroUnitComp.score >= 60);
  assert.equal(zeroUnitComp.missingRequiredFields.length, 0);

  // Protected identity detection
  const touched = detectProtectedIdentityChanges(PUBLISHED_PROJECT, {
    officialName: 'Panchshil Business Bay Renamed',
    locality: PUBLISHED_PROJECT.locality,
    reraNumber: PUBLISHED_PROJECT.reraNumber,
  });
  assert.deepEqual(touched, ['officialName']);

  const clientDups = findClientDuplicateWarnings(
    { officialName: 'Panchshil Business Bay', locality: 'Yerwada', reraNumber: 'P52100044110' },
    [PUBLISHED_PROJECT]
  );
  assert.equal(clientDups[0].confidence, 'high');
});

test('Cycle 2 autosave utility persists, restores, detects diffs, and clears cleanly', () => {
  const mem = new Map<string, string>();
  const mockStorage: Storage = {
    get length() { return mem.size; },
    clear: () => mem.clear(),
    getItem: (k: string) => mem.get(k) ?? null,
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    removeItem: (k: string) => { mem.delete(k); },
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  const key = buildProjectEditorStorageKey('actor-1', 'new');
  const baseline: ProjectEditorFormValues = {
    officialName: '',
    alternateName: '',
    developerId: '',
    developerName: '',
    zone: 'Pune',
    locality: '',
    sublocality: '',
    category: 'Commercial',
    subcategory: '',
    reraNumber: '',
    officialUrl: '',
    towers: [],
    constructionStatus: '',
    developerStockStatus: '',
    expectedPossession: '',
    totalFloors: '',
    totalUnits: '',
    areaRange: '',
    priceRange: '',
    configurationsSummary: '',
    amenities: [],
    floorPlateDetails: '',
    parkingRatioDetails: '',
    visitorParkingDetails: '',
    powerBackupDetails: '',
    waterStpDetails: '',
    liftDetails: '',
    hvacDetails: '',
    authorizedAccountIds: [],
    verificationSourceUrl: '',
    developerProposalNote: '',
    overviewDescription: '',
    city: 'Pune',
    completeAddress: '',
    pincode: '',
    latitude: '',
    longitude: '',
    launchDate: '',
    landAreaSqFt: '',
    totalDevelopmentSqFt: '',
    numberOfBuildings: '',
    loadingPercent: '',
    floorToFloorHeight: '',
    fireSafetyDetails: '',
    buildingGrade: '',
    greenCertification: '',
    mahareraApplicable: '',
    mahareraValidityDate: '',
    ocStatus: '',
    ccStatus: '',
    fireNocStatus: '',
    indicativeLeaseRate: '',
    indicativeSaleRate: '',
    maintenanceCharges: '',
    camCharges: '',
    pricingSource: '',
    lastPricingVerifiedAt: '',
  };
  const edited: ProjectEditorFormValues = {
    ...baseline,
    officialName: 'Koregaon Park Corporate Square',
    locality: 'Koregaon Park',
    amenities: ['100% DG Power Backup', 'EV Charging Bays'],
  };
  assert.equal(hasAutosaveDraftDiff(baseline, baseline), false);
  assert.equal(hasAutosaveDraftDiff(edited, baseline), true);

  assert.equal(
    saveProjectEditorAutosave(key, { version: 1, savedAt: '2026-12-21T10:00:00Z', step: 2, values: edited }, mockStorage),
    true
  );
  const restored = loadProjectEditorAutosave(key, mockStorage);
  assert.equal(restored?.step, 2);
  assert.equal(restored?.values.officialName, 'Koregaon Park Corporate Square');
  assert.deepEqual(restored?.values.amenities, ['100% DG Power Backup', 'EV Charging Bays']);

  clearProjectEditorAutosave(key, mockStorage);
  assert.equal(loadProjectEditorAutosave(key, mockStorage), null);
});

test('Cycle 2 server RBAC, zero-inventory publication, mark-incorrect, developer proposal & safe empty-draft delete', async () => {
  const srv = await startCycle2Server();
  try {
    // 1. Read-Only staff cannot create draft
    const roCreate = await fetch(`${srv.base}/api/admin/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer readonly-token' },
      body: JSON.stringify({ officialName: 'RO Plaza', locality: 'Baner', constructionStatus: 'New Launch' }),
    });
    assert.equal(roCreate.status, 403);

    // 2. Sales Exec creates a 0-unit commercial draft with amenities & towers, submits for review
    const salesCreate = await fetch(`${srv.base}/api/admin/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({
        officialName: 'Zero Inventory Tower Wakad',
        developerName: 'Wakad Infra LLP',
        locality: 'Wakad',
        zone: 'West Pune',
        reraNumber: 'P52100088123',
        constructionStatus: 'Under Construction',
        towers: ['Tower A', 'Tower B'],
        amenities: ['100% DG Power Backup', 'EV Charging Bays'],
      }),
    });
    assert.equal(salesCreate.status, 201);
    const createdJson = await salesCreate.json();
    const zeroId = createdJson.project.id as string;
    assert.match(zeroId, /^TLC-PRJ-DRAFT-/);
    assert.deepEqual(createdJson.project.amenities, ['100% DG Power Backup', 'EV Charging Bays']);

    const salesSubmit = await fetch(`${srv.base}/api/admin/projects/${zeroId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({ reason: 'Submitted for verification by field team' }),
    });
    assert.equal(salesSubmit.status, 200);

    // Sales Exec cannot approve or publish
    const salesApproveBlocked = await fetch(`${srv.base}/api/admin/projects/${zeroId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({ reason: 'https://maharerait.mahaonline.gov.in/' }),
    });
    assert.equal(salesApproveBlocked.status, 403);

    // Commercial Manager approves & publishes with 0 linked properties!
    const mgrApprove = await fetch(`${srv.base}/api/admin/projects/${zeroId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer manager-token' },
      body: JSON.stringify({ reason: 'https://maharerait.mahaonline.gov.in/project/p52100088123' }),
    });
    assert.equal(mgrApprove.status, 200);

    const mgrPublish = await fetch(`${srv.base}/api/admin/projects/${zeroId}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer manager-token' },
      body: JSON.stringify({ reason: 'Published with 0 linked units under All Commercial Buildings' }),
    });
    assert.equal(mgrPublish.status, 200);

    // Verify published 0-unit project appears in public search!
    const pubSearch = await fetch(`${srv.base}/api/projects/search?q=Wakad`);
    assert.equal(pubSearch.status, 200);
    const pubJson = await pubSearch.json();
    const zeroPub = pubJson.items.find((i: any) => i.id === zeroId);
    assert.ok(zeroPub);
    assert.equal(zeroPub.linkedPropertyCount, 0);

    // 3. Mark incorrect & clear preserves publicationState and records audit
    const markRes = await fetch(`${srv.base}/api/admin/projects/${PUBLISHED_PROJECT.id}/mark-incorrect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({ flagged: true, issueType: 'Invalid or Missing MahaRERA Number', note: 'Verify updated MahaRERA renewal' }),
    });
    assert.equal(markRes.status, 200);
    const markJson = await markRes.json();
    assert.equal(markJson.project.dataQualityFlagged, true);
    assert.equal(markJson.project.publicationState, 'Published');

    // 4. Assigned developer proposes change without auto-publishing; unassigned developer gets 403
    const assignedList = await fetch(`${srv.base}/api/admin/projects/assigned`, {
      headers: { Authorization: 'Bearer dev-assigned-token' },
    });
    assert.equal(assignedList.status, 200);
    const assignedListJson = await assignedList.json();
    assert.equal(assignedListJson.projects.some((p: DirectoryProject) => p.id === PUBLISHED_PROJECT.id), true);

    const unassignedProp = await fetch(`${srv.base}/api/admin/projects/${PUBLISHED_PROJECT.id}/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-other-token' },
      body: JSON.stringify({ proposedChanges: { expectedPossession: 'Q1 2027' }, note: 'Unauthorized attempt' }),
    });
    assert.equal(unassignedProp.status, 403);

    const devProp = await fetch(`${srv.base}/api/admin/projects/${PUBLISHED_PROJECT.id}/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-assigned-token' },
      body: JSON.stringify({
        proposedChanges: { developerStockStatus: 'Sold Out', priceRange: '₹110 – ₹125 / sq.ft.' },
        note: 'Developer tower inventory leased out per Q4 sheet',
      }),
    });
    assert.equal(devProp.status, 202);
    assert.equal(srv.projects.get(PUBLISHED_PROJECT.id)?.developerStockStatus, 'Available'); // unchanged until approval

    const applyProp = await fetch(`${srv.base}/api/admin/projects/${PUBLISHED_PROJECT.id}/developer-proposal/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer manager-token' },
      body: JSON.stringify({ decision: 'apply', note: 'Verified developer email confirmation' }),
    });
    assert.equal(applyProp.status, 200);
    const applyJson = await applyProp.json();
    assert.equal(applyJson.project.developerStockStatus, 'Sold Out');
    assert.equal(applyJson.project.pendingDeveloperProposal, null);

    // 5. Safe empty-draft deletion: only verified Super Admin & only empty draft
    const mgrDeleteBlocked = await fetch(`${srv.base}/api/admin/projects/${EMPTY_DELETABLE_DRAFT.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer manager-token' },
    });
    assert.equal(mgrDeleteBlocked.status, 403);

    const nonEmptyBlocked = await fetch(`${srv.base}/api/admin/projects/${PUBLISHED_PROJECT.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer super-token' },
    });
    assert.equal(nonEmptyBlocked.status, 409);

    const emptyDeleteOk = await fetch(`${srv.base}/api/admin/projects/${EMPTY_DELETABLE_DRAFT.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer super-token' },
    });
    assert.equal(emptyDeleteOk.status, 200);
    assert.equal(srv.projects.has(EMPTY_DELETABLE_DRAFT.id), false);
    assert.ok(srv.fieldAuditLog.some((e) => e.projectId === EMPTY_DELETABLE_DRAFT.id && e.action === 'delete_draft'));
  } finally {
    await srv.close();
  }
});

test('Cycle 2 UI components render cleanly to HTML without errors, preserving responsive & zero-pill contracts', () => {
  const activeAdmin: UserAccount = {
    id: 'actor-super',
    name: 'TLC Super Admin',
    email: 'founder@tlc.in',
    phone: '9822000000',
    role: UserRole.SUPER_ADMIN,
    division: 'All Businesses',
    passwordOrPin: '',
    status: 'Active',
    createdAt: '2026-01-01',
    lastLoginAt: '2026-12-21',
  };
  const developers: DeveloperProfile[] = [];
  const microMarkets: PuneMicroMarket[] = [];
  const caps = getProjectWorkspaceCapabilities(UserRole.SUPER_ADMIN, 'Active', 'admin');
  const enriched = buildEnrichedAdminProjectRows([PUBLISHED_PROJECT, EMPTY_DELETABLE_DRAFT], [LINKED_UNIT], [APPROVED_PHOTO]);

  const editorHtml = renderToStaticMarkup(
    React.createElement(ProjectFiveStepEditor, {
      mode: 'edit',
      initialStep: 2,
      project: PUBLISHED_PROJECT,
      allProjects: [PUBLISHED_PROJECT],
      properties: [LINKED_UNIT],
      centralMediaLibrary: [APPROVED_PHOTO],
      developers,
      microMarkets,
      accounts: [activeAdmin],
      activeAccount: activeAdmin,
      capabilities: caps,
      onClose: () => {},
      onSaved: () => {},
      onUpsertCentralMedia: async () => true,
      onApproveOrRejectMedia: async () => {},
      onSetProjectCoverMedia: async () => {},
    })
  );
  assert.match(editorHtml, /2\. Status, Stock, Scale &amp; Building Specifications/);
  assert.match(editorHtml, /Building Amenities/);
  assert.match(editorHtml, /100% DG Power Backup/);
  assert.match(editorHtml, /Collapsible Building &amp; Engineering Specifications/);
  assert.match(editorHtml, /Review &amp; Publish/);

  const sidePanelHtml = renderToStaticMarkup(
    React.createElement(ProjectDataQualitySidePanel, {
      row: enriched[1],
      capabilities: caps,
      onClose: () => {},
      onOpenEditor: () => {},
      onOpenCompare: () => {},
      onOpenLinkedProperties: () => {},
      onOpenAudit: () => {},
      onProjectUpdated: () => {},
    })
  );
  assert.match(sidePanelHtml, /0 linked units \(Non-blocking\)/);
  assert.match(sidePanelHtml, /Completeness Score/);

  const dupHtml = renderToStaticMarkup(
    React.createElement(ProjectDuplicateCompareModal, {
      primaryId: PUBLISHED_PROJECT.id,
      allProjects: [PUBLISHED_PROJECT, FLAGGED_DUP_PROJECT],
      canPrepareMerge: true,
      onClose: () => {},
    })
  );
  assert.match(dupHtml, /Compare &amp; Prepare Duplicate Merge/);

  const delHtml = renderToStaticMarkup(
    React.createElement(ProjectSafeDeleteDraftModal, {
      project: EMPTY_DELETABLE_DRAFT,
      onClose: () => {},
      onDeleted: () => {},
    })
  );
  assert.match(delHtml, /Safe Empty-Draft Deletion Check/);

  const auditHtml = renderToStaticMarkup(
    React.createElement(ProjectAuditHistoryModal, {
      project: PUBLISHED_PROJECT,
      onClose: () => {},
    })
  );
  assert.match(auditHtml, /Field &amp; Governance Audit/);

  // Smoke render wrapped AdminProjectManagementWorkspace inside TlcProvider
  const workspaceHtml = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(AdminProjectManagementWorkspace, {
        onOpenPublicPreview: () => {},
      })
    )
  );
  assert.match(workspaceHtml, /Project governance summary counts/);
  assert.match(workspaceHtml, /All Projects/);
  assert.match(workspaceHtml, /Missing Media/);
});
