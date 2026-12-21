import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import type { ProjectCleanupAuditEntry, ProjectCleanupRecord } from '../server/projectCleanup.js';
import type { ProjectCleanupRepository } from '../server/projectCleanupRoute.js';
import type {
  ProjectFieldAuditEntry,
  ProjectMergePreparationPlan,
} from '../server/projectDirectoryV1.js';
import {
  buildCanonicalProjectSlug,
  evaluateProjectCompleteness,
  evaluateProjectDeletionEligibility,
  findProjectDuplicateCandidates,
} from '../server/projectDirectoryV1.js';

const CANONICAL_PUBLISHED: DirectoryProject = {
  id: 'tlc-prj-wtc-kharadi',
  canonicalSlug: 'world-trade-center-pune-kharadi',
  officialName: 'World Trade Center Pune',
  alternateName: 'WTC Kharadi',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100012345',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Ready to Move',
  expectedPossession: 'Immediate',
  areaRange: '1,200 – 45,000 sq.ft.',
  priceRange: '₹80 – ₹95 / sq.ft.',
  configurationsSummary: 'Grade A Offices',
  parkingRatioDetails: '1 car park per 1,000 sq.ft.',
  powerBackupDetails: '100% DG Backup',
  waterStpDetails: '24x7 Municipal + STP',
  liftDetails: '8 High-Speed Lifts',
  hvacDetails: 'Central Chiller HVAC',
  developerStockStatus: 'Available',
  builderPocName: 'CONFIDENTIAL_POC_NAME',
  builderPocPhone: '9822011122',
  publicationState: 'Published',
  provenance: 'directory',
};

const DUPLICATE_CANDIDATE_PROJECT: DirectoryProject = {
  id: 'tlc-prj-wtc-dup-candidate',
  officialName: 'World Trade Center Pune',
  developerId: '',
  developerName: '',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100012345',
  verificationStatus: 'Needs Review',
  constructionStatus: 'Ready to Move',
  expectedPossession: '',
  areaRange: '',
  priceRange: '',
  configurationsSummary: '',
  floorPlateDetails: '22,000 sq.ft. typical floor plate',
  publicationState: 'Published',
  provenance: 'directory',
};

const ARCHIVABLE_UNLINKED_PROJECT: DirectoryProject = {
  id: 'tlc-prj-unlinked-baner',
  officialName: 'Solitaire Commerce Plaza',
  developerId: 'dev-solitaire',
  developerName: 'Solitaire Group',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'Office',
  zone: 'West Pune',
  locality: 'Baner',
  reraNumber: 'P52100077889',
  verificationStatus: 'Portal Listed',
  constructionStatus: 'Under Construction',
  expectedPossession: 'Dec 2027',
  areaRange: '800 – 4,500 sq.ft.',
  priceRange: 'On Request',
  configurationsSummary: 'Boutique Offices',
  publicationState: 'Published',
  provenance: 'directory',
};

const PROTECTED_GEMINI_PROJECT: DirectoryProject = {
  id: 'tlc-prj-gemini-protected',
  officialName: 'EON Business Hub II',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100099112',
  verificationStatus: 'Portal Listed',
  constructionStatus: 'Completed',
  expectedPossession: 'Immediate',
  areaRange: '2,000 – 15,000 sq.ft.',
  priceRange: '',
  configurationsSummary: 'IT Offices',
  publicationState: 'Published',
  provenance: 'gemini',
};

const RESIDENTIAL_PROJECT: DirectoryProject = {
  ...ARCHIVABLE_UNLINKED_PROJECT,
  id: 'tlc-prj-res-hidden',
  officialName: 'Hidden Residential Towers',
  division: 'Residential',
  category: 'Residential',
};

