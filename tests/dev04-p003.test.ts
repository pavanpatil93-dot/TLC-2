import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { matchCommercialInventory } from '../server/ai/leadAndMatcher.js';
import { loadGeminiConfig } from '../server/ai/config.js';
import { buildOgMetadataForRoutePath } from '../server/og.js';
import { sitemap } from '../server/searchPages.js';
import { summarizeLocalityBenchmarks, summarizeVerifiedAskingMarkets } from '../server/market/verifiedAskingBenchmarks.js';
import { matchPropertiesForRequirement, parseClientRequirementText } from '../src/utils/matching.js';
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

const mockReq = {} as Parameters<typeof buildOgMetadataForRoutePath>[1];
const mockConfig = {} as Parameters<typeof buildOgMetadataForRoutePath>[2];
const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetClient;

test('deterministic property extractor captures lease tenure, lock-in, rent-free days, and maintenance, and flags conflicting built-up areas', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const parsed = await extractCommercialPropertyFromText(
    'Furnished Office for lease at WTC Pune, Kharadi. Carpet 1,200 sq ft, Built-up 1,650 sq ft, Rent ₹1.25 Lac/mo, Lease tenure: 5 years, Lock-in: 36 months, Rent-free: 45 days, Maintenance: ₹12/sq.ft.',
    { config: noKeyConfig }
  );

  assert.equal(parsed.usedFallback, true);
  assert.equal(parsed.extracted.leaseTenureMonths, 60);
  assert.equal(parsed.extracted.lockInMonths, 36);
  assert.equal(parsed.extracted.rentFreeDays, 45);
  assert.equal(parsed.extracted.maintenanceText, '₹12/sq.ft.');

  const conflict = await extractCommercialPropertyFromText(
    'Office for lease in Kharadi. Built-up 1500 sq ft or Built-up 1800 sq ft, Rent ₹1 Lac/mo.',
    { config: noKeyConfig }
  );
  assert.equal(conflict.extracted.builtUpAreaSqFt, null);
  assert.ok(conflict.conflicts.some((c) => c.field === 'builtUpAreaSqFt'));
});

