import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOgMetadataForRoutePath } from '../server/og.js';
import { sitemap } from '../server/searchPages.js';
import { generateCommercialPropertyDescription } from '../server/ai/descriptionGenerator.js';
import { redactConfidentialContactsForModel } from '../server/ai/security.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetClient } from '../server/masterSheet.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';

const prop = (id: string, overrides: Partial<PropertyItem> = {}): PropertyItem => ({
  id,
  propertyCode: id,
  dateAdded: '2026-12-23',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectName: 'EON Free Zone',
  location: 'Kharadi',
  unitNumber: 'Unit-Secret-404',
  floor: '4',
  propertyType: 'Office',
  subType: 'Commercial',
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2100,
  priceMode: 'public',
  priceOrRent: 150000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 150000,
  deposit: 900000,
  roiPercent: null,
  possession: '',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  approvalStatus: 'Approved',
  lastVerifiedDate: '2026-12-23',
  verifiedBy: 'Admin',
  ownerName: 'Secret Owner Name',
  ownerPhone: '9876543210',
  source: 'Owner',
  remarks: 'Internal remark: tower B wing',
  images: [],
  lastUpdated: '2026-12-23',
  ...overrides,
});

const proj = (id: string, overrides: Partial<DirectoryProject> = {}): DirectoryProject => ({
  id,
  officialName: 'EON Free Zone',
  locality: 'Kharadi',
  division: 'Commercial',
  verificationStatus: 'Verified',
  towers: ['Secret Tower A', 'Secret Tower B'],
  ...overrides,
} as DirectoryProject);

const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetClient;

test('T-006: OG metadata never leaks POR prices, unitNumber, owner contacts, or unapproved/residential listings', async () => {
  const porProp = prop('TLC-POR-1', { priceMode: 'on-request', priceOrRent: 456789, rent: 456789 });
  const resiProp = prop('TLC-RESI-1', { portfolio: 'Residential', projectName: 'Secret Villa', priceOrRent: 999999 });
  const map = new Map<string, PropertyItem>([
    ['tlc-por-1', porProp],
    ['tlc-resi-1', resiProp],
  ]);

  const mockDb = {
    isConfigured: () => true,
    getPropertyByIdOrCode: async (code: string) => map.get(code.toLowerCase()) ?? null,
    listProjects: async () => [],
  } as unknown as TlcDataRepository;

  const porMeta = await buildOgMetadataForRoutePath('/properties/TLC-POR-1', mockDb, mockMasterSheet);
  assert.ok(!porMeta.description.includes('456789'));
  assert.ok(!porMeta.description.includes('4.57'));
  assert.ok(!porMeta.title.includes('Unit-Secret-404'));
  assert.ok(!porMeta.description.includes('9876543210'));
  assert.ok(!porMeta.description.includes('Secret Owner Name'));

  const resiMeta = await buildOgMetadataForRoutePath('/properties/TLC-RESI-1', mockDb, mockMasterSheet);
  assert.equal(resiMeta.noIndex, true);
  assert.ok(!resiMeta.title.includes('Secret Villa'));
  assert.ok(!resiMeta.description.includes('999999'));
});

test('T-006: Sitemap excludes residential, archived, unapproved properties and private project drafts', async () => {
  const mockDb = {
    listProperties: async () => [
      prop('TLC-PUB-1'),
      prop('TLC-RESI-2', { portfolio: 'Residential' }),
      prop('TLC-ARCH-2', { archiveStatus: ArchiveStatus.ARCHIVED }),
      prop('TLC-PEND-2', { approvalStatus: 'Pending Review' }),
    ],
    listProjects: async () => [
      proj('PRJ-PUB-1'),
      proj('PRJ-RESI-2', { division: 'Residential' }),
      proj('TLC-PRJ-DRAFT-2', { verificationStatus: 'Needs Review' }),
    ],
  } as unknown as TlcDataRepository;

  const xml = await sitemap(mockDb);
  assert.ok(xml.includes('/properties/tlc-pub-1'));
  assert.ok(!xml.includes('tlc-resi-2'));
  assert.ok(!xml.includes('tlc-arch-2'));
  assert.ok(!xml.includes('tlc-pend-2'));
  assert.ok(xml.includes('/projects/PRJ-PUB-1'));
  assert.ok(!xml.includes('PRJ-RESI-2'));
  assert.ok(!xml.includes('TLC-PRJ-DRAFT-2'));
});

test('T-006: AI sanitization & description generator redact owner phones/emails and respect POR privacy', async () => {
  const sanitized = redactConfidentialContactsForModel('Call Secret Owner at +91 9876543210 or owner@example.com for Unit-Secret-404');
  assert.ok(!sanitized.modelSafePromptText.includes('9876543210'));
  assert.ok(!sanitized.modelSafePromptText.includes('owner@example.com'));

  const desc = await generateCommercialPropertyDescription({
    propertyCode: 'TLC-POR-1',
    projectName: 'EON Free Zone',
    location: 'Kharadi',
    propertyType: 'Office',
    transactionType: 'Lease',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2100,
    priceMode: 'on-request',
    priceOrRent: 500000,
    language: 'en',
  });
  const combined = JSON.stringify(desc);
  assert.ok(!combined.includes('500000'));
  assert.ok(!combined.includes('5,00,000'));
});