const LINKED_PROPERTY: PropertyItem = {
  id: 'prop-wtc-1',
  propertyCode: 'TLC-WTC-401',
  dateAdded: '2026-12-20',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: CANONICAL_PUBLISHED.id,
  projectName: CANONICAL_PUBLISHED.officialName,
  location: CANONICAL_PUBLISHED.locality,
  towerName: 'Tower 1',
  unitNumber: '401',
  floor: '4th Floor',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_LEASE,
  carpetAreaSqFt: 1800,
  builtUpAreaSqFt: 2400,
  priceMode: 'public',
  priceOrRent: 180000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 180000,
  deposit: 720000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'TLC Admin',
  ownerName: 'CONFIDENTIAL_UNIT_OWNER',
  ownerPhone: '9800012345',
  source: 'Direct Owner',
  remarks: 'Prime office',
  images: [],
  submittedById: 'actor-admin',
  submittedByName: 'TLC Admin',
  submittedByRole: UserRole.SUPER_ADMIN,
  lastUpdated: '2026-12-20',
  approvalStatus: 'Approved',
};

const APPROVED_MEDIA: PropertyMediaItem = {
  id: 'cm-wtc-1',
  url: 'https://example.invalid/wtc-elevation.jpg',
  category: 'Building Elevation',
  scope: 'PROJECT',
  projectId: CANONICAL_PUBLISHED.id,
  projectName: CANONICAL_PUBLISHED.officialName,
  isCover: true,
  isProjectCover: true,
  approvedForPublic: true,
  approvalStatus: 'Approved',
  watermarked: true,
  uploadedBy: 'Field Ops',
  addedAt: '2026-12-20',
  approvedAt: '2026-12-20',
  approvedBy: 'TLC Admin',
};

const PENDING_MEDIA: PropertyMediaItem = {
  ...APPROVED_MEDIA,
  id: 'cm-wtc-pending',
  url: 'https://example.invalid/wtc-lobby.jpg',
  category: 'Reception Lobby',
  isCover: false,
  isProjectCover: false,
  approvedForPublic: false,
  approvalStatus: 'Pending Review',
  approvedAt: undefined,
  approvedBy: undefined,
};