test('SEO OG builder enforces isPricePrivate guard and scrubs accidental phone/email leaks from public titles/descriptions', async () => {
  const dirtyProp: PropertyItem = {
    id: 'prop-priv-mode',
    propertyCode: 'CP-PRIV-9',
    dateAdded: '2026-12-23',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'Panchshil Tech Park +91 9822012345',
    location: 'Yerawada',
    unitNumber: '801',
    floor: '8',
    propertyType: 'Office',
    subType: 'IT Park Office',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2000,
    priceMode: 'private' as unknown as PropertyItem['priceMode'],
    priceOrRent: 180000,
    askingPriceUnit: 'INR',
    priceSale: null,
    rent: 180000,
    deposit: 900000,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-23',
    verifiedBy: 'Admin',
    ownerName: 'Confidential Owner',
    ownerPhone: '9822012345',
    source: 'Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-23',
  };

  const dirtyProj = {
    id: 'prj-clean-1',
    officialName: 'Solitaire Business Hub info@example.com',
    locality: 'Baner',
    division: 'Commercial',
    verificationStatus: 'Verified',
    priceRange: 'Call 9822012345',
  } as DirectoryProject;

  const mockDb = {
    isConfigured: () => true,
    getPropertyByIdOrCode: async () => dirtyProp,
    listProjects: async () => [dirtyProj],
  } as unknown as TlcDataRepository;

  const propMeta = await buildOgMetadataForRoutePath('/properties/CP-PRIV-9', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(propMeta && !propMeta.noIndex);
  assert.ok(propMeta.description.includes('Price on Request'));
  assert.equal((propMeta.structuredData as Record<string, unknown>)?.offers, undefined);
  assert.ok(!JSON.stringify(propMeta).includes('9822012345'));
  assert.ok(!JSON.stringify(propMeta).includes('180000'));

  const projMeta = await buildOgMetadataForRoutePath('/projects/prj-clean-1', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(projMeta && !projMeta.noIndex);
  assert.ok(!JSON.stringify(projMeta).includes('info@example.com'));
  assert.ok(!JSON.stringify(projMeta).includes('9822012345'));
});

test('DEV04 P003 UI contracts expose intelligence/calculators to brokers and keep editable marketing/ROI controls accessible', () => {
  const shell = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AppShell.tsx'), 'utf8');
  assert.match(shell, /Market Intelligence & Copy/);
  assert.match(shell, /Commercial Calculators/);
  assert.match(shell, /Requirement Matcher/);

  const marketing = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.match(marketing, /Editable Marketing Draft/);
  assert.match(marketing, /setSeats\(p\.workstations && p\.workstations > 0 \? String\(p\.workstations\) : ''\)/);

  const intel = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/PuneIntelligenceScreen.tsx'), 'utf8');
  assert.match(intel, /htmlFor="pune-intel-roi-price"/);
  assert.match(intel, /htmlFor="pune-intel-roi-esc"/);
  assert.match(intel, /summarizeLocalityBenchmarks\(evidenceInventory\)\s*\.filter/);
  assert.match(intel, /summarizeVerifiedAskingMarkets\(evidenceInventory\)\s*\.filter/);
  assert.match(intel, /summarizeCategoryBenchmarks\(filtered\)\s*\.filter/);
  assert.match(intel, /summarizeSupplyDemand\(evidenceInventory,\s*\[\]\)\s*\.filter/);

  const appTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appTsx, /canUseBrokerOrStaffMatcher/);
  assert.match(appTsx, /UserRole\.BROKER/);
});

test('DEV04 P004 12-category commercial AI matching and client requirement portfolio detection', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });
  const plotItem: PropertyItem = {
    id: 'prop-plot-1',
    propertyCode: 'CP-PLOT-1',
    dateAdded: '2026-12-23',
    tab: InventoryTab.OFFICE_OUTRIGHT,
    portfolio: 'Commercial',
    transactionType: 'Sale',
    projectName: 'Kharadi Business Plot',
    location: 'Kharadi',
    unitNumber: 'P1',
    floor: 'Ground',
    propertyType: 'Commercial Plot',
    subType: 'FSI Land Parcel',
    carpetAreaSqFt: 10000,
    builtUpAreaSqFt: 10000,
    priceMode: 'public',
    priceOrRent: 80_000_000,
    askingPriceUnit: 'INR',
    priceSale: 80_000_000,
    rent: null,
    deposit: null,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.BARE_SHELL,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-23',
    verifiedBy: 'Admin',
    ownerName: 'Owner',
    ownerPhone: '9800000000',
    source: 'Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-23',
  };

  const landMatch = await matchCommercialInventory({
    queryText: 'Need commercial land plot for sale in Kharadi under ₹10 Cr',
    inventory: [plotItem],
    config: noKeyConfig,
  });
  assert.equal(landMatch.matches.length, 1);
  assert.ok(landMatch.matches[0].reasons.some((r) => /Matches Commercial Land requirement/i.test(r)));

  const industrialItem: PropertyItem = {
    ...plotItem,
    id: 'prop-ind-1',
    propertyCode: 'CP-IND-1',
    propertyType: 'MIDC Gala',
    subType: 'Industrial Shed',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    priceOrRent: 200_000,
    priceSale: null,
    rent: 200_000,
  };
  const indMatch = await matchCommercialInventory({
    queryText: 'Need industrial shed or gala for lease in Kharadi under ₹3 Lac/mo',
    inventory: [industrialItem],
    config: noKeyConfig,
  });
  assert.equal(indMatch.matches.length, 1);
  assert.ok(indMatch.matches[0].reasons.some((r) => /Matches Industrial requirement/i.test(r)));

  for (const sample of [
    'Need logistics godown 5000 sq ft in Wagholi',
    'Looking for hospital wellness clinic in Baner',
    'Boutique hotel property for lease in Koregaon Park',
    'Commercial plot for sale in Hinjewadi',
    'Coaching institute space in Shivajinagar',
  ]) {
    assert.equal(parseClientRequirementText(sample).portfolio, 'Commercial', sample);
  }
});

