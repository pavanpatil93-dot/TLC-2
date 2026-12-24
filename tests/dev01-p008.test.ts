import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createTlcApiApp } from '../server/app.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { AuditLogEntry, TlcDataRepository, UserProfileRecord } from '../server/db.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  PropertyMediaItem,
  StandardTransactionType,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
} from '../src/types/tlc.js';

function baseConfig(): ServerRuntimeConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    isVercel: false,
    isProduction: false,
    resolvedAllowedOrigins: ['http://localhost:5173'],
    corsOrigins: ['http://localhost:5173'],
    databaseUrl: '',
    supabaseUrl: '',
    supabaseAnonKey: '',
    supabaseServiceRoleKey: '',
    googleServiceAccountEmail: '',
    googlePrivateKey: '',
    googleSheetId: '',
    googleImpersonateSubject: '',
    geminiApiKey: '',
    adminProvisionToken: '',
  } as unknown as ServerRuntimeConfig;
}

function makePrincipal(overrides: Partial<AuthenticatedPrincipal> = {}): AuthenticatedPrincipal {
  return {
    id: 'broker-1',
    email: 'broker1@partner.in',
    name: 'Beta Broker',
    role: UserRole.BROKER,
    status: 'Active',
    tokenVerified: true,
    ...overrides,
  };
}

function makeIncompleteProperty(overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'prop-incomplete-1',
    propertyCode: 'LO-901',
    dateAdded: '2026-12-20',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: StandardTransactionType.LEASE,
    projectName: 'World Trade Center Pune',
    location: 'Kharadi',
    unitNumber: '',
    floor: '4th',
    propertyType: 'Office',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2000,
    priceOrRent: 150000,
    rent: 150000,
    deposit: null,
    depositText: '',
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.PENDING,
    approvalStatus: 'Pending Review',
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '',
    verifiedBy: '',
    ownerName: 'Owner Alpha',
    ownerPhone: '9822000011',
    source: 'Broker',
    images: [],
    mediaItems: [],
    remarks: '',
    submittedById: 'broker-1',
    submittedByName: 'Beta Broker',
    submittedByRole: UserRole.BROKER,
    lastUpdated: '2026-12-20',
    ...overrides,
  };
}

