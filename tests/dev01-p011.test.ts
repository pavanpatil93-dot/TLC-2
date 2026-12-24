import test from 'node:test';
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
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { ADDITIVE_MIGRATION_MANIFEST } from '../server/db.js';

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
  publicationState: 'Published',
  dataQualityFlagged: true,
};

const DRAFT_PROJECT: DirectoryProject = {
  ...BASE_PROJECT,
  id: 'TLC-PRJ-DRAFT-001',
  officialName: 'Unpublished Private Draft Project',
  publicationState: 'Draft',
};

const MERGED_PROJECT: DirectoryProject = {
  ...BASE_PROJECT,
  id: 'prj-wtc-dup',
  officialName: 'WTC Duplicate Tower',
  mergedIntoProjectId: 'prj-wtc-kharadi',
};

const EXISTING_SALE_UNIT: PropertyItem = {
  id: 'prop-sale-502',
  propertyCode: 'OO-502',
  dateAdded: '2026-12-20',
  tab: InventoryTab.OFFICE_OUTRIGHT,
  portfolio: 'Commercial',
  transactionType: 'Sale',
  projectId: BASE_PROJECT.id,
  projectName: BASE_PROJECT.officialName,
  location: BASE_PROJECT.locality,
  towerName: 'Tower 1',
  unitNumber: '502',
  floor: '5',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_OUTRIGHT,
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2025,
  priceMode: 'public',
  priceOrRent: 18500000,
  askingPriceUnit: 'INR',
  priceSale: 18500000,
  rent: null,
  deposit: null,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'TLC Admin',
  ownerName: 'CONFIDENTIAL_OWNER',
  ownerPhone: '9822098220',
  source: 'Direct Owner',
  remarks: 'Existing sale listing for unit 502',
  images: [],
  submittedById: 'actor-owner-1',
  submittedByName: 'Owner One',
  submittedByRole: UserRole.OWNER,
  lastUpdated: '2026-12-20',
  approvalStatus: 'Approved',
};

const INCOMPLETE_SUBTYPE_DRAFT: PropertyItem = {
  ...EXISTING_SALE_UNIT,
  id: 'prop-draft-subtype',
  propertyCode: 'LO-DRAFT-901',
  tab: InventoryTab.OFFICE_LEASE,
  transactionType: 'Lease',
  unitNumber: '901',
  floor: '9',
  propertyType: '',
  subType: InventoryTab.OFFICE_LEASE,
  priceOrRent: 145000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 145000,
  depositText: '6 months',
  availabilityStatus: AvailabilityStatus.NOT_CONFIRMED,
  verificationStatus: VerificationStatus.PENDING,
  approvalStatus: 'Draft',
  lastVerifiedDate: '',
  verifiedBy: '',
  mediaItems: [
    {
      id: 'media-draft-1',
      url: 'https://cdn.example.invalid/unit-901.jpg',
      category: 'Actual Office Interiors',
      scope: 'UNIT',
      propertyId: 'prop-draft-subtype',
      propertyCode: 'LO-DRAFT-901',
      isCover: true,
      approvedForPublic: false,
      approvalStatus: 'Pending Review',
      watermarked: true,
      addedAt: '2026-12-24',
    },
  ],
};

