import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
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
  dateAdded: '2026-12-20',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectName: 'WTC Pune',
  location: 'Kharadi',
  unitNumber: '405',
  floor: '4',
  propertyType: 'Office',
  subType: 'IT Park Office',
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2000,
  priceMode: 'public',
  priceOrRent: 150000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 150000,
  deposit: 900000,
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  approvalStatus: 'Approved',
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'Admin',
  ownerName: 'Private Owner',
  ownerPhone: '9822000000',
  source: 'Owner',
  remarks: '',
  images: [],
  lastUpdated: '2026-12-20',
  ...overrides,
});

test('client requirement matcher enforces Pre-Leased boundary, Devanagari locations, and priceMode privacy', () => {
  const preLeasedReq = parseClientRequirementText('Pre-leased commercial office in खराडी under ₹5 Cr');
  assert.equal(preLeasedReq.transaction, 'Pre-Leased');
  assert.ok(preLeasedReq.locations.includes('Kharadi'));
  assert.equal(preLeasedReq.targetBudget, 50_000_000);

  const vacantSale = baseProp('vacant-sale', {
    tab: InventoryTab.OFFICE_OUTRIGHT,
    transactionType: 'Sale',
    priceOrRent: 25_000_000,
    priceSale: 25_000_000,
    rent: null,
  });
  const preLeasedSale = baseProp('pre-leased-1', {
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased Sale',
    priceOrRent: 45_000_000,
    priceSale: 45_000_000,
    rent: 300_000,
  });
  const privatePreLeased = baseProp('pre-leased-priv', {
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased Sale',
    priceMode: 'on-request',
    priceOrRent: 10_000_000,
    priceSale: 10_000_000,
  });

  const matches = matchPropertiesForRequirement([vacantSale, preLeasedSale, privatePreLeased], preLeasedReq);
  assert.deepEqual(matches.map((m) => m.property.id), ['pre-leased-1', 'pre-leased-priv']);
  assert.equal(matches.some((m) => m.property.id === 'vacant-sale'), false);

  const privMatch = matches.find((m) => m.property.id === 'pre-leased-priv')!;
  assert.ok(privMatch.mismatchNotes.includes('Price on request; verify commercial fit'));
  assert.ok(!privMatch.reasons.some((r) => r.includes('Within target budget')));
});

test('DEV04 P002 UI, SEO robots.txt, and calculator surface contracts are present', () => {
  const calcPanel = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.match(calcPanel, /annualCashFlowProjection/);
  assert.match(calcPanel, /investmentIrrAndNpv/);
  assert.match(calcPanel, /commercialGstCalculation/);
  assert.match(calcPanel, /16\. Cash Flow Projection/);
  assert.match(calcPanel, /17\. IRR & NPV/);
  assert.match(calcPanel, /18\. Commercial GST/);

  const intelScreen = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/PuneIntelligenceScreen.tsx'), 'utf8');
  assert.match(intelScreen, /summarizeLocalityBenchmarks\(evidenceInventory\)/);
  assert.match(intelScreen, /UserRole\.BROKER/);

  const mktPanel = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.match(mktPanel, /\/api\/ai\/assistant\/generate-description/);
  assert.match(mktPanel, /isPricePrivate/);

  const matcherScreen = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/ClientMatcherScreen.tsx'), 'utf8');
  assert.match(matcherScreen, /isPricePrivate\(p\)/);

  const appTs = fs.readFileSync(path.resolve(process.cwd(), 'server/app.ts'), 'utf8');
  assert.match(appTs, /app\.get\(\['\/sitemap\.xml', '\/api\/sitemap\.xml'\]/);

  const robotsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.match(robotsTxt, /Disallow: \/api\//);
  assert.match(robotsTxt, /Disallow: \/admin/);
  assert.match(robotsTxt, /Allow: \/api\/og\//);
  assert.match(robotsTxt, /Sitemap: https:\/\/www\.theleasingcompany\.in\/sitemap\.xml/);
});
