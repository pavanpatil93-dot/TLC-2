import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  projectAdminInventoryProperty,
  projectPublicProperty,
  projectReverificationProperty,
} from '../server/projections.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';

const BASE_ITEM: PropertyItem = {
  id: 'prop-card-1',
  propertyCode: 'TLC-CARD-01',
  dateAdded: '2026-12-01',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: 'prj-gera-1',
  projectName: 'Gera Imperium Alpha',
  location: 'Kharadi',
  unitNumber: '412',
  floor: '4',
  propertyType: 'Office',
  subType: 'Office',
  carpetAreaSqFt: 1200,
  builtUpAreaSqFt: 1620,
  priceMode: 'public',
  priceOrRent: 120000,
  priceSale: null,
  rent: 120000,
  deposit: 600000,
  roiPercent: null,
  possession: 'Ready to Move',
  furnishing: 'Furnished' as PropertyItem['furnishing'],
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'Admin',
  ownerName: 'Rajesh Sharma',
  ownerPhone: '9822001122',
  brokerName: 'Amit Deshmukh',
  brokerPhone: '9822998877',
  source: 'Direct Owner',
  remarks: 'Internal remark',
  images: [],
  lastUpdated: '2026-12-20',
};

const SUPER_ADMIN: AuthenticatedPrincipal = {
  id: 'u-super',
  name: 'Super Admin',
  email: 'admin@theleasingcompany.in',
  role: UserRole.SUPER_ADMIN,
  status: 'Active',
  tokenVerified: true,
};

const BROKER: AuthenticatedPrincipal = {
  id: 'u-broker',
  name: 'External Broker',
  email: 'broker@example.com',
  role: UserRole.BROKER,
  status: 'Active',
  tokenVerified: true,
};

const READ_ONLY: AuthenticatedPrincipal = {
  id: 'u-ro',
  name: 'Read Only',
  email: 'ro@example.com',
  role: UserRole.READ_ONLY,
  status: 'Active',
  tokenVerified: true,
};

const UNVERIFIED_ADMIN: AuthenticatedPrincipal = {
  ...SUPER_ADMIN,
  tokenVerified: false,
};

test('projectPublicProperty strictly strips unitNumber, ownerPhone, brokerPhone, and ownerName', () => {
  const pub = projectPublicProperty(BASE_ITEM);
  assert.equal(pub.unitNumber, '');
  assert.equal(pub.ownerName, 'TLC Protected Owner');
  assert.equal(pub.ownerPhone, '');
  assert.equal('brokerPhone' in pub && Boolean(pub.brokerPhone), false);
  assert.equal('pocPhone' in pub, false);
});

test('projectReverificationProperty strips private fields for broker, read-only, and unverified admin', () => {
  for (const principal of [BROKER, READ_ONLY, UNVERIFIED_ADMIN]) {
    const projected = projectReverificationProperty(BASE_ITEM, principal);
    assert.equal(projected.unitNumber, '');
    assert.equal(projected.ownerPhone, '');
    assert.equal(projected.brokerPhone, undefined);
    if (principal.role === UserRole.BROKER) {
      assert.equal(projected.ownerName, 'TLC Protected Owner');
    }
  }
});

test('projectAdminInventoryProperty includes unitNumber, floor, owner/POC fallback, and coverImageUrl fallback', () => {
  const projectCoverById = new Map([['prj-gera-1', 'https://cdn.example.com/gera-cover.webp']]);

  const withFallback = projectAdminInventoryProperty(BASE_ITEM, projectCoverById);
  assert.equal(withFallback.unitNumber, '412');
  assert.equal(withFallback.floor, '4');
  assert.equal(withFallback.ownerName, 'Rajesh Sharma');
  assert.equal(withFallback.ownerPhone, '9822001122');
  assert.equal(withFallback.coverImageUrl, 'https://cdn.example.com/gera-cover.webp');
  assert.equal(withFallback.coverImageIsProjectFallback, true);

  const withBrokerFallback = projectAdminInventoryProperty(
    { ...BASE_ITEM, ownerName: '', ownerPhone: '' },
    projectCoverById
  );
  assert.equal(withBrokerFallback.ownerName, 'Amit Deshmukh');
  assert.equal(withBrokerFallback.ownerPhone, '9822998877');

  const withUnitPhoto = projectAdminInventoryProperty(
    { ...BASE_ITEM, images: ['https://cdn.example.com/unit-412.webp'] },
    projectCoverById
  );
  assert.equal(withUnitPhoto.coverImageUrl, 'https://cdn.example.com/unit-412.webp');
  assert.equal(withUnitPhoto.coverImageIsProjectFallback, false);
});

