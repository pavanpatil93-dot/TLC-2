import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTlcApiApp } from '../server/app.js';
import {
  buildDeveloperSummaries,
  findDuplicateDevelopers,
  isGenericDeveloperLabel,
  normalizeDeveloperKey,
  parseDeveloperInput,
  sanitizeDeveloperForPublic,
  sanitizeHttpUrl,
} from '../server/developerDirectory.js';
import {
  buildEnrichedAdminProjectRows,
  computeProjectWorkspaceCounts,
  filterAdminProjectRows,
  getProjectWorkspaceCapabilities,
} from '../src/utils/projectManagementWorkspace.js';
import { AdminDeveloperDirectoryPanel } from '../src/components/AdminDeveloperDirectoryPanel.js';
import { AdminProjectManagementWorkspace } from '../src/components/AdminProjectManagementWorkspace.js';
import { ProjectFiveStepEditor } from '../src/components/ProjectFiveStepEditor.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { canAccessRoute } from '../src/utils/permissions.js';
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
  type UserAccount,
} from '../src/types/tlc.js';

const SUPER_ADMIN = {
  id: 'actor-super-p001',
  name: 'TLC Super Admin',
  email: 'founder@tlc.in',
  role: UserRole.SUPER_ADMIN,
  status: 'Active' as const,
  tokenVerified: true,
};

const SALES_EXEC = {
  id: 'actor-sales-p001',
  name: 'TLC Sales Exec',
  email: 'sales@tlc.in',
  role: UserRole.SALES_EXECUTIVE,
  status: 'Active' as const,
  tokenVerified: true,
};

const READ_ONLY = {
  id: 'actor-ro-p001',
  name: 'TLC Read Only',
  email: 'readonly@tlc.in',
  role: UserRole.READ_ONLY,
  status: 'Active' as const,
  tokenVerified: true,
};

const BASE_PROJECTS: DirectoryProject[] = [
  {
    id: 'PRJ-P001-PUB',
    officialName: 'Panchshil Business Park',
    developerId: 'dev-panchshil',
    developerName: 'Panchshil Realty',
    division: 'Commercial',
    category: 'IT / ITeS Business Park',
    subcategory: 'Grade A+',
    zone: 'West Pune',
    locality: 'Balewadi',
    reraNumber: 'P52100044110',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Ready to Move',
    expectedPossession: 'Immediate',
    areaRange: '2,500 – 40,000 sq.ft.',
    priceRange: '₹95–115/sq.ft.',
    configurationsSummary: 'Grade A+ IT office floors',
    publicationState: 'Published',
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'TLC-PRJ-DRAFT-P001A',
    officialName: 'Kharadi Commerce Hub',
    developerId: 'dev-k',
    developerName: 'Kharadi Infra Group',
    division: 'Commercial',
    category: 'Commercial Office Tower',
    subcategory: 'Grade A',
    zone: 'East Pune',
    locality: 'Kharadi',
    reraNumber: '',
    verificationStatus: 'Needs Review',
    constructionStatus: 'Under Construction',
    expectedPossession: 'Q4 2027',
    areaRange: '',
    priceRange: '',
    configurationsSummary: '',
    publicationState: 'Draft',
    updatedAt: '2026-12-21T08:00:00.000Z',
  },
  {
    id: 'TLC-PRJ-DRAFT-P001B',
    officialName: 'Baner High Street Arcade',
    developerId: 'dev-b',
    developerName: 'Baner Commercial LLP',
    division: 'Commercial',
    category: 'Retail & High-Street Complex',
    subcategory: 'High Street',
    zone: 'West Pune',
    locality: 'Baner',
    reraNumber: 'P52100055990',
    verificationStatus: 'Needs Review',
    constructionStatus: 'New Launch',
    expectedPossession: 'Q2 2028',
    areaRange: '1,200 – 8,000 sq.ft.',
    priceRange: '₹18,000/sq.ft.',
    configurationsSummary: 'Double-height retail showrooms',
    publicationState: 'Under Review',
    updatedAt: '2026-12-21T09:00:00.000Z',
  },
  {
    id: 'PRJ-P001-ARC',
    officialName: 'Old Legacy Annex',
    developerId: 'dev-old',
    developerName: 'Legacy Builders',
    division: 'Commercial',
    category: 'Commercial',
    subcategory: 'Office',
    zone: 'Central Pune',
    locality: 'Shivajinagar',
    reraNumber: '',
    verificationStatus: 'Portal Listed',
    constructionStatus: 'Completed',
    expectedPossession: 'Immediate',
    areaRange: '1,000 sq.ft.',
    priceRange: '',
    configurationsSummary: '',
    publicationState: 'Archived',
    updatedAt: '2026-11-01T09:00:00.000Z',
  },
];

