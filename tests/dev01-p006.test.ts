import { test } from 'node:test';
import assert from 'node:assert/strict';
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
import {
  MAX_PROPERTY_PHOTOS,
  MIN_SUBMISSION_COMPLETENESS_PERCENT,
  computeDetailedCompleteness,
  evaluateSubmissionCompleteness,
} from '../src/utils/calculations.js';
import {
  sanitizeNonAdminPropertyPayload,
  validatePhotoCountLimit,
} from '../server/superAdminSubmissionPolicy.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

function makePhoto(idx: number): PropertyMediaItem {
  return {
    id: `media-${idx}`,
    url: `https://example.invalid/photo-${idx}.jpg`,
    category: 'Office Floor',
    scope: 'UNIT',
    approvedForPublic: false,
    approvalStatus: 'Pending Review',
    watermarked: false,
    addedAt: '2026-12-23',
  };
}

const COMPLETE_LEASE_PROPERTY: PropertyItem = {
  id: 'prop-complete-1',
  propertyCode: 'TLC-P006-001',
  dateAdded: '2026-12-23',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: 'prj-wtc-kharadi',
  projectName: 'World Trade Center Pune',
  location: 'Kharadi',
  towerName: 'Tower 1',
  unitNumber: 'Unit 504',
  floor: '5th',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_LEASE,
  carpetAreaSqFt: 1600,
  builtUpAreaSqFt: 2100,
  priceMode: 'public',
  priceOrRent: 160000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 160000,
  deposit: 640000,
  depositText: '4 months',
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.PENDING,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '',
  verifiedBy: 'Broker One',
  ownerName: 'CONFIDENTIAL_OWNER',
  ownerPhone: '9822098220',
  source: 'Broker',
  remarks: 'Ready fitted office',
  images: [],
  mediaItems: [makePhoto(1)],
  submittedById: 'actor-broker-1',
  submittedByName: 'Broker One',
  submittedByRole: UserRole.BROKER,
  lastUpdated: '2026-12-23',
  approvalStatus: 'Pending Review',
};

