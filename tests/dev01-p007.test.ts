import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type BrokerProfile,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  ADDITIVE_MIGRATION_MANIFEST,
  evaluateAdditiveMigrationAudit,
} from '../server/db.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { tlcApi, setInMemoryAccessToken } from '../src/lib/apiClient.js';

const BASE_PROJECT: DirectoryProject = {
  id: 'prj-wtc-kharadi',
  officialName: 'World Trade Center Pune',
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
  priceRange: '₹75 – ₹95 / sq.ft.',
  configurationsSummary: 'Grade A Offices',
  publicationState: 'Published',
};

function makeBroker(overrides: Partial<BrokerProfile> = {}): BrokerProfile {
  return {
    id: 'BRK-1',
    name: 'Broker Alpha',
    company: 'Alpha Spaces',
    phone: '9822011111',
    whatsappPhone: '9822011111',
    email: 'alpha@example.invalid',
    reraNumber: 'A52100000001',
    segments: ['Commercial'],
    directorySheet: 'Commercial Brokers',
    workingLocations: ['Kharadi'],
    specializations: ['Office Leasing'],
    associatedProjects: ['World Trade Center Pune'],
    contactSharingEnabled: false,
    verificationStatus: 'Unclaimed',
    accessStatus: 'Active',
    claimStatus: 'None',
    dataSource: 'Master Sheet Snapshot',
    createdAt: '2026-12-23',
    updatedAt: '2026-12-23',
    ...overrides,
  };
}

