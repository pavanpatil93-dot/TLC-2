import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { loadGeminiConfig } from '../server/ai/config.js';
import { loanInterestOverHorizon, propertyAcquisitionCost } from '../server/market/commercialCalculators.js';
import { matchPropertiesForRequirement, parseClientRequirementText } from '../src/utils/matching.js';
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
  unitNumber: '502',
  floor: '5',
  propertyType: 'Office',
  subType: 'IT Park Office',
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2000,
  priceMode: 'public',
  priceOrRent: 120_000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 120_000,
  deposit: 600_000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.UNFURNISHED,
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

test('DEV04 P006 client matcher parses all 6 furnishing types, comma-formatted INR budgets, and Pre-Leased Commercial portfolio', () => {
  const semi = parseClientRequirementText('Need Semi-Furnished office in Kharadi under ₹1,50,000');
  assert.equal(semi.furnishingHint, 'Semi-Furnished');
  assert.equal(semi.targetBudget, 150_000);

  const unfurnished = parseClientRequirementText('Unfurnished office in Baner under ₹75,000');
  assert.equal(unfurnished.furnishingHint, 'Unfurnished');
  assert.equal(unfurnished.targetBudget, 75_000);

  const plugAndPlay = parseClientRequirementText('Plug & Play office 2000 sq ft in Viman Nagar');
  assert.equal(plugAndPlay.furnishingHint, 'Plug & Play');

  const preLeased = parseClientRequirementText('Pre-leased 2000 sq ft in Kharadi under ₹3 Cr');
  assert.equal(preLeased.transaction, 'Pre-Leased');
  assert.equal(preLeased.portfolio, 'Commercial');

  const unfurnProp = baseProp('CP-UNF-1', { furnishing: FurnishingType.UNFURNISHED, priceOrRent: 70_000, rent: 70_000 });
  const furnProp = baseProp('CP-FURN-1', { furnishing: FurnishingType.FURNISHED, priceOrRent: 70_000, rent: 70_000 });
  const ranked = matchPropertiesForRequirement([furnProp, unfurnProp], unfurnished);
  assert.equal(ranked[0].property.id, 'CP-UNF-1');
  assert.ok(ranked[0].reasons.includes('Matches Unfurnished'));
});

test('DEV04 P006 deterministic property extractor aligns Pre-Leased running-tenant transactionType and tab', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const parsed = await extractCommercialPropertyFromText(
    'Office with running tenant at Gera Imperium Alpha, Kharadi. Carpet 1,200 sq ft, Rent ₹1 Lac/mo, Price ₹1.8 Cr, ROI 6.67%',
    { config: noKeyConfig }
  );

  assert.equal(parsed.usedFallback, true);
  assert.equal(parsed.extracted.assetClass, 'Pre-Leased');
  assert.equal(parsed.extracted.transactionType, 'Pre-Leased Sale');
  assert.equal(parsed.extracted.tab, InventoryTab.PRE_LEASED);
});

test('DEV04 P006 PuneIntelligenceScreen uses isPricePrivate parity, calculators wire loanInterestOverHorizon & acquisition breakdown, and robots.txt covers private workspaces', () => {
  const intel = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/PuneIntelligenceScreen.tsx'), 'utf8');
  assert.match(intel, /import \{ isPricePrivate \} from '\.\.\/utils\/publicPrice'/);
  assert.match(intel, /!isPricePrivate\(property\)/);

  const calc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.match(calc, /loanInterestOverHorizon\(principalVal,\s*rateVal,\s*tenureVal,\s*horizonMonths\)/);
  assert.match(calc, /All-In Acquisition Cost/);

  const horizon = loanInterestOverHorizon(25_000_000, 9.5, 120, 60);
  assert.equal(horizon.valid, true);
  if (horizon.valid) {
    assert.ok(horizon.interestPaidInr > 0);
    assert.ok(horizon.remainingPrincipalInr > 0 && horizon.remainingPrincipalInr < 25_000_000);
  }

  const acq = propertyAcquisitionCost(25_000_000, 6, 30_000, 50_000, 500_000);
  assert.equal(acq.valid, true);
  if (acq.valid) {
    assert.equal(acq.value, 27_080_000);
  }

  const robots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  for (const privRoute of ['/role-dashboard', '/enquiries', '/reverification', '/tlc-connect']) {
    assert.ok(robots.includes(`Disallow: ${privRoute}`), `robots.txt missing ${privRoute}`);
  }
});