const DRAFT_PROJECT: DirectoryProject = {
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

async function startTestServer() {
  const rows = new Map<string, PropertyItem>([[COMPLETE_LEASE_PROPERTY.id, structuredClone(COMPLETE_LEASE_PROPERTY)]]);
  const media = new Map<string, PropertyMediaItem>([
    [
      'proj-media-1',
      {
        id: 'proj-media-1',
        url: 'https://example.invalid/project-elevation.jpg',
        category: 'Building Elevation',
        scope: 'PROJECT',
        projectId: DRAFT_PROJECT.id,
        projectName: DRAFT_PROJECT.officialName,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: false,
        addedAt: '2026-12-23',
      },
    ],
  ]);

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'admin-verified') {
          return {
            id: 'actor-admin',
            email: 'admin@example.invalid',
            name: 'TLC Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'admin-unverified') {
          return {
            id: 'actor-admin-unv',
            email: 'admin2@example.invalid',
            name: 'Unverified Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: false,
          };
        }
        if (token === 'broker-token') {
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
      listProjects: async () => [DRAFT_PROJECT],
      listProperties: async () => [...rows.values()],
      listCentralMedia: async () => [...media.values()],
      upsertCentralMedia: async (item: PropertyMediaItem) => {
        media.set(item.id, structuredClone(item));
        return structuredClone(item);
      },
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
      recordAuditLog: async () => {},
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set([...rows.values()].map((p) => p.propertyCode)),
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

test('computeDetailedCompleteness & evaluateSubmissionCompleteness enforce 80% applicable-field rules', () => {
  assert.equal(MAX_PROPERTY_PHOTOS, 20);
  assert.equal(MIN_SUBMISSION_COMPLETENESS_PERCENT, 80);

  const full = evaluateSubmissionCompleteness(COMPLETE_LEASE_PROPERTY);
  assert.equal(full.ok, true);
  assert.equal(full.percent, 100);

  const missingDepositAndPhotos = evaluateSubmissionCompleteness({
    ...COMPLETE_LEASE_PROPERTY,
    deposit: null,
    depositText: '',
    mediaItems: [],
    images: [],
  });
  assert.equal(missingDepositAndPhotos.ok, false);
  assert.ok(missingDepositAndPhotos.percent < 80);
  assert.deepEqual(missingDepositAndPhotos.missingFields, ['Photos', 'Deposit']);

  const commercialLand = computeDetailedCompleteness({
    ...COMPLETE_LEASE_PROPERTY,
    tab: InventoryTab.OFFICE_OUTRIGHT,
    transactionType: 'Sale',
    propertyType: 'Commercial Land',
    unitNumber: '',
    furnishing: FurnishingType.UNFURNISHED,
    priceOrRent: 25000000,
    priceSale: 25000000,
    rent: null,
  });
  assert.equal(commercialLand.missingFields.includes('Unit Number'), false);
  assert.equal(commercialLand.missingFields.includes('Furnishing'), false);
  assert.equal(commercialLand.percent, 100);
});

test('20-photo cap is enforced by submission policy and POST/PATCH /api/properties for all roles', async () => {
  assert.equal(validatePhotoCountLimit(Array.from({ length: 20 }, (_, i) => makePhoto(i + 1))), true);
  assert.equal(validatePhotoCountLimit(Array.from({ length: 21 }, (_, i) => makePhoto(i + 1))), false);

  const nonAdminTooMany = sanitizeNonAdminPropertyPayload(
    {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      mediaItems: Array.from({ length: 21 }, (_, i) => ({
        url: `https://example.invalid/photo-${i + 1}.jpg`,
        category: 'Office Floor',
      })),
    },
    {
      mode: 'create',
      propertyId: 'p1',
      propertyCode: 'TLC-1',
      actorName: 'Broker',
      actorRole: UserRole.BROKER,
      today: '2026-12-23',
    }
  );
  assert.equal(nonAdminTooMany.ok, false);
  if (!nonAdminTooMany.ok) assert.equal(nonAdminTooMany.field, 'mediaItems');

  const srv = await startTestServer();
  try {
    const twentyOneMedia = Array.from({ length: 21 }, (_, i) => ({
      url: `https://example.invalid/photo-${i + 1}.jpg`,
      category: 'Office Floor',
    }));

    const brokerRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: { Authorization: 'Bearer broker-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        projectName: DRAFT_PROJECT.officialName,
        location: DRAFT_PROJECT.locality,
        carpetAreaSqFt: 1200,
        priceOrRent: 100000,
        rent: 100000,
        mediaItems: twentyOneMedia,
      }),
    });
    assert.equal(brokerRes.status, 400);

    const adminPostRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-verified', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...COMPLETE_LEASE_PROPERTY,
        id: undefined,
        propertyCode: 'TLC-P006-ADMIN-21',
        mediaItems: twentyOneMedia,
      }),
    });
    assert.equal(adminPostRes.status, 400);
    assert.equal((await adminPostRes.json()).code, 'MAX_PHOTOS_EXCEEDED');

    const adminPatchRes = await fetch(`${srv.base}/api/properties/${COMPLETE_LEASE_PROPERTY.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer admin-verified', 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaItems: twentyOneMedia }),
    });
    assert.equal(adminPatchRes.status, 400);
    assert.equal((await adminPatchRes.json()).code, 'MAX_PHOTOS_EXCEEDED');
  } finally {
    await srv.close();
  }
});

test('POST/PATCH /api/properties enforce 80% completeness when X-TLC-Enforce-Completeness=1 while keeping Drafts unblocked', async () => {
  const srv = await startTestServer();
  try {
    const partialPayload = {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectName: DRAFT_PROJECT.officialName,
      location: DRAFT_PROJECT.locality,
      propertyType: 'Office',
      carpetAreaSqFt: 1500,
      priceOrRent: 120000,
      rent: 120000,
      furnishing: FurnishingType.BARE_SHELL,
    };

    const rejectedSubmit = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify(partialPayload),
    });
    assert.equal(rejectedSubmit.status, 422);
    const rejBody = await rejectedSubmit.json();
    assert.equal(rejBody.code, 'COMPLETENESS_BELOW_THRESHOLD');
    assert.ok(rejBody.completenessPercent < 80);

    const draftSaved = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        ...partialPayload,
        approvalStatus: 'Draft',
      }),
    });
    assert.equal(draftSaved.status, 201);
    const draftId = (await draftSaved.json()).item.id as string;

    const promotedTooIncomplete = await fetch(`${srv.base}/api/properties/${draftId}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        approvalStatus: 'Pending Review',
      }),
    });
    assert.equal(promotedTooIncomplete.status, 422);
    assert.equal((await promotedTooIncomplete.json()).code, 'COMPLETENESS_BELOW_THRESHOLD');

    const promotedComplete = await fetch(`${srv.base}/api/properties/${draftId}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer broker-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Completeness': '1',
      },
      body: JSON.stringify({
        approvalStatus: 'Pending Review',
        unitNumber: 'Unit 601',
        deposit: 480000,
        mediaItems: [{ url: 'https://example.invalid/unit-601.jpg', category: 'Office Floor' }],
      }),
    });
    assert.equal(promotedComplete.status, 200);
  } finally {
    await srv.close();
  }
});

test('POST /api/admin/projects/:id/media/:mediaId/approval requires verified token', async () => {
  const srv = await startTestServer();
  try {
    const unverifiedRes = await fetch(
      `${srv.base}/api/admin/projects/${DRAFT_PROJECT.id}/media/proj-media-1/approval`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-unverified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(unverifiedRes.status, 401);

    const verifiedRes = await fetch(
      `${srv.base}/api/admin/projects/${DRAFT_PROJECT.id}/media/proj-media-1/approval`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-verified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(verifiedRes.status, 200);
    assert.equal((await verifiedRes.json()).media.approvedForPublic, true);
  } finally {
    await srv.close();
  }
});