async function startTestServer() {
  const rows = new Map<string, PropertyItem>();
  const brokers = new Map<string, BrokerProfile>([
    [
      'BRK-PENDING-CLAIM',
      makeBroker({
        id: 'BRK-PENDING-CLAIM',
        name: 'Pending Claim Broker',
        verificationStatus: 'Pending Verification',
        claimStatus: 'Pending Review',
        claimRequest: {
          accountId: 'user-broker-claimant',
          requesterName: 'Pending Claim Broker',
          requesterPhone: '9822011111',
          requesterEmail: 'claimant@example.invalid',
          company: 'Claimant LLP',
          reraNumber: 'A52100000099',
          otpVerified: true,
          requestedAt: '2026-12-23',
        },
      }),
    ],
    [
      'BRK-VERIFIED',
      makeBroker({
        id: 'BRK-VERIFIED',
        name: 'Verified Broker',
        phone: '9822022222',
        claimedByAccountId: 'acct-verified-1',
        verificationStatus: 'Verified',
        claimStatus: 'Approved',
        verifiedAt: '2026-12-20',
        verifiedBy: 'Admin One',
      }),
    ],
    [
      'BRK-VERIFIED-2',
      makeBroker({
        id: 'BRK-VERIFIED-2',
        name: 'Second Verified Broker',
        phone: '9822033333',
        claimedByAccountId: 'acct-verified-2',
        verificationStatus: 'Verified',
        claimStatus: 'Approved',
        verifiedAt: '2026-12-20',
        verifiedBy: 'Admin One',
      }),
    ],
    [
      'BRK-UNCLAIMED-PRIMARY',
      makeBroker({
        id: 'BRK-UNCLAIMED-PRIMARY',
        name: 'Unclaimed Primary',
        company: '',
        phone: '9822044444',
        verificationStatus: 'Unclaimed',
        claimStatus: 'None',
      }),
    ],
    [
      'BRK-UNCLAIMED-TEMP',
      makeBroker({
        id: 'BRK-UNCLAIMED-TEMP',
        name: 'Unclaimed Duplicate',
        phone: '9822055555',
        verificationStatus: 'Unclaimed',
        claimStatus: 'None',
      }),
    ],
  ]);
  const auditLogs: Array<{ action: string; resourceId: string; metadata?: Record<string, unknown> }> = [];

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'admin-active') {
          return {
            id: 'actor-admin',
            email: 'admin@example.invalid',
            name: 'TLC Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'admin-suspended') {
          return {
            id: 'actor-admin-susp',
            email: 'suspended@example.invalid',
            name: 'Suspended Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Suspended',
            tokenVerified: true,
          };
        }
        if (token === 'broker-active') {
          return {
            id: 'actor-broker-1',
            email: 'broker@example.invalid',
            name: 'Broker One',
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
      listUserProfiles: async () => [
        {
          userId: 'actor-admin',
          email: 'admin@example.invalid',
          name: 'TLC Admin',
          phone: '9822000001',
          role: UserRole.SUPER_ADMIN,
          status: 'Active',
        },
      ],
      listProjects: async () => [BASE_PROJECT],
      listProperties: async () => [...rows.values()],
      listCentralMedia: async () => [],
      getPropertyByIdOrCode: async (idOrCode: string) =>
        [...rows.values()].find((p) => p.id === idOrCode || p.propertyCode === idOrCode) ?? null,
      createPropertyWithAudit: async (item: PropertyItem) => {
        const persisted = structuredClone(item);
        rows.set(persisted.id, persisted);
        return persisted;
      },
      commitPropertyChange: async (_old: PropertyItem, item: PropertyItem) => {
        const persisted = structuredClone(item);
        rows.set(persisted.id, persisted);
        return persisted;
      },
      listBrokerProfiles: async () => [...brokers.values()],
      getBrokerProfile: async (id: string) => {
        const found = brokers.get(id);
        return found ? structuredClone(found) : null;
      },
      upsertBrokerProfile: async (profile: BrokerProfile) => {
        const persisted = structuredClone(profile);
        brokers.set(persisted.id, persisted);
        return persisted;
      },
      deleteBrokerProfile: async (id: string) => brokers.delete(id),
      recordAuditLog: async (entry: { action: string; resourceId: string; metadata?: Record<string, unknown> }) => {
        auditLogs.push(entry);
      },
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    base: `http://127.0.0.1:${address.port}`,
    brokers,
    auditLogs,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('ADDITIVE_MIGRATION_MANIFEST matches supabase/migrations files 1:1 and audits schema/RLS parity', () => {
  const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  assert.equal(files.length, ADDITIVE_MIGRATION_MANIFEST.length);
  const prefixes = new Set<string>();
  for (let i = 0; i < files.length; i++) {
    assert.equal(ADDITIVE_MIGRATION_MANIFEST[i].file, files[i]);
    const prefix = files[i].split('_')[0];
    assert.equal(prefixes.has(prefix), false, `Duplicate migration prefix ${prefix}`);
    prefixes.add(prefix);
  }

  // Partial live DB: baseline + #1-#2 applied, #3-#15 missing
  const partialAudit = evaluateAdditiveMigrationAudit(
    new Set(['tlc_metrics.project_contacts', 'tlc_metrics.sourcing_requests', 'public.tlc_projects']),
    { tlc_projects: [{ column: 'id', type: 'text' }] },
    new Set(['tlc_metrics.project_contacts', 'tlc_metrics.sourcing_requests'])
  );
  assert.equal(partialAudit.totalMigrations, ADDITIVE_MIGRATION_MANIFEST.length);
  assert.equal(partialAudit.appliedCount, 2);
  assert.equal(partialAudit.pendingCount, ADDITIVE_MIGRATION_MANIFEST.length - 2);
  assert.equal(partialAudit.migrations[2].file, '20261218220500_project_governance_audit.sql');
  assert.equal(partialAudit.migrations[2].applied, false);
  assert.deepEqual(partialAudit.migrations[2].tablesMissing, ['public.project_governance_audit']);
  assert.ok(partialAudit.migrations[2].columnsMissing.includes('tlc_projects.publication_state'));

  // Full migration parity with missing RLS detected on #15
  const fullTables = new Set<string>(['public.tlc_projects']);
  const fullRls = new Set<string>();
  const tableCols: Record<string, Array<{ column: string; type: string }>> = {};
  for (const m of ADDITIVE_MIGRATION_MANIFEST) {
    for (const t of m.requiredTables) fullTables.add(`${t.schema}.${t.table}`);
    for (const c of m.requiredColumns ?? []) {
      tableCols[c.table] = tableCols[c.table] ?? [];
      tableCols[c.table].push({ column: c.column, type: 'text' });
    }
    for (const r of m.rlsTables ?? []) {
      if (m.order !== 15) fullRls.add(`${r.schema}.${r.table}`);
    }
  }
  const missingRlsAudit = evaluateAdditiveMigrationAudit(
    fullTables,
    tableCols,
    fullRls
  );
  assert.equal(missingRlsAudit.appliedCount, ADDITIVE_MIGRATION_MANIFEST.length - 1);
  assert.equal(missingRlsAudit.pendingCount, 1);
  assert.deepEqual(missingRlsAudit.migrations[14].rlsMissing, [
    'public.tlc_residential_exchange_aggregates',
  ]);
});

test('POST /api/properties with X-TLC-Enforce-Completeness=1 requires commercial propertyType for non-draft listings while keeping Drafts unblocked', async () => {
  const srv = await startTestServer();
  try {
    const missingSubtype = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer broker-active',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        projectName: BASE_PROJECT.officialName,
        location: BASE_PROJECT.locality,
        carpetAreaSqFt: 1200,
        priceOrRent: 96000,
        approvalStatus: 'Pending Review',
      }),
    });
    assert.equal(missingSubtype.status, 400);
    const missingJson = await missingSubtype.json();
    assert.equal(missingJson.code, 'INVALID_COMMERCIAL_SUBTYPE');

    const draftWithoutSubtype = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer broker-active',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        projectName: BASE_PROJECT.officialName,
        location: BASE_PROJECT.locality,
        carpetAreaSqFt: 1200,
        priceOrRent: 96000,
        approvalStatus: 'Draft',
      }),
    });
    assert.equal(draftWithoutSubtype.status, 201);
    const draftJson = await draftWithoutSubtype.json();
    assert.equal(draftJson.item.approvalStatus, 'Draft');
  } finally {
    await srv.close();
  }
});