const SAMPLE_UNITS: PropertyItem[] = [
  {
    id: 'UNIT-LEASE-1',
    propertyCode: 'TLC-L-101',
    dateAdded: '2026-12-18',
    tab: InventoryTab.OFF_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectId: 'PRJ-P001-PUB',
    projectName: 'Panchshil Business Park',
    location: 'Balewadi',
    unitNumber: '601',
    floor: '6',
    propertyType: 'Office',
    subType: 'Warm Shell',
    carpetAreaSqFt: 4500,
    builtUpAreaSqFt: 6000,
    priceOrRent: 450000,
    priceSale: null,
    rent: 450000,
    deposit: 2700000,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.WARM_SHELL,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '2026-12-19',
    verifiedBy: 'TLC Admin',
    ownerName: 'Confidential Owner',
    ownerPhone: '9822000001',
    source: 'Direct Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-19',
  },
  {
    id: 'UNIT-SALE-1',
    propertyCode: 'TLC-S-201',
    dateAdded: '2026-12-18',
    tab: InventoryTab.PRE_LEASED,
    portfolio: 'Commercial',
    transactionType: 'Pre-Leased Sale',
    projectId: 'PRJ-P001-PUB',
    projectName: 'Panchshil Business Park',
    location: 'Balewadi',
    unitNumber: '701',
    floor: '7',
    propertyType: 'Office',
    subType: 'Fully Furnished',
    carpetAreaSqFt: 5000,
    builtUpAreaSqFt: 6800,
    priceOrRent: 75000000,
    priceSale: 75000000,
    rent: 500000,
    deposit: null,
    roiPercent: 8.0,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '2026-12-19',
    verifiedBy: 'TLC Admin',
    ownerName: 'Confidential Owner',
    ownerPhone: '9822000002',
    source: 'Direct Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-19',
  },
];

const SAMPLE_MEDIA: PropertyMediaItem[] = [
  {
    id: 'MEDIA-P001-1',
    url: 'https://example.com/pbp-cover.jpg',
    scope: 'PROJECT',
    category: 'Building Elevation',
    projectId: 'PRJ-P001-PUB',
    projectName: 'Panchshil Business Park',
    approvedForPublic: true,
    approvalStatus: 'Approved',
    isProjectCover: true,
    watermarked: true,
    addedAt: '2026-12-19',
  },
];