test('projectReverificationProperty reveals unitNumber, ownerPhone, and coverImageUrl for verified Super Admin', () => {
  const projectCoverById = new Map([['prj-gera-1', 'https://cdn.example.com/gera-cover.webp']]);
  const projected = projectReverificationProperty(BASE_ITEM, SUPER_ADMIN, projectCoverById);
  assert.equal(projected.unitNumber, '412');
  assert.equal(projected.ownerName, 'Rajesh Sharma');
  assert.equal(projected.ownerPhone, '9822001122');
  assert.equal(projected.coverImageUrl, 'https://cdn.example.com/gera-cover.webp');
  assert.equal(projected.coverImageIsProjectFallback, true);
});

test('photo-optional publish passes basicPropertyVerificationMissing and stampDatabaseApproval with 0 unit photos', async () => {
  const { basicPropertyVerificationMissing } = await import('../src/utils/basicPropertyVerification.js');
  const { stampDatabaseApproval, databasePublicationReady } = await import('../server/databasePublication.js');
  const noPhotoItem: PropertyItem = { ...BASE_ITEM, approvalStatus: 'Approved', images: [], mediaItems: undefined };
  assert.deepEqual(basicPropertyVerificationMissing(noPhotoItem), []);
  assert.equal(databasePublicationReady(noPhotoItem), true);
  assert.equal(stampDatabaseApproval(noPhotoItem, 'Super Admin', new Date('2026-12-28T00:00:00Z')), true);
  assert.ok(noPhotoItem.databasePublicationApprovedAt);
});

test('buildEnrichAndMergePatch keeps verified fields, enriches missing fields/photos, and logs extra contact privately', async () => {
  const { buildEnrichAndMergePatch, classifyReviewSourceBucket } = await import('../src/utils/needsReviewMerge.js');
  const existingLive: PropertyItem = {
    ...BASE_ITEM,
    deposit: null,
    workstations: null,
    ownerPhone: '9822001122',
    remarks: 'Verified primary listing',
  };
  const incomingDraft: PropertyItem = {
    ...BASE_ITEM,
    id: 'prop-dup-2',
    propertyCode: 'WA-DUP-02',
    projectName: 'Should Not Overwrite',
    deposit: 500000,
    workstations: 24,
    ownerName: 'Second Source',
    ownerPhone: '9811112222',
    source: 'WhatsApp Intake',
    mediaItems: [
      {
        id: 'dup-photo-1',
        url: 'https://cdn.example.com/dup-interior.webp',
        category: 'Actual Office Interiors',
        scope: 'UNIT',
        displayOrder: 0,
        isCover: true,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: false,
        addedAt: '2026-12-28',
      },
    ],
  };

  const result = buildEnrichAndMergePatch(existingLive, incomingDraft, null);
  assert.equal(result.patch.projectName, undefined, 'Must not overwrite existing verified projectName');
  assert.equal(result.patch.deposit, 500000);
  assert.equal(result.patch.workstations, 24);
  assert.equal(result.mergedPhotoCount, 1);
  assert.match(result.patch.remarks || '', /\[Contact Vault\].*9811112222/);
  assert.equal(classifyReviewSourceBucket(incomingDraft), 'WhatsApp');
  assert.equal(classifyReviewSourceBucket({ ...incomingDraft, source: 'Direct Owner', propertyCode: 'OWN-1' }), 'Owner');
});

