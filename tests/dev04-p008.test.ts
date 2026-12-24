import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadGeminiConfig } from '../server/ai/config.js';
import { extractCommercialProjectBrochure } from '../server/ai/brochureExtractor.js';
import { extractClientRequirementAndLead, matchCommercialInventory } from '../server/ai/leadAndMatcher.js';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { canonicalizeLocation, parseClientRequirementText } from '../src/utils/matching.js';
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

test('DEV04 P008 location canonicalization prioritizes Koregaon Park Annexe / KP Annexe and avoids Campus->Camp false positives', async () => {
  assert.equal(canonicalizeLocation('KP Annexe, Pune'), 'Koregaon Park Annexe');
  assert.equal(canonicalizeLocation('Office in Koregaon Park Annexe'), 'Koregaon Park Annexe');

  const kpAnnexeReq = parseClientRequirementText('Need office in KP Annexe 2000 sq ft');
  assert.deepEqual(kpAnnexeReq.locations, ['Koregaon Park Annexe']);

  const kpAnnexeFullReq = parseClientRequirementText('Need office in Koregaon Park Annexe 2000 sq ft');
  assert.deepEqual(kpAnnexeFullReq.locations, ['Koregaon Park Annexe']);

  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const leadCampus = await extractClientRequirementAndLead(
    'Need 3000 sq ft office in IT Campus, Kharadi under ₹2.5 Lac/mo',
    { config: noKeyConfig }
  );
  assert.deepEqual(leadCampus.leadBrief.locations, ['Kharadi']);

  const leadAnnexe = await extractClientRequirementAndLead(
    'Need 2000 sq ft office in Koregaon Park Annexe for rent',
    { config: noKeyConfig }
  );
  assert.deepEqual(leadAnnexe.leadBrief.locations, ['Koregaon Park Annexe']);
});

test('DEV04 P008 matchCommercialInventory excludes unverified, pending/rejected, and source-missing listings', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const verifiedApproved = baseProp('CP-OK-1');
  const pendingProp = baseProp('CP-PEND-1', { approvalStatus: 'Pending' });
  const unverifiedProp = baseProp('CP-UNVER-1', { verificationStatus: VerificationStatus.PENDING });
  const missingSourceProp = baseProp('CP-MISS-1', { sourceMissingFromMasterSheet: true });

  const matched = await matchCommercialInventory({
    queryText: 'Need office for lease in Kharadi 1500 sq ft',
    inventory: [verifiedApproved, pendingProp, unverifiedProp, missingSourceProp],
    config: noKeyConfig,
  });

  assert.deepEqual(
    matched.matches.map((m) => m.propertyCode),
    ['CP-OK-1']
  );
});

test('DEV04 P008 property & brochure extractors handle campus/annexe boundaries, full INR sale prices, and non-hallucinated project names', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const extracted = await extractCommercialPropertyFromText(
    'Office space in IT Park for rent in IT Campus, Koregaon Park Annexe, Carpet 1400 sq ft, Rent ₹1.1 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(extracted.extracted.location, 'Koregaon Park Annexe');
  assert.equal(extracted.extracted.projectName, null);

  const saleFullInr = await extractCommercialPropertyFromText(
    'Office for sale in Kharadi, Carpet 1200 sq ft, Asking price ₹1,50,00,000',
    { config: noKeyConfig }
  );
  assert.equal(saleFullInr.extracted.priceSale, 15_000_000);
  assert.equal(saleFullInr.extracted.priceOrRent, 15_000_000);

  const brochure = await extractCommercialProjectBrochure({
    pagesText: ['Project: Solitaire Annex\nDeveloper: Solitaire Group\nLocation: Koregaon Park Annexe, Pune\nRERA: P52100099999'],
    config: noKeyConfig,
  });
  assert.equal(brochure.projectDraft.locality, 'Koregaon Park Annexe');
});

test('DEV04 P008 CommercialCalculatorsPanel exposes lease+sale brokerage with GST and yield breakdowns', () => {
  const calcUi = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.match(calcUi, /Lease Brokerage \(Months of Rent\)/);
  assert.match(calcUi, /Lease Brokerage \(Incl\./);
  assert.match(calcUi, /Annual Net Operating Income/);
});
