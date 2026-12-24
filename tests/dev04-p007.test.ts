import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { loadGeminiConfig } from '../server/ai/config.js';
import { extractUnitSpecs } from '../src/utils/extractUnitSpecs.js';
import {
  canonicalizeLocation,
  matchPropertiesForRequirement,
  parseClientRequirementText,
} from '../src/utils/matching.js';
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
  builtUpAreaSqFt: 2100,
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

test('DEV04 P007 client matcher avoids kp substring false positives, parses unprefixed INR rent, and matches subType categories', () => {
  const workplace = parseClientRequirementText('Need workplace in Kharadi 1,500 sq ft rent ₹1,50,000/mo');
  assert.deepEqual(workplace.locations, ['Kharadi']);
  assert.equal(workplace.targetBudget, 150_000);
  assert.equal(workplace.targetAreaSqFt, 1500);

  assert.equal(canonicalizeLocation('workplace'), 'workplace');
  assert.equal(canonicalizeLocation('KP'), 'Koregaon Park');
  const explicitKp = parseClientRequirementText('Office in KP under ₹2 Lac/mo');
  assert.deepEqual(explicitKp.locations, ['Koregaon Park']);

  const areaNotBudget = parseClientRequirementText('Office ₹ 1500 sq ft in Baner');
  assert.equal(areaNotBudget.targetBudget, null);

  const coworkReq = parseClientRequirementText('Need coworking space in Kharadi 1,500 sq ft');
  const coworkSubType = baseProp('CP-CW-1', {
    propertyType: 'Office',
    subType: 'Coworking / Flexible Workspace',
  });
  const plainOffice = baseProp('CP-OFF-1', {
    propertyType: 'Office',
    subType: 'IT Park Office',
  });
  const ranked = matchPropertiesForRequirement([plainOffice, coworkSubType], coworkReq);
  assert.equal(ranked[0].property.id, 'CP-CW-1');
  assert.ok(ranked[0].reasons.includes('Matches Coworking / Flexible Workspace'));
});

test('DEV04 P007 extractUnitSpecs supports kVA power load and count labels with trailing units', () => {
  const parsed = extractUnitSpecs(
    'Carpet: 1,200 sq ft\nPower load: 50 kVA\nWorkstations: 25 seats\nCabins: 4 cabins\nWashrooms: 2 washrooms'
  );
  assert.equal(parsed.carpet, '1200');
  assert.equal(parsed.power, '50');
  assert.equal(parsed.seats, '25');
  assert.equal(parsed.cabins, '4');
  assert.equal(parsed.washrooms, '2');
});

test('DEV04 P007 property extractor does not confuse Office/Shop area figures with unitNumber', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const areaPrompt = await extractCommercialPropertyFromText(
    'Office 1200 sq ft for lease in Kharadi, Rent ₹1.2 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(areaPrompt.extracted.unitNumber, null);

  const explicitUnit = await extractCommercialPropertyFromText(
    'Office No. 402 at EON Free Zone, Kharadi, Carpet 1200 sq ft, Rent ₹1.2 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(explicitUnit.extracted.unitNumber, '402');
});

test('DEV04 P007 UI contracts enforce ClientMatcher unitNumber privacy, blank-price marketing privacy, and escalation schedule table', () => {
  const matcherUi = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/ClientMatcherScreen.tsx'), 'utf8');
  assert.match(matcherUi, /isStaffSession && portalView === 'admin' && p\.unitNumber/);

  const mktUi = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.match(mktUi, /const blankOrOnRequest = !priceLabel\.trim\(\)/);
  assert.match(mktUi, /replace\(\/\[\^a-zA-Z0-9\\u0900-\\u097F\]\/g,\s*''\)/);

  const calcUi = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.match(calcUi, /tableHeaders:\s*\['Interval',\s*'Months',\s*'Monthly Rent',\s*'Interval Total'\]/);
});