test('missingPhotos helpers ignore project fallback cover, sort 0-photo units first, and gate private picker fields', async () => {
  const { countUnitPhotos, sortUnitsMissingPhotosFirst, formatUnitPickerLabel } = await import('../src/utils/missingPhotos.js');
  const withTwoPhotos: PropertyItem = {
    ...BASE_ITEM,
    id: 'u-with-2',
    propertyCode: 'CP-202',
    images: ['https://cdn.example.com/1.webp', 'https://cdn.example.com/2.webp'],
    mediaItems: undefined,
  };
  const fallbackOnly: PropertyItem = {
    ...BASE_ITEM,
    id: 'u-fallback',
    propertyCode: 'CP-101',
    images: [],
    mediaItems: [],
    coverImageUrl: 'https://cdn.example.com/building.webp',
    coverImageIsProjectFallback: true,
  };
  assert.equal(countUnitPhotos(fallbackOnly), 0);
  assert.equal(countUnitPhotos(withTwoPhotos), 2);
  const sorted = sortUnitsMissingPhotosFirst([withTwoPhotos, fallbackOnly]);
  assert.equal(sorted[0].id, 'u-fallback');
  assert.equal(sorted[1].id, 'u-with-2');

  const staffLabel = formatUnitPickerLabel(fallbackOnly, { showPrivateFields: true });
  assert.match(staffLabel, /🔴 0 Photos/);
  assert.match(staffLabel, /Unit 412/);
  assert.match(staffLabel, /Rajesh Sharma/);

  const externalLabel = formatUnitPickerLabel(fallbackOnly, { showPrivateFields: false });
  assert.doesNotMatch(externalLabel, /412/);
  assert.doesNotMatch(externalLabel, /Rajesh Sharma/);
});

test('PATCH /api/properties/:id lets token-verified Super Admin restore/activate directly while keeping broker blocked', async () => {
  const { createTlcApiApp } = await import('../server/app.js');
  const { AvailabilityStatus, VerificationStatus } = await import('../src/types/tlc.js');
  const prev = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  const stored = new Map<string, PropertyItem>();
  const initial: PropertyItem = {
    ...BASE_ITEM,
    id: 'prop-restore-1',
    propertyCode: 'CP-RESTORE-1',
    submittedById: 'broker-1',
    approvalStatus: 'Pending Review',
    verificationStatus: VerificationStatus.PENDING,
    availabilityStatus: AvailabilityStatus.WITHDRAWN,
    databasePublicationApprovedAt: undefined,
  };
  stored.set(initial.id, structuredClone(initial));

  const app = createTlcApiApp({
    config: { isProduction: true, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'sa') {
          return { id: 'sa-1', name: 'Pawan Admin', email: 'pawan@example.invalid', role: 'Super Administrator', status: 'Active', tokenVerified: true };
        }
        if (token === 'broker') {
          return { id: 'broker-1', name: 'External Broker', email: 'broker@example.invalid', role: 'Channel Partner / Broker', status: 'Active', tokenVerified: true };
        }
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [...stored.values()],
      listProjects: async () => [{ id: 'prj-gera-1', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', division: 'Commercial', developerName: 'Gera' }],
      listCentralMedia: async () => [],
      getPropertyByIdOrCode: async (id: string) => stored.get(id) ?? null,
      commitPropertyChange: async (_old: PropertyItem, next: PropertyItem) => {
        stored.set(next.id, structuredClone(next));
        return stored.get(next.id);
      },
      recordAuditLog: async () => undefined,
    },
  } as any);

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/api/properties/${initial.id}`;

    // Broker cannot self-activate to Verified/Approved
    const brokerRes = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker' },
      body: JSON.stringify({
        verificationStatus: VerificationStatus.VERIFIED,
        approvalStatus: 'Approved',
        availabilityStatus: AvailabilityStatus.AVAILABLE,
      }),
    });
    assert.ok(brokerRes.status === 200 || brokerRes.status === 403 || brokerRes.status === 409);
    const afterBroker = stored.get(initial.id)!;
    assert.notEqual(afterBroker.approvalStatus, 'Approved');

    // Super Admin can directly activate/restore WITHOUT X-TLC-Publish header
    const saRes = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sa' },
      body: JSON.stringify({
        verificationStatus: VerificationStatus.VERIFIED,
        approvalStatus: 'Approved',
        availabilityStatus: AvailabilityStatus.AVAILABLE,
      }),
    });
    assert.equal(saRes.status, 200);
    const afterSa = stored.get(initial.id)!;
    assert.equal(afterSa.approvalStatus, 'Approved');
    assert.ok(afterSa.databasePublicationApprovedAt);
  } finally {
    if (prev === undefined) delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
    else process.env.TLC_DATABASE_PROPERTY_AUTHORITY = prev;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


