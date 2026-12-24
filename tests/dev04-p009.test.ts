import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { loadGeminiConfig } from '../server/ai/config.js';
import type { GeminiInteractionsClient } from '../server/ai/client.js';
import { generateCommercialPropertyDescription } from '../server/ai/descriptionGenerator.js';
import { extractClientRequirementAndLead, matchCommercialInventory } from '../server/ai/leadAndMatcher.js';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { buildOgMetadataForRoutePath } from '../server/og.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import { parseClientRequirementText } from '../src/utils/matching.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc.js';

const baseProp = (id: string, overrides: Partial<PropertyItem> = {}): PropertyItem => ({
  id,
  propertyCode: id,
  dateAdded: '2026-12-24',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectName: 'EON Free Zone',
  location: 'Kharadi',
  unitNumber: '402',
  floor: '4',
  propertyType: 'Office',
  subType: 'IT Park Office',
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2000,
  priceMode: 'public',
  priceOrRent: 140_000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 140_000,
  deposit: 700_000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  approvalStatus: 'Approved',
  lastVerifiedDate: '2026-12-24',
  verifiedBy: 'Admin',
  ownerName: 'Owner',
  ownerPhone: '9800000000',
  source: 'Owner',
  remarks: '',
  images: [],
  lastUpdated: '2026-12-24',
  ...overrides,
});

test('DEV04 P009 property extractor avoids area/duration-to-rent false conflicts and extracts Devanagari bare currency', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const areaFollowingRent = await extractCommercialPropertyFromText(
    'IT Park Office for rent 1500 sq ft in Kharadi, Rent: ₹1.2 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(areaFollowingRent.extracted.rent, 120_000);
  assert.equal(areaFollowingRent.extracted.priceOrRent, 120_000);
  assert.equal(areaFollowingRent.conflicts.some((c) => c.field === 'rent'), false);
  assert.equal(areaFollowingRent.extracted.projectName, null);

  const hindiLease = await extractCommercialPropertyFromText(
    'खराडी ऑफिस किराए के लिए, 1500 sq ft, ₹1.2 लाख',
    { config: noKeyConfig }
  );
  assert.equal(hindiLease.extracted.transactionType, 'Lease');
  assert.equal(hindiLease.extracted.rent, 120_000);
});

test('DEV04 P009 client matching parses Devanagari budgets, avoids landlord->Land false positive, and matches Pre-Leased Retail to Shop', async () => {
  const devReq = parseClientRequirementText('खराडी में ऑफिस किराए के लिए 1500 sq ft बजट 2 लाख');
  assert.equal(devReq.targetBudget, 200_000);
  assert.deepEqual(devReq.locations, ['Kharadi']);

  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const landlordLead = await extractClientRequirementAndLead(
    'Need 2500 sq ft office from direct landlord in चाकण budget 2 लाख',
    { config: noKeyConfig }
  );
  assert.equal(landlordLead.leadBrief.assetClass, 'Office');
  assert.equal(landlordLead.leadBrief.budgetMaxInr, 200_000);
  assert.ok(landlordLead.leadBrief.locations.includes('Chakan MIDC'));

  const preLeasedRetail = baseProp('PL-RET-1', {
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased Sale',
    propertyType: 'Retail',
    subType: 'High-Street Retail',
    location: 'Viman Nagar',
    priceOrRent: 28_000_000,
    priceSale: 28_000_000,
    rent: 175_000,
    roiPercent: 7.5,
  });
  const preLeasedOffice = baseProp('PL-OFF-1', {
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased Sale',
    propertyType: 'Office',
    subType: 'IT Park Office',
    location: 'Viman Nagar',
    priceOrRent: 28_000_000,
    priceSale: 28_000_000,
    rent: 175_000,
    roiPercent: 7.5,
  });

  const matched = await matchCommercialInventory({
    queryText: 'Pre-leased retail shop in Viman Nagar under ₹3 Cr',
    inventory: [preLeasedOffice, preLeasedRetail],
    config: noKeyConfig,
  });
  assert.equal(matched.parsedRequirement.transaction, 'Pre-Leased');
  assert.equal(matched.parsedRequirement.assetClass, 'Shop');
  assert.equal(matched.matches[0]?.propertyCode, 'PL-RET-1');
});

test('DEV04 P009 description generator & OG scrubbers block 3-3-4 phones, landlines, and Rs./INR confidential prices', async () => {
  const mockClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => ({
        id: 'int-p009-1',
        output_text: JSON.stringify({
          headline: 'Grade A Office in Kharadi · Call 987-654-3210',
          summary: 'Asking Rs. 1.5 Lac/mo (INR 150000). Office landline 020-26123456.',
          highlights: ['1500 sq.ft carpet', 'Direct 987 654 3210'],
          whatsappMessage: 'Call 987-654-3210 · Rent Rs. 1.5 Lac/mo',
          seoMetaDescription: 'Office in Kharadi Rs. 1.5 Lac/mo',
        }),
      }),
    },
  };
  const cfg = loadGeminiConfig({ GEMINI_API_KEY: 'AIzaTestFreeTierKey', GEMINI_MODEL: 'gemini-3.5-flash-lite' });
  const desc = await generateCommercialPropertyDescription(
    {
      location: 'Kharadi',
      assetClass: 'Office',
      transactionType: 'Lease',
      priceMode: 'on-request',
      priceOrRent: 150_000,
      carpetAreaSqFt: 1500,
    },
    { config: cfg, clientOverride: mockClient }
  );
  assert.doesNotMatch(desc.headline, /987-654-3210/);
  assert.doesNotMatch(desc.summary, /020-26123456|1\.5\s*Lac|150000/i);
  assert.doesNotMatch(desc.whatsappMessage, /987-654-3210|1\.5\s*Lac/i);
  assert.match(desc.summary, /Price on Request/);

  const prop = baseProp('CP-SEO-9', {
    projectName: 'Panchshil Call 987-654-3210',
    location: 'Kharadi 020-26123456',
  });
  const db = {
    isConfigured: () => true,
    listProperties: async () => [prop],
    getPropertyByIdOrCode: async () => prop,
  } as unknown as TlcDataRepository;
  const masterSheet = {
    isConfigured: () => false,
    isAuthorizedSheet: () => false,
  } as unknown as MasterSheetService;

  const og = await buildOgMetadataForRoutePath(
    '/properties/cp-seo-9',
    { headers: {}, get: () => '' } as unknown as Request,
    {} as Parameters<typeof buildOgMetadataForRoutePath>[2],
    db,
    masterSheet
  );
  assert.ok(og);
  assert.doesNotMatch(og.title, /987-654-3210/);
  assert.doesNotMatch(og.description, /020-26123456/);
});

test('DEV04 P009 UI panels expose manual-price Gemini sync and Pre-Leased / Coworking breakdown rows', () => {
  const mkt = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.match(mkt, /parseCurrencyInput\(priceLabel\)/);
  assert.match(mkt, /setProjectName\(''\)/);

  const calc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.match(calc, /Estimated Payback/);
  assert.match(calc, /Monthly Savings with Coworking/);
});