async function startRecoveryServer() {
  const projects = BASE_PROJECTS.map((p) => ({ ...p }));
  const developers = new Map<string, DeveloperProfile>([
    [
      'dev-panchshil',
      {
        id: 'dev-panchshil',
        name: 'Panchshil Realty',
        group: 'Panchshil Group',
        specialization: 'IT Parks & Grade A Offices',
        hqCity: 'Pune',
        address: 'Tech Park One, Yerwada, Pune',
        websiteUrl: 'https://www.panchshil.com',
        verificationStatus: 'Developer Verified',
        archiveStatus: 'Active',
        authorizedReps: [
          {
            name: 'Aarav Kulkarni',
            role: 'Commercial Leasing Head',
            phone: '9822112233',
            email: 'aarav@panchshil.com',
            publicDisplay: true,
          },
          {
            name: 'Private Internal Contact',
            role: 'Back Office',
            phone: '9822999999',
            email: 'private@panchshil.com',
            publicDisplay: false,
          },
        ],
      },
    ],
  ]);

  const db = {
    isConfigured: () => true,
    listProjects: async () => projects,
    listProperties: async () => SAMPLE_UNITS,
    listCentralMedia: async () => SAMPLE_MEDIA,
    listDevelopers: async () => Array.from(developers.values()),
    upsertDeveloper: async (dev: DeveloperProfile) => {
      developers.set(dev.id, dev);
      return dev;
    },
    setDeveloperArchiveStatus: async (
      id: string,
      status: 'Active' | 'Archived',
      mergedIntoDeveloperId?: string
    ) => {
      const existing = developers.get(id);
      if (!existing) return null;
      const updated: DeveloperProfile = {
        ...existing,
        archiveStatus: status,
        mergedIntoDeveloperId,
      };
      developers.set(id, updated);
      return updated;
    },
    applyProjectEdits: async (items: DirectoryProject[]) => items,
    saveProjectEdit: async (project: DirectoryProject, patch: Partial<DirectoryProject>) => {
      const idx = projects.findIndex((p) => p.id === project.id);
      const next = { ...project, ...patch, updatedAt: new Date().toISOString() };
      if (idx >= 0) projects[idx] = next;
      return next;
    },
    saveProjectGovernanceFields: async (
      project: DirectoryProject,
      patch: Record<string, unknown>
    ) => {
      const idx = projects.findIndex((p) => p.id === project.id);
      const next = { ...project, ...patch, updatedAt: new Date().toISOString() } as DirectoryProject;
      if (idx >= 0) projects[idx] = next;
      return next;
    },
    transitionProjectDraft: async (id: string, from: string, event: { to: string }) => {
      const idx = projects.findIndex((p) => p.id === id);
      if (idx < 0 || (projects[idx].publicationState || 'Draft') !== from) return false;
      projects[idx] = { ...projects[idx], publicationState: event.to };
      return true;
    },
    transitionProjectPublicationState: async (id: string, from: string, event: { to: string }) => {
      const idx = projects.findIndex((p) => p.id === id);
      if (idx < 0 || (projects[idx].publicationState || 'Published') !== from) return false;
      projects[idx] = { ...projects[idx], publicationState: event.to };
      return true;
    },
    recordAuditLog: async () => {},
  } as any;

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    db,
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      fetchActiveProjects: async () => ({ projects: [] }),
    } as any,
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'super-token') return SUPER_ADMIN;
        if (token === 'sales-token') return SALES_EXEC;
        if (token === 'readonly-token') return READ_ONLY;
        return null;
      },
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return {
    base: `http://127.0.0.1:${addr.port}`,
    projects,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Developer Directory pure logic: normalization, URL safety, generic guard, duplicate scoring & public PII redaction', () => {
  assert.equal(normalizeDeveloperKey('Panchshil Realty Pvt. Ltd.'), 'panchshil');
  assert.equal(normalizeDeveloperKey('Panchshil Group Developers'), 'panchshil');
  assert.equal(isGenericDeveloperLabel('To Confirm'), true);
  assert.equal(isGenericDeveloperLabel('Panchshil Realty'), false);
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('https://user:pass@example.com'), null);
  assert.equal(sanitizeHttpUrl('https://www.panchshil.com'), 'https://www.panchshil.com/');

  const parsedBad = parseDeveloperInput({ name: 'TBD' });
  assert.equal(parsedBad.ok, false);

  const parsedGood = parseDeveloperInput({
    name: 'K Raheja Corp',
    websiteUrl: 'https://www.krahejacorp.com',
    verificationStatus: 'Developer Verified',
    authorizedReps: [
      { name: 'Public Rep', role: 'Leasing', phone: '9822000111', email: 'pub@krc.in', publicDisplay: true },
      { name: 'Hidden Rep', role: 'Internal', phone: '9822000222', email: 'priv@krc.in', publicDisplay: false },
    ],
  });
  assert.equal(parsedGood.ok, true);
  if (parsedGood.ok) {
    const pub = sanitizeDeveloperForPublic(parsedGood.developer);
    assert.equal(pub.authorizedReps?.length, 1);
    assert.equal(pub.authorizedReps?.[0]?.name, 'Public Rep');
    assert.equal((pub.authorizedReps?.[0] as any)?.phone, undefined);
    assert.equal((pub.authorizedReps?.[0] as any)?.email, undefined);

    const dups = findDuplicateDevelopers(
      { name: 'K Raheja Corp Realty Pvt Ltd', websiteUrl: 'https://krahejacorp.com' },
      [parsedGood.developer]
    );
    assert.equal(dups.length, 1);
    assert.ok(dups[0].score >= 95);

    const summaries = buildDeveloperSummaries([parsedGood.developer], BASE_PROJECTS);
    assert.equal(summaries.length, 1);
  }
});