test('Super Admin users & broker verification/governance routes enforce Active status, enum validation, reason auditing, and claim-safe merge/delete', async () => {
  const srv = await startTestServer();
  try {
    // 1. Suspended admin is denied across /api/admin/users and /api/admin/brokers/*
    for (const [method, url, body] of [
      ['GET', `${srv.base}/api/admin/users`, undefined],
      ['PATCH', `${srv.base}/api/admin/brokers/BRK-PENDING-CLAIM/claim`, { decision: 'Rejected', reason: 'test' }],
      ['PATCH', `${srv.base}/api/admin/brokers/BRK-VERIFIED/governance`, { accessStatus: 'Suspended' }],
      ['POST', `${srv.base}/api/admin/brokers/merge`, { primaryId: 'BRK-UNCLAIMED-PRIMARY', duplicateId: 'BRK-UNCLAIMED-TEMP' }],
      ['DELETE', `${srv.base}/api/admin/brokers/BRK-UNCLAIMED-TEMP`, undefined],
    ] as const) {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: 'Bearer admin-suspended',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(res.status, 403, `Expected 403 for suspended admin on ${method} ${url}`);
    }

    // 2. Claim rejection preserves reason in audit metadata
    const rejectRes = await fetch(`${srv.base}/api/admin/brokers/BRK-PENDING-CLAIM/claim`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ decision: 'Rejected', reason: 'RERA document unreadable' }),
    });
    assert.equal(rejectRes.status, 200);
    const rejectAudit = srv.auditLogs.find((a) => a.action === 'ADMIN_REJECT_BROKER_CLAIM');
    assert.equal(rejectAudit?.metadata?.reason, 'RERA document unreadable');

    // 3. Governance validates enums and clears verifiedAt/verifiedBy when unverified
    const badStatus = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/governance`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ verificationStatus: 'ArbitraryStatus' }),
    });
    assert.equal(badStatus.status, 400);
    assert.equal((await badStatus.json()).code, 'INVALID_VERIFICATION_STATUS');

    const badAccess = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/governance`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accessStatus: 'Banned' }),
    });
    assert.equal(badAccess.status, 400);
    assert.equal((await badAccess.json()).code, 'INVALID_ACCESS_STATUS');

    const downgrade = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/governance`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ verificationStatus: 'Pending Verification' }),
    });
    assert.equal(downgrade.status, 200);
    const downgradedBroker = srv.brokers.get('BRK-VERIFIED');
    assert.equal(downgradedBroker?.verificationStatus, 'Pending Verification');
    assert.equal(downgradedBroker?.verifiedAt, undefined);
    assert.equal(downgradedBroker?.verifiedBy, undefined);

    // 4. Merge blocks conflicting claimed accounts (409) and adopts claimed duplicate into unclaimed primary
    const conflictMerge = await fetch(`${srv.base}/api/admin/brokers/merge`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        primaryId: 'BRK-VERIFIED',
        duplicateId: 'BRK-VERIFIED-2',
      }),
    });
    assert.equal(conflictMerge.status, 409);
    assert.equal((await conflictMerge.json()).code, 'CLAIM_CONFLICT');

    const adoptMerge = await fetch(`${srv.base}/api/admin/brokers/merge`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-active',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        primaryId: 'BRK-UNCLAIMED-PRIMARY',
        duplicateId: 'BRK-VERIFIED-2',
      }),
    });
    assert.equal(adoptMerge.status, 200);
    const mergedPrimary = srv.brokers.get('BRK-UNCLAIMED-PRIMARY');
    assert.equal(mergedPrimary?.claimedByAccountId, 'acct-verified-2');
    assert.equal(mergedPrimary?.verificationStatus, 'Verified');
    assert.equal(srv.brokers.has('BRK-VERIFIED-2'), false);

    // 5. Delete blocks claimed/verified brokers without explicit confirmClaimedDelete=1, allows unclaimed
    const blockedDelete = await fetch(`${srv.base}/api/admin/brokers/BRK-UNCLAIMED-PRIMARY`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-active' },
    });
    assert.equal(blockedDelete.status, 409);
    assert.equal((await blockedDelete.json()).code, 'CLAIMED_BROKER_DELETE_BLOCKED');

    const unclaimedDelete = await fetch(`${srv.base}/api/admin/brokers/BRK-UNCLAIMED-TEMP`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-active' },
    });
    assert.equal(unclaimedDelete.status, 200);

    const confirmedDelete = await fetch(
      `${srv.base}/api/admin/brokers/BRK-UNCLAIMED-PRIMARY?confirmClaimedDelete=1`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-active' },
      }
    );
    assert.equal(confirmedDelete.status, 200);
  } finally {
    await srv.close();
  }
});

test('tlcApi.createProperty and updateProperty forward P0 completeness, duplicate, and distinct-unit override headers', async () => {
  const originalFetch = globalThis.fetch;
  const captured: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const hdrs = new Headers(init?.headers);
    const normalized: Record<string, string> = {};
    hdrs.forEach((v, k) => {
      normalized[k.toLowerCase()] = v;
    });
    captured.push({
      url: String(input),
      method: String(init?.method || 'GET'),
      headers: normalized,
    });
    return new Response(
      JSON.stringify({
        ok: true,
        item: {
          id: 'prop-1',
          propertyCode: 'TLC-1',
          portfolio: 'Commercial',
          tab: InventoryTab.OFFICE_LEASE,
          transactionType: 'Lease',
          projectName: 'World Trade Center Pune',
          location: 'Kharadi',
          carpetAreaSqFt: 1200,
          priceOrRent: 100000,
          furnishing: FurnishingType.FURNISHED,
          availabilityStatus: AvailabilityStatus.AVAILABLE,
          verificationStatus: VerificationStatus.PENDING,
          archiveStatus: ArchiveStatus.ACTIVE,
          images: [],
          lastUpdated: '2026-12-24',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  setInMemoryAccessToken('test-token');
  try {
    await tlcApi.createProperty({ projectName: 'World Trade Center Pune' }, false, {
      enforceCompleteness: true,
      enforceDuplicateCheck: true,
      confirmDistinctUnit: false,
    });
    await tlcApi.updateProperty('prop-1', { unitNumber: '504' }, true, {
      enforceCompleteness: true,
      enforceDuplicateCheck: true,
      confirmDistinctUnit: true,
    });

    assert.equal(captured.length, 2);
    assert.equal(captured[0].headers['x-tlc-enforce-completeness'], '1');
    assert.equal(captured[0].headers['x-tlc-enforce-duplicate-check'], '1');
    assert.equal(captured[0].headers['x-tlc-confirm-distinct-unit'], undefined);

    assert.equal(captured[1].headers['x-tlc-publish'], '1');
    assert.equal(captured[1].headers['x-tlc-enforce-completeness'], '1');
    assert.equal(captured[1].headers['x-tlc-enforce-duplicate-check'], '1');
    assert.equal(captured[1].headers['x-tlc-confirm-distinct-unit'], '1');
  } finally {
    setInMemoryAccessToken(null);
    globalThis.fetch = originalFetch;
  }
});
