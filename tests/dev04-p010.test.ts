import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadGeminiConfig } from '../server/ai/config.js';
import { matchCommercialInventory } from '../server/ai/leadAndMatcher.js';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { getNearbyLocations, parseClientRequirementText } from '../src/utils/matching.js';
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
  projectName: 'Chakan Logistics Park',
  location: 'Chakan MIDC',
  unitNumber: 'W-12',
  floor: 'Ground',
  propertyType: 'Warehouse',
  subType: 'Warehouse / Logistics',
  carpetAreaSqFt: 2400,
  builtUpAreaSqFt: 2800,
  priceMode: 'public',
  priceOrRent: 120_000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 120_000,
  deposit: 600_000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.BARE_SHELL,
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

test('DEV04 P010 client matcher ignores area-after-rent as budget and resolves MIDC/corridor aliases', () => {
  const areaNotBudget = parseClientRequirementText('Office for rent 5000 sq ft in Kharadi');
  assert.equal(areaNotBudget.transaction, 'Lease');
  assert.equal(areaNotBudget.targetAreaSqFt, 5000);
  assert.equal(areaNotBudget.targetBudget, null);

  const commaAreaNotBudget = parseClientRequirementText('Showroom for rent 10,000 sqft on SB Road');
  assert.equal(commaAreaNotBudget.targetAreaSqFt, 10_000);
  assert.equal(commaAreaNotBudget.targetBudget, null);
  assert.deepEqual(commaAreaNotBudget.locations, ['Shivajinagar']);

  const chakan = parseClientRequirementText('Warehouse 12000 sq ft in Chakan');
  assert.deepEqual(chakan.locations, ['Chakan MIDC']);
  assert.equal(chakan.assetClass, 'Warehouse / Logistics');
  assert.ok(getNearbyLocations('Chakan MIDC').includes('PCMC'));

  const talegaonMr = parseClientRequirementText('तळेगाव मध्ये वेअरहाऊस 8000 sq ft');
  assert.deepEqual(talegaonMr.locations, ['Talegaon MIDC']);

  const bavdhan = parseClientRequirementText('Office for rent 2000 sq ft in Bavdhan');
  assert.deepEqual(bavdhan.locations, ['Bavdhan']);
});

test('DEV04 P010 property extractor ignores per-sq.ft rate expressions when parsing total rent or sale price', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const rateAndTotal = await extractCommercialPropertyFromText(
    'Office for rent in Kharadi 1500 sq ft, Rent: ₹95/sq.ft, Total Rent: ₹1.42 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(rateAndTotal.extracted.rent, 142_000);
  assert.equal(rateAndTotal.extracted.priceOrRent, 142_000);
  assert.equal(rateAndTotal.conflicts.some((c) => c.field === 'rent'), false);

  const onlyPsfRate = await extractCommercialPropertyFromText(
    'Office for rent 1500 sq ft in Kharadi ₹95/sq.ft',
    { config: noKeyConfig }
  );
  assert.equal(onlyPsfRate.extracted.rent, null);
  assert.equal(onlyPsfRate.extracted.priceOrRent, null);

  const salePsfRate = await extractCommercialPropertyFromText(
    'Office for sale 2000 sq ft in Baner, Price: ₹1,10,000/sq.ft',
    { config: noKeyConfig }
  );
  assert.equal(salePsfRate.extracted.priceSale, null);
});

test('DEV04 P010 lead matcher scores range-area matches and full CommercialAssetCategory names accurately', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const warehouse = baseProp('WH-CH-1');

  const rangeMatch = await matchCommercialInventory({
    queryText: 'Warehouse for rent 2000-3500 sq ft in Chakan under ₹1.5 Lac/mo',
    inventory: [warehouse],
    config: noKeyConfig,
  });
  assert.equal(rangeMatch.matches.length, 1);
  assert.ok(rangeMatch.matches[0].reasons.includes('Within requested area range'));
  assert.ok(rangeMatch.matches[0].reasons.some((r) => /Exact micro-market match/i.test(r)));

  const categoryMatch = await matchCommercialInventory({
    leadBrief: {
      clientNameHint: null,
      clientTypeHint: null,
      segment: 'Commercial',
      assetClass: 'Warehouse / Logistics' as unknown as 'Warehouse',
      propertyType: 'Warehouse',
      transaction: 'Lease',
      locations: ['Chakan MIDC'],
      preferredProjects: [],
      minAreaSqFt: 2000,
      maxAreaSqFt: 3000,
      targetAreaSqFt: 2500,
      budgetMaxInr: 150_000,
      budgetDisplay: 'Up to ₹1,50,000',
      furnishingPreference: null,
      urgency: null,
      timelineText: null,
      workstationsNeeded: null,
      requirementSummary: 'Warehouse in Chakan MIDC',
    },
    inventory: [warehouse],
    config: noKeyConfig,
  });
  assert.equal(categoryMatch.matches.length, 1);
  assert.ok(categoryMatch.matches[0].reasons.some((r) => /Matches Warehouse \/ Logistics requirement/i.test(r)));
});

test('DEV04 P010 marketing generator surfaces deterministic fallback notice when live Gemini falls back', () => {
  const mkt = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.match(mkt, /if \(res\.data\.result\.usedFallback\)/);
});