async function startTestServer(initialProperties: PropertyItem[] = [EXISTING_SALE_UNIT]) {
  const rows = new Map<string, PropertyItem>(initialProperties.map((p) => [p.id, structuredClone(p)]));
  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'admin-verified') {
          return {
            id: 'actor-admin-1',
            email: 'admin@theleasingcompany.in',
            name: 'TLC Admin',
            phone: '9822000001',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            division: 'All Businesses',
            authProvider: 'staff',
            tokenVerified: true,
          };
        }
        if (token === 'admin-unverified') {
          return {
            id: 'actor-admin-unv',
            email: 'unverified@theleasingcompany.in',
            name: 'Unverified Admin',
            phone: '9822000002',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            division: 'All Businesses',
            authProvider: 'staff',
            tokenVerified: false,
          };
        }
        if (token === 'owner-verified') {
          return {
            id: 'actor-owner-1',
            email: 'owner@example.invalid',
            name: 'Owner One',
            phone: '9822098220',
            role: UserRole.OWNER,
            status: 'Active',
            division: 'External Portal',
            authProvider: 'email',
            tokenVerified: true,
          };
        }
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => Array.from(rows.values()),
      getPropertyByIdOrCode: async (idOrCode: string) => {
        const key = idOrCode.trim().toLowerCase();
        for (const p of rows.values()) {
          if (p.id.toLowerCase() === key || p.propertyCode.toLowerCase() === key) return p;
        }
        return null;
      },
      createPropertyWithAudit: async (item: PropertyItem, _audit: unknown, companion?: PropertyItem) => {
        rows.set(item.id, structuredClone(item));
        if (companion) rows.set(companion.id, structuredClone(companion));
        return item;
      },
      commitPropertyChange: async (_expected: PropertyItem, updated: PropertyItem) => {
        rows.set(updated.id, structuredClone(updated));
        return updated;
      },
      listProjects: async () => [BASE_PROJECT, DRAFT_PROJECT, MERGED_PROJECT],
      applyProjectEdits: async (projects: DirectoryProject[]) => projects,
      listCentralMedia: async () => [],
      recordAuditLog: async () => undefined,
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    base: `http://127.0.0.1:${address.port}`,
    rows,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('TLC-DEV01-P011: POST /api/properties checks paired secondListing companion for duplicate active unit collisions', async () => {
  const srv = await startTestServer([EXISTING_SALE_UNIT]);
  try {
    const pairedPayload = {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectId: BASE_PROJECT.id,
      projectName: BASE_PROJECT.officialName,
      location: BASE_PROJECT.locality,
      towerName: 'Tower 1',
      unitNumber: '502',
      floor: '5',
      propertyType: 'Office',
      carpetAreaSqFt: 1500,
      builtUpAreaSqFt: 2025,
      priceOrRent: 150000,
      rent: 150000,
      priceSale: null,
      depositText: '6 months',
      possession: 'Immediate',
      furnishing: FurnishingType.FURNISHED,
      ownerName: 'Owner One',
      ownerPhone: '9822098220',
      approvalStatus: 'Pending Review',
      secondListing: {
        amount: 18500000,
        possession: 'Immediate',
        negotiable: 'Yes',
      },
    };

    // Owner submitting Lease + Sale pair collides with existing active Sale unit 502 on the companion
    const blockedRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner-verified',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify(pairedPayload),
    });
    assert.equal(blockedRes.status, 409);
    const blockedBody = await blockedRes.json();
    assert.equal(blockedBody.code, 'DUPLICATE_UNIT_LISTING');
    assert.equal(srv.rows.size, 1);

    // Verified Admin with explicit distinct-unit confirmation can override
    const adminOverrideRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-verified',
        'X-TLC-Enforce-Duplicate-Check': '1',
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify(pairedPayload),
    });
    assert.equal(adminOverrideRes.status, 201);
    const overrideBody = await adminOverrideRes.json();
    assert.ok(overrideBody.item?.id);
    assert.ok(overrideBody.companion?.id);
    assert.equal(srv.rows.size, 3);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P011: PATCH /api/properties/:id blocks draft promotion with missing/invalid propertyType under X-TLC-Enforce-Completeness=1 and normalizes aliases', async () => {
  const srv = await startTestServer([INCOMPLETE_SUBTYPE_DRAFT]);
  try {
    // Promoting an uncategorized Draft without sending propertyType fails with 400 INVALID_COMMERCIAL_SUBTYPE
    const rejectMissingType = await fetch(`${srv.base}/api/properties/${INCOMPLETE_SUBTYPE_DRAFT.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner-verified',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({ approvalStatus: 'Pending Review' }),
    });
    assert.equal(rejectMissingType.status, 400);
    const rejectBody = await rejectMissingType.json();
    assert.equal(rejectBody.code, 'INVALID_COMMERCIAL_SUBTYPE');
    assert.equal(rejectBody.field, 'propertyType');

    // Supplying a recognized commercial alias normalizes to canonical category and passes completeness gate
    const promoteAlias = await fetch(`${srv.base}/api/properties/${INCOMPLETE_SUBTYPE_DRAFT.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner-verified',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        approvalStatus: 'Pending Review',
        propertyType: 'Commercial Office',
      }),
    });
    assert.equal(promoteAlias.status, 200);
    const promoteBody = await promoteAlias.json();
    assert.equal(promoteBody.item.propertyType, 'Office');
    assert.equal(promoteBody.item.approvalStatus, 'Pending Review');
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P011: GET /api/projects requires tokenVerified === true before exposing staff governance fields and drafts', async () => {
  const srv = await startTestServer([]);
  try {
    const unverifiedRes = await fetch(`${srv.base}/api/projects`, {
      headers: { Authorization: 'Bearer admin-unverified' },
    });
    assert.equal(unverifiedRes.status, 200);
    const unverifiedBody = await unverifiedRes.json();
    assert.equal(unverifiedBody.projects.length, 1);
    assert.equal(unverifiedBody.projects[0].id, BASE_PROJECT.id);
    assert.equal('dataQualityFlagged' in unverifiedBody.projects[0], false);
    assert.equal('mergedIntoProjectId' in unverifiedBody.projects[0], false);

    const verifiedRes = await fetch(`${srv.base}/api/projects`, {
      headers: { Authorization: 'Bearer admin-verified' },
    });
    assert.equal(verifiedRes.status, 200);
    const verifiedBody = await verifiedRes.json();
    assert.equal(verifiedBody.projects.length, 3);
    assert.equal(verifiedBody.projects[0].dataQualityFlagged, true);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P011: ADDITIVE_MIGRATION_MANIFEST matches supabase/migrations and TLC_DATABASE_AUTHORITY_MATRIX.md 1:1', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.equal(ADDITIVE_MIGRATION_MANIFEST.length, migrationFiles.length);
  assert.deepEqual(
    ADDITIVE_MIGRATION_MANIFEST.map((m) => m.file),
    migrationFiles
  );

  const matrixDoc = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/development/TLC_DATABASE_AUTHORITY_MATRIX.md'),
    'utf8'
  );
  for (const entry of ADDITIVE_MIGRATION_MANIFEST) {
    assert.ok(
      matrixDoc.includes(entry.file),
      `Expected TLC_DATABASE_AUTHORITY_MATRIX.md to document ${entry.file}`
    );
  }
});