function createHarness(
  initialProperties: PropertyItem[] = [],
  initialMedia: PropertyMediaItem[] = [],
  initialProjects: DirectoryProject[] = []
) {
  const properties = [...initialProperties];
  const centralMedia = [...initialMedia];
  const projects = [...initialProjects];
  const audits: AuditLogEntry[] = [];
  const principals = new Map<string, AuthenticatedPrincipal>([
    ['broker-token', makePrincipal()],
    [
      'admin-token',
      makePrincipal({
        id: 'admin-1',
        email: 'admin@theleasingcompany.in',
        name: 'TLC Admin',
        role: UserRole.SUPER_ADMIN,
      }),
    ],
    [
      'suspended-admin-token',
      makePrincipal({
        id: 'admin-2',
        email: 'suspended@theleasingcompany.in',
        name: 'Suspended Admin',
        role: UserRole.ADMIN,
        status: 'Suspended',
      }),
    ],
  ]);

  const db = {
    isConfigured: () => true,
    ping: async () => ({ ok: true, latencyMs: 1 }),
    inspectSchemaReadOnly: async () => ({
      connected: true,
      requiredTablesTotal: 0,
      missingTablesCount: 0,
      existingPublicTables: [],
      missingRequiredTables: [],
      missingByFeature: {
        authAndGovernance: [],
        propertyManagement: [],
        reverificationInventory: [],
        tlcConnect: [],
      },
      tableColumns: {},
      superAdminProfileStatus: { exists: true, status: 'Active', role: 'Super Admin' },
    }),
    getUserProfileById: async () => null,
    getUserProfileByEmail: async () => null,
    listUserProfiles: async (): Promise<UserProfileRecord[]> => [],
    upsertUserProfile: async (u: UserProfileRecord) => u,
    updateUserProfileAccess: async () => null,
    listProperties: async () => [...properties],
    getPropertyByIdOrCode: async (idOrCode: string) =>
      properties.find((p) => p.id === idOrCode || p.propertyCode === idOrCode) ?? null,
    upsertProperty: async (item: PropertyItem) => {
      const idx = properties.findIndex((p) => p.id === item.id);
      if (idx >= 0) properties[idx] = item;
      else properties.push(item);
      return item;
    },
    compareAndSetProperty: async (_expected: PropertyItem, item: PropertyItem) => {
      const idx = properties.findIndex((p) => p.id === item.id);
      if (idx >= 0) properties[idx] = item;
      else properties.push(item);
      return item;
    },
    commitPropertyChange: async (
      _expected: PropertyItem,
      item: PropertyItem,
      audit: AuditLogEntry
    ) => {
      audits.push(audit);
      const idx = properties.findIndex((p) => p.id === item.id);
      if (idx >= 0) properties[idx] = item;
      else properties.push(item);
      return item;
    },
    createPropertyWithAudit: async (item: PropertyItem, audit: AuditLogEntry) => {
      audits.push(audit);
      properties.push(item);
      return item;
    },
    bulkUpsertProperties: async () => 0,
    reconcileMasterSheetProperties: async () => ({
      closedUpdatedCount: 0,
      sourceMissingMovedCount: 0,
      reconfirmedCount: 0,
      movedItems: [],
    }),
    updatePropertyVerification: async () => null,
    listProjects: async () => [...projects],
    createProjectDraft: async () => true,
    applyProjectEdits: async (list: DirectoryProject[]) => list,
    saveProjectEdit: async (_p: DirectoryProject, patch: Partial<DirectoryProject>) => patch,
    bulkUpsertProjects: async () => 0,
    reconcileMasterSheetProjects: async () => 0,
    listCentralMedia: async () => [...centralMedia],
    upsertCentralMedia: async (media: PropertyMediaItem) => {
      const idx = centralMedia.findIndex((m) => m.id === media.id);
      if (idx >= 0) centralMedia[idx] = media;
      else centralMedia.push(media);
      return media;
    },
    deleteCentralMedia: async (id: string) => {
      const idx = centralMedia.findIndex((m) => m.id === id);
      if (idx < 0) return false;
      centralMedia.splice(idx, 1);
      return true;
    },
    reorderCentralMedia: async (orderedIds: string[]) => orderedIds.length,
    setProjectCoverMedia: async () => null,
    listBrokerProfiles: async () => [],
    getBrokerProfile: async () => null,
    upsertBrokerProfile: async (b: any) => b,
    bulkUpsertBrokerProfiles: async () => 0,
    reconcileMasterSheetBrokers: async () => 0,
    deleteBrokerProfile: async () => false,
    listBrokerRequirements: async () => [],
    upsertBrokerRequirement: async (r: any) => r,
    listReverificationRequests: async () => [],
    createReverificationRequest: async (r: any) => r,
    resolveReverificationRequestsForProperty: async () => {},
    listEnquiries: async () => [],
    getEnquiryById: async () => null,
    createEnquiry: async (e: any) => e,
    updateEnquiryStatus: async () => null,
    getIncompleteInventoryState: async () => ({
      syncedAt: null,
      incompleteRecords: [],
      duplicateRecords: [],
      resolvedCount: 0,
    }),
    getLatestMasterSheetSync: async () => ({
      lastSyncAt: null,
      lastSyncStatus: 'never',
      lastSyncActor: null,
      lastSyncSummary: null,
      lastDryRunAt: null,
      lastDryRunSummary: null,
    }),
    getAdminDashboardStats: async () => ({
      propertiesTotal: properties.length,
      propertiesPublished: 0,
      propertiesVerifiedUnpublished: 0,
      propertiesConfirmedAvailable: 0,
      propertiesReverification: 0,
      propertiesSourceMissing: 0,
      propertiesClosedOrArchived: 0,
      incompleteInventoryCount: 0,
      projectsTotal: projects.length,
      projectsCommercial: projects.length,
      projectsResidential: 0,
      brokersDirectoryTotal: 0,
      registeredBrokersCount: 0,
      registeredOwnersCount: 0,
      registeredClientsCount: 0,
      accountsTotal: 0,
      accountsActive: 0,
      accountsPendingApproval: 0,
      accountsSuspended: 0,
      enquiriesTotal: 0,
      enquiriesOpen: 0,
      reverificationRequestsOpen: 0,
    }),
    recordAuditLog: async (entry: AuditLogEntry) => {
      audits.push(entry);
    },
    close: async () => {},
  } as unknown as TlcDataRepository;

  const authService = {
    verifyAccessToken: async (token: string) => principals.get(token) ?? null,
    login: async () => ({ ok: false, statusCode: 401, message: 'disabled' }),
    register: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
    refresh: async () => ({ ok: false, statusCode: 401, message: 'disabled' }),
    logout: async () => ({ ok: true, statusCode: 200 }),
    resendVerification: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
    requestPasswordReset: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
    confirmPasswordReset: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
    sendOtp: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
    verifyOtp: async () => ({ ok: false, statusCode: 400, message: 'disabled' }),
  } as any;

  const masterSheet = {
    isConfigured: () => false,
    isAuthorizedSheet: () => false,
    getConfirmedPropertyCodes: async () => new Set<string>(),
    fetchActiveProjects: async () => ({
      projects: [],
      stats: { totalActiveProjects: 0, commercialProjects: 0, residentialProjects: 0 },
      fetchedAt: '',
      sheetId: '',
      tabsScanned: [],
    }),
  } as any;

  const app = createTlcApiApp({
    config: baseConfig(),
    db,
    authService,
    masterSheet,
  });

  return { app, properties, centralMedia, projects, audits };
}

