import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findProjectBySlugOrId, buildOgMetadataForRoutePath, resolveBinaryCoverImage } from '../server/og.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from '../server/projections.js';
import { AvailabilityStatus, VerificationStatus, ArchiveStatus } from '../src/types/tlc.js';
import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';

const project = { id: 'prj-cp-0197', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', division: 'Commercial' } as DirectoryProject;
const db = { isConfigured: () => true, listProjects: async () => [project], listCentralMedia: async () => [] } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[3];
const sheet = { isConfigured: () => false } as unknown as Parameters<typeof buildOgMetadataForRoutePath>[4];
const req = {} as Parameters<typeof buildOgMetadataForRoutePath>[1];
const config = {} as Parameters<typeof buildOgMetadataForRoutePath>[2];
const listing = { id: 'fixture', propertyCode: 'CP-FIXTURE', projectName: project.officialName, location: 'Kharadi', portfolio: 'Commercial', tab: 'Commercial Lease', approvalStatus: 'Approved', verificationStatus: VerificationStatus.VERIFIED, availabilityStatus: AvailabilityStatus.AVAILABLE, builtUpAreaSqFt: 800, priceOrRent: 40000, ownerName: 'PRIVATE_OWNER', ownerPhone: 'PRIVATE_PHONE', brokerName: 'PRIVATE_BROKER', brokerPhone: 'PRIVATE_BROKER_PHONE', unitNumber: 'PRIVATE_UNIT', remarks: 'PRIVATE_REMARKS' } as PropertyItem;

for (const alias of [project.id, 'gera-imperium-alpha', 'gera-imperium-alpha-kharadi']) {
  test('canonical lookup: ' + alias, () => assert.equal(findProjectBySlugOrId([project], alias)?.id, project.id));
  test('leasing metadata: ' + alias, async () => {
    const meta = await buildOgMetadataForRoutePath('/projects/' + alias, req, config, db, sheet);
    assert.equal(meta?.canonicalUrl, 'https://www.theleasingcompany.in/projects/' + project.id);
    assert.match(meta?.title ?? '', /Leasing Mandate/);
    assert.doesNotMatch(meta?.title + ' ' + meta?.description, /exclusive|sale mandate/i);
    assert.ok(meta?.imageUrl.endsWith('/' + project.id));
  });
}
test('unapproved GIA cover falls back to TLC brand', async () => {
  const unsafeProject = { ...project, coverImageUrl: 'data:image/png;base64,YQ==' };
  const mock = { ...db, listProjects: async () => [unsafeProject] };
  const image = await resolveBinaryCoverImage('project', project.id, mock, sheet);
  assert.equal(image.isBrandFallback, true);
});
test('approved project media is selected', async () => {
  const mock = { ...db, listCentralMedia: async () => [{ projectId: project.id, scope: 'PROJECT', approvedForPublic: true, approvalStatus: 'Approved', url: 'data:image/png;base64,YQ==' }] } as unknown as typeof db;
  const image = await resolveBinaryCoverImage('project', project.id, mock, sheet);
  assert.equal(image.isBrandFallback, false);
});
test('verified available commercial listing is eligible', () => assert.equal(isVerifiedPublicAvailable(listing), true));
test('pending ordinary listing is excluded', () => assert.equal(isVerifiedPublicAvailable({ ...listing, verificationStatus: VerificationStatus.PENDING }), false));
test('closed or archived listings are excluded', () => {
  assert.equal(isVerifiedPublicAvailable({ ...listing, availabilityStatus: AvailabilityStatus.LEASED }), false);
  assert.equal(isVerifiedPublicAvailable({ ...listing, archiveStatus: ArchiveStatus.ARCHIVED }), false);
});
test('public projection removes private fixture values', () => {
  const output = JSON.stringify(projectPublicProperty(listing));
  assert.doesNotMatch(output, /PRIVATE_/);
});

import { selectGiaMandateInventory, GIA_PROJECT_ID } from '../server/giaMandate.js';
const gia = { ...listing, projectId: GIA_PROJECT_ID, transactionType: 'Lease' } as PropertyItem;
test('GIA selector excludes pending WA, on hold and wrong canonical ID', () => {
  const rows = [gia, { ...gia, propertyCode: 'WA-1', sourceRef: 'Commercial Lease Inventory!R2', verificationStatus: VerificationStatus.PENDING }, { ...gia, propertyCode: 'HOLD-1', availabilityStatus: AvailabilityStatus.ON_HOLD }, { ...gia, propertyCode: 'OTHER-1', projectId: 'other' }];
  const result = selectGiaMandateInventory(rows);
  assert.equal(result.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
});
test('GIA transaction filters use eligible rows only', () => {
  const rows = [gia, { ...gia, id: 'sale-1', propertyCode: 'SALE-1', transactionType: 'Sale' } as PropertyItem, { ...gia, id: 'pre-1', propertyCode: 'PRE-1', transactionType: 'Pre-Leased Sale' } as PropertyItem];
  for (const filter of ['lease', 'sale', 'preleased'] as const) assert.equal(selectGiaMandateInventory(rows, filter).length, 1);
});
test('GIA ambiguous duplicate codes are excluded', () => {
  assert.equal(selectGiaMandateInventory([gia, { ...gia, propertyCode: gia.propertyCode.toLowerCase() }]).length, 0);
});

import { validateGiaShortlist } from '../server/giaMandate.js';
test('combined shortlist accepts only distinct eligible canonical IDs', () => {
  const second = { ...gia, id: 'second', propertyCode: 'CP-SECOND' };
  assert.equal(validateGiaShortlist([gia.id, second.id], [gia, second])?.length, 2);
  for (const invalid of [[], [gia.id, gia.id], ['unknown'], [null], 'fixture']) {
    assert.equal(validateGiaShortlist(invalid, [gia, second]), null);
  }
  assert.equal(validateGiaShortlist([gia.id], [{ ...gia, verificationStatus: VerificationStatus.PENDING }]), null);
});

test('GIA duplicate eligible listing IDs are excluded across different codes and transaction filters', () => {
  const duplicate = { ...gia, propertyCode: 'CP-OTHER', transactionType: 'Sale' } as PropertyItem;
  for (const filter of [undefined, 'lease', 'sale', 'preleased'] as const) {
    assert.deepEqual(selectGiaMandateInventory([gia, duplicate], filter), []);
  }
  assert.equal(validateGiaShortlist([gia.id], [gia, duplicate]), null);
});
test('GIA excludes missing, padded and overlong listing IDs', () => {
  const rows = [{ ...gia, id: '' }, { ...gia, id: ' padded ', propertyCode: 'CP-PAD' }, { ...gia, id: 'x'.repeat(129), propertyCode: 'CP-LONG' }];
  assert.deepEqual(selectGiaMandateInventory(rows), []);
});

test('legacy combined unit and area columns stay out of public GIA listings', () => {
  const raw = { ...gia, towerName: 'West | 999', floor: '181.59', unitNumber: '999' };
  const projected = projectPublicProperty(raw);
  assert.equal(projected.towerName, undefined);
  assert.equal(projected.floor, '');
  assert.equal(projected.unitNumber, '');
  assert.equal(raw.unitNumber, '999');
});