test('DEV04 P005 client matcher extracts 12-category assetClass and ranks matching commercial categories higher', () => {
  const req = parseClientRequirementText('Need warehouse godown 5000 sq ft in Kharadi under ₹5 Lac/mo');
  assert.equal(req.assetClass, 'Warehouse / Logistics');
  assert.equal(req.portfolio, 'Commercial');

  const officeProp: PropertyItem = {
    id: 'prop-off-cat',
    propertyCode: 'CP-OFF-1',
    dateAdded: '2026-12-23',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'WTC Kharadi',
    location: 'Kharadi',
    unitNumber: '501',
    floor: '5',
    propertyType: 'Office',
    subType: 'IT Park Office',
    carpetAreaSqFt: 5000,
    builtUpAreaSqFt: 6500,
    priceMode: 'public',
    priceOrRent: 350_000,
    askingPriceUnit: 'INR',
    priceSale: null,
    rent: 350_000,
    deposit: null,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-23',
    verifiedBy: 'Admin',
    ownerName: 'Owner',
    ownerPhone: '9800000000',
    source: 'Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-23',
  };
  const warehouseProp: PropertyItem = {
    ...officeProp,
    id: 'prop-wh-cat',
    propertyCode: 'CP-WH-1',
    propertyType: 'Warehouse / Logistics',
    subType: 'Logistics Park',
  };

  const ranked = matchPropertiesForRequirement([officeProp, warehouseProp], req);
  assert.equal(ranked[0].property.id, 'prop-wh-cat');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[0].reasons.includes('Matches Warehouse / Logistics'));
  assert.ok(ranked[1].mismatchNotes.some((n) => n.includes('Category is Office vs requested Warehouse / Logistics')));

  const matcherUi = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/ClientMatcherScreen.tsx'), 'utf8');
  assert.match(matcherUi, /Asset Type:/);
});

test('DEV04 P005 SEO marks public discovery routes indexable, scrubs placeholder developers, and excludes private priceMode from benchmarks', async () => {
  const placeholderProj = {
    id: 'prj-clean-dev',
    officialName: 'Gera Imperium Alpha',
    developerName: 'Unknown Developer',
    locality: 'Kharadi',
    division: 'Commercial',
    verificationStatus: 'Verified',
  } as DirectoryProject;

  const mockDb = {
    isConfigured: () => true,
    listProperties: async () => [],
    listProjects: async () => [placeholderProj],
  } as unknown as TlcDataRepository;

  const projMeta = await buildOgMetadataForRoutePath('/projects/prj-clean-dev', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(projMeta && !projMeta.noIndex);
  assert.doesNotMatch(JSON.stringify(projMeta), /Unknown Developer/);

  for (const publicRoute of ['/flex', '/services', '/calculators', '/intelligence']) {
    const meta = await buildOgMetadataForRoutePath(publicRoute, mockReq, mockConfig, mockDb, mockMasterSheet);
    assert.ok(meta && !meta.noIndex, `${publicRoute} should be indexable`);
    assert.equal(meta.canonicalUrl, `https://www.theleasingcompany.in${publicRoute}`);
  }

  const xml = await sitemap(mockDb);
  for (const publicRoute of ['/flex', '/services', '/calculators', '/intelligence']) {
    assert.ok(xml.includes(`https://www.theleasingcompany.in${publicRoute}`), `sitemap missing ${publicRoute}`);
  }

  const mkProp = (id: string, priceMode: string): PropertyItem => ({
    id,
    propertyCode: id,
    dateAdded: '2026-12-23',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'EON Park',
    location: 'Kharadi',
    unitNumber: id,
    floor: '4',
    propertyType: 'Office',
    subType: 'IT Park',
    carpetAreaSqFt: 1000,
    builtUpAreaSqFt: 1200,
    priceMode: priceMode as PropertyItem['priceMode'],
    priceOrRent: 120000,
    askingPriceUnit: 'INR',
    priceSale: null,
    rent: 120000,
    deposit: null,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-23',
    verifiedBy: 'Admin',
    ownerName: 'Owner',
    ownerPhone: '9800000000',
    source: 'Owner',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-23',
  });

  const rows = [
    mkProp('P-1', 'public'),
    mkProp('P-2', 'public'),
    mkProp('P-3', 'public'),
    mkProp('P-PRIV', 'private'),
  ];
  const buildingSummary = summarizeVerifiedAskingMarkets(rows);
  assert.equal(buildingSummary[0]?.eligibleListingCount, 3);
  const localitySummary = summarizeLocalityBenchmarks(rows);
  assert.equal(localitySummary[0]?.eligibleListingCount, 3);
});
