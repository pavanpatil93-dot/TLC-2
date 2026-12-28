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

