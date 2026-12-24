import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import { sitemap } from '../server/searchPages.js';
import { generateCommercialPropertyDescription } from '../server/ai/descriptionGenerator.js';
import { redactConfidentialContactsForModel } from '../server/ai/security.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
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

const mockReq = {
  headers: {},
  get: () => '',
} as unknown as Request;

const mockConfig = {
  publicHostname: 'https://www.theleasingcompany.in',
  resolvedAllowedOrigins: ['https://www.theleasingcompany.in'],
  isProduction: true,
} as unknown as ServerRuntimeConfig;

const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetService;

test('T-006: OG metadata never leaks POR prices, unitNumber, owner contacts, towers, or unapproved/residential listings', async () => {
  const pubProp = prop('TLC-PUB-1');
  const porProp = prop('TLC-POR-1', { priceMode: 'on-request', priceOrRent: 456789, rent: 456789 });
  const resiProp = prop('TLC-RESI-1', { portfolio: 'Residential', projectName: 'Secret Villa', priceOrRent: 999999 });
  const pubProj = proj('PRJ-PUB-1');
  const draftProj = proj('TLC-PRJ-DRAFT-2', { officialName: 'Secret Draft Park', verificationStatus: 'Needs Review' });
  const map = new Map<string, PropertyItem>([
    ['tlc-pub-1', pubProp],
    ['tlc-por-1', porProp],
    ['tlc-resi-1', resiProp],
  ]);

  const mockDb = {
    isConfigured: () => true,
    getPropertyByIdOrCode: async (code: string) => map.get(code.toLowerCase()) ?? null,
    listProjects: async () => [pubProj, draftProj],
  } as unknown as TlcDataRepository;

  const pubMeta = await buildOgMetadataForRoutePath('/properties/TLC-PUB-1', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(pubMeta && !pubMeta.noIndex);
  assert.equal((pubMeta.structuredData as { offers?: { price?: number } })?.offers?.price, 150000);
  const pubSerialized = JSON.stringify(pubMeta);
  assert.ok(!pubSerialized.includes('Unit-Secret-404'));
  assert.ok(!pubSerialized.includes('9876543210'));
  assert.ok(!pubSerialized.includes('Secret Owner Name'));
  assert.ok(!pubSerialized.includes('Internal remark'));

  const porMeta = await buildOgMetadataForRoutePath('/properties/TLC-POR-1', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(porMeta);
  assert.notEqual(porMeta.noIndex, true);
  assert.ok(porMeta.description.includes('Price on Request'));
  assert.equal((porMeta.structuredData as Record<string, unknown>)?.offers, undefined);
  const porSerialized = JSON.stringify(porMeta);
  assert.ok(!porSerialized.includes('456789'));
  assert.ok(!porSerialized.includes('4.57'));
  assert.ok(!porSerialized.includes('Unit-Secret-404'));
  assert.ok(!porSerialized.includes('9876543210'));
  assert.ok(!porSerialized.includes('Secret Owner Name'));
  assert.ok(!porSerialized.includes('Internal remark'));

  const porHtml = injectOgMetaIntoHtml('<html><head><title>TLC</title></head><body></body></html>', porMeta);
  assert.match(porHtml, /RealEstateListing/);
  assert.ok(!porHtml.includes('456789'));

  const resiMeta = await buildOgMetadataForRoutePath('/properties/TLC-RESI-1', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.equal(resiMeta?.noIndex, true);
  assert.ok(!resiMeta?.title.includes('Secret Villa'));
  assert.ok(!resiMeta?.description.includes('999999'));

  const projMeta = await buildOgMetadataForRoutePath('/projects/PRJ-PUB-1', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(projMeta && !projMeta.noIndex);
  const projSerialized = JSON.stringify(projMeta);
  assert.ok(projSerialized.includes('EON Free Zone'));
  assert.ok(!projSerialized.includes('Secret Tower A'));
  assert.ok(!projSerialized.includes('Secret Tower B'));

  const draftProjMeta = await buildOgMetadataForRoutePath('/projects/TLC-PRJ-DRAFT-2', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.equal(draftProjMeta?.noIndex, true);
  assert.ok(!JSON.stringify(draftProjMeta).includes('Secret Draft Park'));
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
  assert.ok(xml.includes('/property/') && xml.includes('-tlc-pub-1'));
  assert.ok(!xml.includes('tlc-resi-2'));
  assert.ok(!xml.includes('tlc-arch-2'));
  assert.ok(!xml.includes('tlc-pend-2'));
  assert.ok(xml.includes('/projects/eon-free-zone-kharadi'));
  assert.ok(!xml.includes('PRJ-RESI-2'));
  assert.ok(!xml.includes('TLC-PRJ-DRAFT-2'));
});

test('T-006: AI sanitization & description generator redact owner phones/emails and respect POR privacy', async () => {
  const sanitized = redactConfidentialContactsForModel('Call Secret Owner at +91 9876543210 or owner@example.com for Unit-Secret-404');
  assert.ok(!sanitized.modelSafePromptText.includes('9876543210'));
  assert.ok(!sanitized.modelSafePromptText.includes('owner@example.com'));

  const desc = await generateCommercialPropertyDescription({
    projectName: 'EON Free Zone',
    location: 'Kharadi',
    assetClass: 'Office',
    propertyType: 'Office',
    transactionType: 'Lease',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2100,
    priceMode: 'on-request',
    priceOrRent: 500000,
    targetLanguage: 'en',
  });
  const combined = JSON.stringify(desc);
  assert.ok(!combined.includes('500000'));
  assert.ok(!combined.includes('5,00,000'));
});