async function startCycle1Server(options: {
  initialProjects?: DirectoryProject[];
  initialProperties?: PropertyItem[];
  initialMedia?: PropertyMediaItem[];
  initialContacts?: Record<string, Array<{ name: string; role: string; phone: string }>>;
} = {}) {
  const prevAuthEnv = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';

  const projects = new Map<string, DirectoryProject>(
    (
      options.initialProjects ?? [
        CANONICAL_PUBLISHED,
        DUPLICATE_CANDIDATE_PROJECT,
        ARCHIVABLE_UNLINKED_PROJECT,
        PROTECTED_GEMINI_PROJECT,
        RESIDENTIAL_PROJECT,
      ]
    ).map((p) => [p.id, structuredClone(p)])
  );
  const properties = (options.initialProperties ?? [LINKED_PROPERTY]).map((p) => structuredClone(p));
  const media = new Map<string, PropertyMediaItem>(
    (options.initialMedia ?? [APPROVED_MEDIA, PENDING_MEDIA]).map((m) => [m.id, structuredClone(m)])
  );
  const contactsByProject = new Map<string, Array<{ name: string; role: string; phone: string }>>(
    Object.entries(
      options.initialContacts ?? {
        [CANONICAL_PUBLISHED.id]: [{ name: 'Panchshil Leasing', role: 'Leasing manager', phone: '9822099988' }],
      }
    )
  );
  const fieldAuditLog: ProjectFieldAuditEntry[] = [];
  const governanceAuditLog: ProjectCleanupAuditEntry[] = [];
  const mergePlans: ProjectMergePreparationPlan[] = [];

  const cleanupRepo: ProjectCleanupRepository = {
    mutationsEnabled: true,
    async getProjectForCleanup(projectId: string): Promise<ProjectCleanupRecord | null> {
      const p = projects.get(projectId);
      if (!p) return null;
      const linkedPropertyCount = properties.filter((prop) => prop.projectId === p.id).length;
      return {
        id: p.id,
        officialName: p.officialName,
        division: p.division,
        publicationState: p.publicationState ?? 'Published',
        provenance: p.provenance ?? 'directory',
        archiveReason: p.archiveReason,
        linkedPropertyCount,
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
      return governanceAuditLog
        .filter((e) => !projectId || e.projectId === projectId)
        .slice(0, limit);
    },
  };

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    projectCleanupRepo: cleanupRepo,
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'super-admin-token') {
          return {
            id: 'actor-super-admin',
            email: 'super@example.invalid',
            name: 'Super Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'unverified-admin-token') {
          return {
            id: 'actor-unverified-admin',
            email: 'unverified@example.invalid',
            name: 'Unverified Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: false,
          };
        }
        if (token === 'manager-token') {
          return {
            id: 'actor-manager',
            email: 'manager@example.invalid',
            name: 'Commercial Manager',
            role: UserRole.COMMERCIAL_MANAGER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'sales-token') {
          return {
            id: 'actor-sales',
            email: 'sales@example.invalid',
            name: 'Sales Exec',
            role: UserRole.SALES_EXECUTIVE,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'broker-token') {
          return {
            id: 'actor-broker',
            email: 'broker@example.invalid',
            name: 'External Broker',
            role: UserRole.BROKER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        return null;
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
    media,
    fieldAuditLog,
    governanceAuditLog,
    mergePlans,
    close: async () => {
      if (prevAuthEnv === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
      else process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevAuthEnv;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('Cycle 1 additive migration contains strictly additive DDL, RLS, and zero destructive statements', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261221094500_project_directory_v1_foundation.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const executableSql = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  assert.match(executableSql, /ADD COLUMN IF NOT EXISTS canonical_slug/i);
  assert.match(executableSql, /CREATE TABLE IF NOT EXISTS public\.project_field_audit/i);
  assert.match(executableSql, /CREATE TABLE IF NOT EXISTS public\.project_merge_preparations/i);
  assert.match(executableSql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(executableSql, /REVOKE ALL ON TABLE public\.project_field_audit FROM PUBLIC, anon, authenticated/i);
  assert.doesNotMatch(executableSql, /\bTRUNCATE\b/i);
  assert.doesNotMatch(executableSql, /^\s*(DELETE\s+FROM|UPDATE\s+public\.)/im);
});

test('Cycle 1 RBAC, public search filters, canonical slug resolution, and contact privacy enforcement', async () => {
  const srv = await startCycle1Server();
  try {
    // 1. Public search hides Residential projects & private contacts, supports locality/media/completeness filters
    const pubSearch = await fetch(`${srv.base}/api/projects/search?locality=Kharadi&hasApprovedMedia=true&sort=completeness`);
    assert.equal(pubSearch.status, 200);
    const pubJson = await pubSearch.json();
    assert.equal(pubJson.total, 1);
    assert.equal(pubJson.items[0].id, CANONICAL_PUBLISHED.id);
    assert.equal(pubJson.items[0].canonicalSlug, 'world-trade-center-pune-kharadi');
    assert.equal(pubJson.items[0].linkedPropertyCount, 1);
    assert.equal(pubJson.items[0].approvedMediaCount, 1);
    assert.doesNotMatch(JSON.stringify(pubJson), /CONFIDENTIAL_POC_NAME|9822011122|9822099988/);

    // 2. Public project detail resolves via canonical slug and preserves public URLs + completeness
    const slugDetail = await fetch(`${srv.base}/api/public/projects/world-trade-center-pune-kharadi`);
    assert.equal(slugDetail.status, 200);
    const slugJson = await slugDetail.json();
    assert.equal(slugJson.project.id, CANONICAL_PUBLISHED.id);
    assert.equal(slugJson.project.canonicalSlug, 'world-trade-center-pune-kharadi');
    assert.ok(slugJson.completeness.score >= 80);
    assert.doesNotMatch(JSON.stringify(slugJson), /CONFIDENTIAL_POC_NAME|9822011122/);

    // 3. Unauthenticated & Broker denied on admin detail, audit, merge, delete
    for (const [method, url] of [
      ['GET', `/api/admin/projects/${CANONICAL_PUBLISHED.id}`],
      ['GET', `/api/admin/projects/${CANONICAL_PUBLISHED.id}/audit`],
      ['GET', `/api/admin/projects/${CANONICAL_PUBLISHED.id}/deletion-eligibility`],
      ['DELETE', `/api/admin/projects/${CANONICAL_PUBLISHED.id}`],
    ] as const) {
      const anon = await fetch(`${srv.base}${url}`, { method });
      assert.equal(anon.status, 401);
      const broker = await fetch(`${srv.base}${url}`, {
        method,
        headers: { Authorization: 'Bearer broker-token' },
      });
      assert.equal(broker.status, 403);
    }

    // 4. Sales staff sees project detail & contact count only (NO phone leakage); Super Admin sees private contacts & audit
    const salesDetail = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      headers: { Authorization: 'Bearer sales-token' },
    });
    assert.equal(salesDetail.status, 200);
    const salesJson = await salesDetail.json();
    assert.equal(salesJson.relationships.contacts.count, 1);
    assert.equal(salesJson.relationships.contacts.restricted, true);
    assert.equal(salesJson.auditHistory, undefined);
    assert.doesNotMatch(JSON.stringify(salesJson), /9822099988|9822011122|CONFIDENTIAL_POC_NAME/);

    const adminDetail = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    assert.equal(adminDetail.status, 200);
    const adminJson = await adminDetail.json();
    assert.equal(adminJson.relationships.contacts.count, 1);
    assert.equal(adminJson.relationships.contacts.items[0].phone, '9822099988');
    assert.equal(adminJson.relationships.media.approvedCount, 1);
    assert.equal(adminJson.relationships.media.pendingCount, 1);
    assert.equal(adminJson.identityLock.locked, true);

    // 5. Unverified token Super Admin rejected on verified-only governance endpoints
    const unverifiedAudit = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/audit`, {
      headers: { Authorization: 'Bearer unverified-admin-token' },
    });
    assert.equal(unverifiedAudit.status, 401);
  } finally {
    await srv.close();
  }
});

test('Cycle 1 publication lifecycle: Draft -> Submit -> Return for Correction -> Edit -> Approve -> Publish -> Unpublish with field audit & bypass denial', async () => {
  const srv = await startCycle1Server();
  try {
    const authJson = (token: string, body?: unknown) => ({
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    // 1. Create Draft with canonicalSlug and create_draft audit
    const createRes = await fetch(
      `${srv.base}/api/admin/projects`,
      {
        method: 'POST',
        ...authJson('super-admin-token', {
          officialName: 'Koregaon Commerce Tower',
          developerName: 'Koregaon Estates',
          locality: 'Koregaon Park',
          constructionStatus: 'Under Construction',
          expectedPossession: 'Q4 2028',
        }),
      }
    );
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).project as DirectoryProject;
    assert.ok(created.id.startsWith('TLC-PRJ-DRAFT-'));
    assert.equal(created.canonicalSlug, 'koregaon-commerce-tower-koregaon-park');

    // Draft is private on public search
    const pubBefore = await fetch(`${srv.base}/api/projects/search?q=Koregaon`);
    assert.equal((await pubBefore.json()).total, 0);

    // 2. Direct publish bypass from Draft is denied (409)
    const bypassPublish = await fetch(`${srv.base}/api/admin/projects/${created.id}/publish`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'Trying to skip review' }),
    });
    assert.equal(bypassPublish.status, 400);

    // 3. Submit for review (Draft -> Under Review)
    const submit1 = await fetch(`${srv.base}/api/admin/projects/${created.id}/submit`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'Initial draft ready for verification' }),
    });
    assert.equal(submit1.status, 200);
    assert.equal((await submit1.json()).state, 'Under Review');

    // 4. Return for correction (Under Review -> Returned for Correction)
    const ret = await fetch(`${srv.base}/api/admin/projects/${created.id}/return-for-correction`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'Add MahaRERA registration number' }),
    });
    assert.equal(ret.status, 200);
    assert.equal((await ret.json()).state, 'Returned for Correction');

    // 5. Update draft in Returned for Correction state (resets to Draft) — cannot mutate draft officialName
    const illegalRename = await fetch(`${srv.base}/api/admin/projects/${created.id}`, {
      method: 'PATCH',
      ...authJson('super-admin-token', { officialName: 'Renamed Draft' }),
    });
    assert.equal(illegalRename.status, 409);
    assert.equal((await illegalRename.json()).code, 'DRAFT_IDENTITY_IMMUTABLE');

    const editDraft = await fetch(`${srv.base}/api/admin/projects/${created.id}`, {
      method: 'PATCH',
      ...authJson('super-admin-token', {
        reraNumber: 'P52100054321',
        floorPlateDetails: '18,000 sq.ft. built-up',
      }),
    });
    assert.equal(editDraft.status, 200);

    // 6. Resubmit -> Approve (rejects invalid evidence, accepts direct HTTPS URL) -> Publish
    assert.equal(
      (
        await fetch(`${srv.base}/api/admin/projects/${created.id}/submit`, {
          method: 'POST',
          ...authJson('super-admin-token', { reason: 'Added MahaRERA and floor plate' }),
        })
      ).status,
      200
    );

    const badEvidence = await fetch(`${srv.base}/api/admin/projects/${created.id}/approve`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'http://insecure.invalid?x=1' }),
    });
    assert.equal(badEvidence.status, 400);

    const approve = await fetch(`${srv.base}/api/admin/projects/${created.id}/approve`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'https://maharera.maharashtra.gov.in/project/p52100054321' }),
    });
    assert.equal(approve.status, 200);
    assert.equal((await approve.json()).state, 'Approved');

    const publish = await fetch(`${srv.base}/api/admin/projects/${created.id}/publish`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'Verified against MahaRERA and developer brochure' }),
    });
    assert.equal(publish.status, 200);
    assert.equal((await publish.json()).state, 'Published');

    // Now visible publicly via canonical slug
    const pubAfter = await fetch(`${srv.base}/api/public/projects/koregaon-commerce-tower-koregaon-park`);
    assert.equal(pubAfter.status, 200);

    // 7. Unpublish (Published -> Withdrawn) removes from public search while preserving ID & audit trail
    const unpub = await fetch(`${srv.base}/api/admin/projects/${created.id}/unpublish`, {
      method: 'POST',
      ...authJson('super-admin-token', { reason: 'Temporarily withdrawn pending updated brochure' }),
    });
    assert.equal(unpub.status, 200);
    assert.equal((await unpub.json()).state, 'Withdrawn');

    const pubAfterUnpub = await fetch(`${srv.base}/api/public/projects/koregaon-commerce-tower-koregaon-park`);
    assert.equal(pubAfterUnpub.status, 404);

    // 8. Field-level audit trail captured every step
    const auditRes = await fetch(`${srv.base}/api/admin/projects/${created.id}/audit`, {
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    assert.equal(auditRes.status, 200);
    const auditActions = ((await auditRes.json()).items as ProjectFieldAuditEntry[]).map((e) => e.action);
    for (const expectedAction of ['create_draft', 'submit_review', 'return_for_correction', 'update_draft', 'approve', 'publish', 'unpublish']) {
      assert.ok(auditActions.includes(expectedAction as any), `Expected audit action ${expectedAction}`);
    }
  } finally {
    await srv.close();
  }
});

test('Cycle 1 identity locking protects published & linked projects, with audited Super Admin override', async () => {
  const srv = await startCycle1Server();
  try {
    // 1. Non-identity spec update succeeds on published linked project and logs field diff
    const specPatch = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ floorPlateDetails: '24,500 sq.ft. built-up' }),
    });
    assert.equal(specPatch.status, 200);

    // 2. Protected identity change without explicit override fails with 409 PROJECT_IDENTITY_LOCKED
    const lockedPatch = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ officialName: 'WTC Pune Renamed' }),
    });
    assert.equal(lockedPatch.status, 409);
    const lockedBody = await lockedPatch.json();
    assert.equal(lockedBody.code, 'PROJECT_IDENTITY_LOCKED');
    assert.deepEqual(lockedBody.fields, ['officialName']);

    // 3. Even with identity override, duplicate MahaRERA collision is still rejected (409)
    const dupOverride = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        officialName: 'World Trade Center Pune Tower Complex',
        confirmIdentityChange: true,
        identityOverrideReason: 'Official MahaRERA title amendment confirmed',
      }),
    });
    assert.equal(dupOverride.status, 409);

    // 4. Explicit Super Admin identity override on non-duplicate published project succeeds and logs identity_override audit
    const overridePatch = await fetch(`${srv.base}/api/admin/projects/${ARCHIVABLE_UNLINKED_PROJECT.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        officialName: 'Solitaire Commerce Plaza Phase 1',
        confirmIdentityChange: true,
        identityOverrideReason: 'Official MahaRERA title amendment confirmed',
      }),
    });
    assert.equal(overridePatch.status, 200);
    const auditRes = await fetch(`${srv.base}/api/admin/projects/${ARCHIVABLE_UNLINKED_PROJECT.id}/audit`, {
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    const auditItems = (await auditRes.json()).items as ProjectFieldAuditEntry[];
    assert.equal(auditItems[0].action, 'identity_override');
    assert.equal(auditItems[0].reason, 'Official MahaRERA title amendment confirmed');
  } finally {
    await srv.close();
  }
});

test('Cycle 1 duplicate comparison, controlled non-destructive merge preparation, media approval, archive/restore, and unsafe deletion prevention', async () => {
  const srv = await startCycle1Server();
  try {
    // 1. Duplicate candidate detection finds exact RERA + name/locality duplicate
    const dupRes = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/duplicates`, {
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    assert.equal(dupRes.status, 200);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.candidates[0].projectId, DUPLICATE_CANDIDATE_PROJECT.id);
    assert.equal(dupJson.candidates[0].confidence, 'high');

    // 2. Side-by-side comparison recommends canonical project with linked units & media
    const cmpRes = await fetch(`${srv.base}/api/admin/projects/duplicates/compare`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sales-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        primaryId: CANONICAL_PUBLISHED.id,
        candidateId: DUPLICATE_CANDIDATE_PROJECT.id,
      }),
    });
    assert.equal(cmpRes.status, 200);
    const cmpJson = await cmpRes.json();
    assert.equal(cmpJson.comparison.recommendedCanonicalId, CANONICAL_PUBLISHED.id);
    assert.equal(cmpJson.comparison.primary.linkedPropertyCount, 1);
    assert.ok(cmpJson.comparison.fields.some((f: any) => f.field === 'floorPlateDetails' && f.differs));

    // 3. Controlled merge preparation creates non-destructive plan & preserves both records
    const mergePrep = await fetch(`${srv.base}/api/admin/projects/merge-prepare`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceProjectId: DUPLICATE_CANDIDATE_PROJECT.id,
        targetProjectId: CANONICAL_PUBLISHED.id,
        reason: 'Consolidate duplicate Kharadi WTC record into verified canonical record',
      }),
    });
    assert.equal(mergePrep.status, 201);
    const plan = (await mergePrep.json()).plan as ProjectMergePreparationPlan;
    assert.equal(plan.planSnapshot.nonDestructive, true);
    assert.equal(plan.planSnapshot.readyForControlledExecution, true);
    assert.ok(
      plan.planSnapshot.fieldConsolidationPreview.some(
        (f) => f.field === 'floorPlateDetails' && f.sourceValue === '22,000 sq.ft. typical floor plate'
      )
    );
    // Both projects still exist untouched
    assert.ok(srv.projects.has(DUPLICATE_CANDIDATE_PROJECT.id));
    assert.ok(srv.projects.has(CANONICAL_PUBLISHED.id));

    const listPlans = await fetch(`${srv.base}/api/admin/projects/merge-preparations`, {
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    assert.equal(listPlans.status, 200);
    assert.equal((await listPlans.json()).count, 1);

    // 4. Project-scoped media approval (Manager allowed, Broker denied)
    const brokerMedia = await fetch(
      `${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/media/${PENDING_MEDIA.id}/approval`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer broker-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(brokerMedia.status, 403);

    const mgrMedia = await fetch(
      `${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/media/${PENDING_MEDIA.id}/approval`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer manager-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'Approved', reason: 'Verified elevation photo' }),
      }
    );
    assert.equal(mgrMedia.status, 200);
    assert.equal(srv.media.get(PENDING_MEDIA.id)?.approvedForPublic, true);

    // 5. Archive & restore: linked and Gemini-provenance projects are protected (409); unlinked directory project archives & restores cleanly
    const archiveLinked = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/archive`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Should fail due to linked unit' }),
    });
    assert.equal(archiveLinked.status, 409);

    const archiveGemini = await fetch(`${srv.base}/api/admin/projects/${PROTECTED_GEMINI_PROJECT.id}/archive`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Should fail due to gemini provenance' }),
    });
    assert.equal(archiveGemini.status, 409);

    const archiveOk = await fetch(`${srv.base}/api/admin/projects/${ARCHIVABLE_UNLINKED_PROJECT.id}/archive`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Deprecated duplicate entry' }),
    });
    assert.equal(archiveOk.status, 200);
    assert.equal(srv.projects.get(ARCHIVABLE_UNLINKED_PROJECT.id)?.publicationState, 'Archived');

    const restoreOk = await fetch(`${srv.base}/api/admin/projects/${ARCHIVABLE_UNLINKED_PROJECT.id}/restore`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-admin-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Restored after confirmation' }),
    });
    assert.equal(restoreOk.status, 200);
    assert.equal(srv.projects.get(ARCHIVABLE_UNLINKED_PROJECT.id)?.publicationState, 'Published');

    // 6. Safe deletion eligibility & unsafe deletion prevention (409 + audit, zero deletion)
    const delElig = await fetch(
      `${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}/deletion-eligibility`,
      { headers: { Authorization: 'Bearer super-admin-token' } }
    );
    assert.equal(delElig.status, 200);
    const delEligJson = await delElig.json();
    assert.equal(delEligJson.eligibility.eligible, false);
    assert.ok(delEligJson.eligibility.linkedPropertyCount >= 1);
    assert.ok(delEligJson.eligibility.linkedMediaCount >= 1);
    assert.ok(delEligJson.eligibility.linkedContactCount >= 1);

    const delAttempt = await fetch(`${srv.base}/api/admin/projects/${CANONICAL_PUBLISHED.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer super-admin-token' },
    });
    assert.equal(delAttempt.status, 409);
    assert.equal((await delAttempt.json()).code, 'UNSAFE_PROJECT_DELETION');
    assert.ok(srv.projects.has(CANONICAL_PUBLISHED.id));
    assert.ok(srv.fieldAuditLog.some((e) => e.projectId === CANONICAL_PUBLISHED.id && e.action === 'delete_blocked'));
  } finally {
    await srv.close();
  }
});

test('Cycle 1 pure helpers: canonical slug, completeness scoring without fabrication, duplicate detection, and deletion eligibility', () => {
  assert.equal(buildCanonicalProjectSlug(CANONICAL_PUBLISHED), 'world-trade-center-pune-kharadi');

  const sparse = evaluateProjectCompleteness(DUPLICATE_CANDIDATE_PROJECT, {
    approvedMediaCount: 0,
    linkedPropertyCount: 0,
  });
  assert.equal(sparse.tier, 'Incomplete');
  assert.ok(sparse.missingRequiredFields.includes('developerName'));
  assert.ok(sparse.missingRecommendedFields.includes('approvedProjectMedia'));

  const dups = findProjectDuplicateCandidates(CANONICAL_PUBLISHED, [
    CANONICAL_PUBLISHED,
    DUPLICATE_CANDIDATE_PROJECT,
    ARCHIVABLE_UNLINKED_PROJECT,
    RESIDENTIAL_PROJECT,
  ]);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].projectId, DUPLICATE_CANDIDATE_PROJECT.id);

  const geminiDel = evaluateProjectDeletionEligibility(PROTECTED_GEMINI_PROJECT, {
    linkedPropertyCount: 0,
    linkedMediaCount: 0,
    linkedContactCount: 0,
  });
  assert.equal(geminiDel.eligible, false);
  assert.ok(geminiDel.blockers.some((b) => /protected provenance/i.test(b)));
});