async function withServer<T>(
  app: ReturnType<typeof createTlcApiApp>,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('TLC-DEV01-P008: PATCH /api/properties/:id allows closing, archiving, and availability updates even below 80% completeness', async () => {
  // Incomplete listing (<80%: missing unitNumber, photos, deposit)
  const existing = makeIncompleteProperty({
    id: 'prop-close-1',
    propertyCode: 'LO-910',
  });
  const activeCollision = makeIncompleteProperty({
    id: 'prop-collision-1',
    propertyCode: 'LO-911',
    unitNumber: '502',
  });
  const { app } = createHarness([existing, activeCollision]);

  await withServer(app, async (base) => {
    // Active edit below 80% completeness is still rejected when X-TLC-Enforce-Completeness=1
    const activeBlocked = await fetch(`${base}/api/properties/${existing.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({ floor: '5th' }),
    });
    assert.equal(activeBlocked.status, 422);
    const activeBody = (await activeBlocked.json()) as { code: string };
    assert.equal(activeBody.code, 'COMPLETENESS_BELOW_THRESHOLD');

    // Availability-only update by submitter succeeds even with X-TLC-Enforce-Completeness=1
    const availabilityOk = await fetch(`${base}/api/properties/${existing.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({ availabilityStatus: AvailabilityStatus.ON_HOLD }),
    });
    assert.equal(availabilityOk.status, 200);

    // Closing as Leased succeeds even when completeness < 80% and unit collides
    const closeOk = await fetch(`${base}/api/properties/${existing.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({
        unitNumber: '502',
        availabilityStatus: AvailabilityStatus.LEASED,
      }),
    });
    assert.equal(closeOk.status, 200);
    const closeBody = (await closeOk.json()) as { item: PropertyItem };
    assert.equal(closeBody.item.availabilityStatus, AvailabilityStatus.LEASED);

    // Archiving by Admin succeeds even when completeness < 80%
    const archiveOk = await fetch(`${base}/api/properties/${activeCollision.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({ archiveStatus: ArchiveStatus.ARCHIVED }),
    });
    assert.equal(archiveOk.status, 200);
    const archiveBody = (await archiveOk.json()) as { item: PropertyItem };
    assert.equal(archiveBody.item.archiveStatus, ArchiveStatus.ARCHIVED);
  });
});

test('TLC-DEV01-P008: /api/admin/central-media enforces Active status, valid approvalStatus, and draft-project media lock', async () => {
  const draftProject: DirectoryProject & { publicationState?: string } = {
    id: 'TLC-PRJ-DRAFT-001',
    officialName: 'Unpublished Tech Tower',
    developerName: 'Alpha Builders',
    division: 'Commercial',
    category: 'Commercial',
    subcategory: 'IT Park',
    zone: 'East',
    locality: 'Kharadi',
    reraNumber: '',
    verificationStatus: 'Needs Review',
    constructionStatus: 'Under Construction',
    publicationState: 'Under Review',
  };
  const mediaOnDraft: PropertyMediaItem = {
    id: 'cm-draft-1',
    url: 'https://cdn.example.com/tower.jpg',
    category: 'Building Elevation',
    scope: 'PROJECT',
    projectId: draftProject.id,
    projectName: draftProject.officialName,
    approvedForPublic: false,
    approvalStatus: 'Pending Review',
    watermarked: true,
    addedAt: '2026-12-24',
  };

  const { app, projects } = createHarness([], [mediaOnDraft], [draftProject]);

  await withServer(app, async (base) => {
    // Suspended staff rejected across GET, PATCH, reorder, DELETE
    const suspGet = await fetch(`${base}/api/admin/central-media`, {
      headers: { Authorization: 'Bearer suspended-admin-token' },
    });
    assert.equal(suspGet.status, 403);

    const suspPatch = await fetch(`${base}/api/admin/central-media/${mediaOnDraft.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer suspended-admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Approved' }),
    });
    assert.equal(suspPatch.status, 403);

    const suspReorder = await fetch(`${base}/api/admin/central-media/reorder`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer suspended-admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderedIds: [mediaOnDraft.id] }),
    });
    assert.equal(suspReorder.status, 403);

    const suspDelete = await fetch(`${base}/api/admin/central-media/${mediaOnDraft.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer suspended-admin-token' },
    });
    assert.equal(suspDelete.status, 403);

    // Invalid approvalStatus rejected with 400
    const badStatus = await fetch(`${base}/api/admin/central-media/${mediaOnDraft.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'InvalidState' }),
    });
    assert.equal(badStatus.status, 400);
    assert.equal(((await badStatus.json()) as { code: string }).code, 'INVALID_APPROVAL_STATUS');

    // Approving media on unpublished TLC-PRJ-DRAFT-* project is blocked (409)
    const draftLocked = await fetch(`${base}/api/admin/central-media/${mediaOnDraft.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Approved', approvedForPublic: true }),
    });
    assert.equal(draftLocked.status, 409);
    assert.equal(((await draftLocked.json()) as { code: string }).code, 'DRAFT_PROJECT_MEDIA_LOCKED');

    // Once project is Published, media approval succeeds
    (projects[0] as DirectoryProject & { publicationState?: string }).publicationState = 'Published';
    const approvedOk = await fetch(`${base}/api/admin/central-media/${mediaOnDraft.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Approved', approvedForPublic: true }),
    });
    assert.equal(approvedOk.status, 200);
    const approvedBody = (await approvedOk.json()) as { item: PropertyMediaItem };
    assert.equal(approvedBody.item.approvedForPublic, true);
    assert.equal(approvedBody.item.approvalStatus, 'Approved');
  });
});