test('Admin Project Management workspace: 12 live counters, Lease vs Sale counts, extended filters & sorting', () => {
  const rows = buildEnrichedAdminProjectRows(BASE_PROJECTS, SAMPLE_UNITS, SAMPLE_MEDIA);
  const counts = computeProjectWorkspaceCounts(rows);

  assert.equal(counts.total, 4);
  assert.equal(counts.all, 3);
  assert.equal(counts.published, 1);
  assert.equal(counts.drafts, 1);
  assert.equal(counts.underReview, 1);
  assert.equal(counts.archived, 1);
  assert.equal(counts.activeInventory, 1);
  assert.equal(counts.noInventory, 2);
  assert.equal(counts.missingMedia, 2);

  const pubRow = rows.find((r) => r.project.id === 'PRJ-P001-PUB')!;
  assert.equal(pubRow.leaseCount, 1);
  assert.equal(pubRow.saleCount, 1);
  assert.equal(pubRow.coverImageUrl, 'https://example.com/pbp-cover.jpg');

  const filteredByDev = filterAdminProjectRows(rows, {
    queue: 'all',
    query: '',
    locality: '',
    zone: '',
    developerFilter: 'Panchshil Realty',
    constructionStatus: '',
    completenessTier: '',
    sortBy: 'lease',
    sortDir: 'desc',
  });
  assert.equal(filteredByDev.length, 1);
  assert.equal(filteredByDev[0].project.id, 'PRJ-P001-PUB');

  assert.equal(canAccessRoute(UserRole.SUPER_ADMIN, 'project-admin'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'project-admin'), true);
  assert.equal(canAccessRoute(UserRole.GUEST, 'project-admin'), false);
  assert.equal(canAccessRoute(UserRole.BROKER, 'project-admin'), false);
});

test('Recovery P001 server routes: Developer CRUD/RBAC/Duplicate review, Bulk Lifecycle RBAC & expanded V2 project PATCH', async () => {
  const srv = await startRecoveryServer();
  try {
    // 1. Public GET /api/developers strips phone/email and hidden reps
    const pubDevRes = await fetch(`${srv.base}/api/developers`);
    assert.equal(pubDevRes.status, 200);
    const pubDevJson = await pubDevRes.json();
    const panchshil = pubDevJson.developers.find((d: DeveloperProfile) => d.id === 'dev-panchshil');
    assert.ok(panchshil);
    assert.equal(panchshil.authorizedReps.length, 1);
    assert.equal(panchshil.authorizedReps[0].phone, undefined);

    // 2. Unauthenticated admin developer route returns 401
    const unauthDev = await fetch(`${srv.base}/api/admin/developers`);
    assert.equal(unauthDev.status, 401);

    // 3. Read-only cannot create developer (403)
    const roCreate = await fetch(`${srv.base}/api/admin/developers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer readonly-token' },
      body: JSON.stringify({ name: 'Nyati Commercial' }),
    });
    assert.equal(roCreate.status, 403);

    // 4. Super Admin creates developer, checks duplicate guard (409), confirms distinct, updates & archives/restores
    const createDev = await fetch(`${srv.base}/api/admin/developers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({
        name: 'Amar Builders Commercial',
        group: 'Amar Builders',
        hqCity: 'Pune',
        websiteUrl: 'https://www.amarbuilders.com',
        verificationStatus: 'Developer Verified',
      }),
    });
    assert.equal(createDev.status, 201);
    const createdDevJson = await createDev.json();
    const devId = createdDevJson.developer.id as string;

    const dupBlock = await fetch(`${srv.base}/api/admin/developers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({
        name: 'Amar Builders Commercial Pvt Ltd',
        websiteUrl: 'https://amarbuilders.com',
      }),
    });
    assert.equal(dupBlock.status, 409);

    const compareRes = await fetch(`${srv.base}/api/admin/developers/duplicates/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({ primaryId: 'dev-panchshil', candidateId: devId }),
    });
    assert.equal(compareRes.status, 200);

    const archiveDev = await fetch(`${srv.base}/api/admin/developers/${devId}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({ reason: 'Test archive' }),
    });
    assert.equal(archiveDev.status, 200);
    assert.equal((await archiveDev.json()).developer.archiveStatus, 'Archived');

    const restoreDev = await fetch(`${srv.base}/api/admin/developers/${devId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({}),
    });
    assert.equal(restoreDev.status, 200);
    assert.equal((await restoreDev.json()).developer.archiveStatus, 'Active');

    // 5. Bulk lifecycle RBAC & partial execution
    const salesBulkPublish = await fetch(`${srv.base}/api/admin/projects/bulk-lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({
        projectIds: ['TLC-PRJ-DRAFT-P001A'],
        action: 'publish',
        reason: 'Sales trying to bulk publish',
      }),
    });
    assert.equal(salesBulkPublish.status, 403);

    const salesBulkSubmit = await fetch(`${srv.base}/api/admin/projects/bulk-lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sales-token' },
      body: JSON.stringify({
        projectIds: ['TLC-PRJ-DRAFT-P001A', 'PRJ-P001-PUB'],
        action: 'submit',
        reason: 'Field team batch verification submit',
      }),
    });
    assert.equal(salesBulkSubmit.status, 200);
    const bulkJson = await salesBulkSubmit.json();
    assert.deepEqual(bulkJson.succeeded, ['TLC-PRJ-DRAFT-P001A']);
    assert.equal(bulkJson.skipped.length, 1);

    // 6. Expanded V2 structured fields on PATCH /api/admin/projects/:id
    const patchV2 = await fetch(`${srv.base}/api/admin/projects/PRJ-P001-PUB`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-token' },
      body: JSON.stringify({
        overviewDescription: 'Institutional Grade A+ IT park with metro connectivity.',
        pincode: '411045',
        latitude: 18.5742,
        longitude: 73.7712,
        buildingGrade: 'Grade A+',
        greenCertification: 'IGBC Platinum',
        mahareraApplicable: 'Yes',
        ocStatus: 'Received',
        indicativeLeaseRate: '₹95–115/sq.ft.',
        camCharges: '₹14/sq.ft.',
      }),
    });
    assert.equal(patchV2.status, 200);
    const patched = (await patchV2.json()).project as DirectoryProject;
    assert.equal(patched.pincode, '411045');
    assert.equal(patched.buildingGrade, 'Grade A+');
    assert.equal(patched.mahareraApplicable, 'Yes');
    assert.equal(patched.ocStatus, 'Received');
    assert.equal(patched.camCharges, '₹14/sq.ft.');
  } finally {
    await srv.close();
  }
});

test('Recovery P001 UI SSR smoke check: Admin workspace, Developer panel & 5-step V2 fields render cleanly', () => {
  const adminAccount: UserAccount = {
    id: 'actor-super-p001',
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
  const caps = getProjectWorkspaceCapabilities(UserRole.SUPER_ADMIN, 'Active', 'admin');

  const workspaceHtml = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(AdminProjectManagementWorkspace, {
        onOpenPublicPreview: () => {},
      })
    )
  );
  assert.match(workspaceHtml, /Verification Pending/);
  assert.match(workspaceHtml, /Potential Duplicates/);
  assert.match(workspaceHtml, /Rows per page/);

  const devHtml = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(AdminDeveloperDirectoryPanel, {
        capabilities: caps,
        onFilterProjectsByDeveloper: () => {},
      })
    )
  );
  assert.match(devHtml, /Developer Directory &amp; Governance/);
  assert.match(devHtml, /Add Developer/);

  const step5Html = renderToStaticMarkup(
    React.createElement(ProjectFiveStepEditor, {
      mode: 'edit',
      initialStep: 5,
      project: BASE_PROJECTS[0],
      allProjects: BASE_PROJECTS,
      properties: SAMPLE_UNITS,
      centralMediaLibrary: SAMPLE_MEDIA,
      developers: [],
      microMarkets: [],
      accounts: [adminAccount],
      activeAccount: adminAccount,
      capabilities: caps,
      onClose: () => {},
      onSaved: () => {},
      onUpsertCentralMedia: async () => true,
      onApproveOrRejectMedia: async () => {},
      onSetProjectCoverMedia: async () => {},
    })
  );
  assert.match(step5Html, /Statutory Compliance &amp; Certificates/);
  assert.match(step5Html, /Commercial Rate Guidance/);
  assert.match(step5Html, /MahaRERA Applicable/);
});
