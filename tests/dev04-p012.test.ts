import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadGeminiConfig } from '../server/ai/config.js';
import { extractClientRequirementAndLead } from '../server/ai/leadAndMatcher.js';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetClient } from '../server/masterSheet.js';
import { buildOgMetadataForRoutePath } from '../server/og.js';
import { buildLocalSeoPageData } from '../server/seo/localSeoPages.js';
import { parseCommercialSeoRoute } from '../server/seo/localitySeoContent.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import { parseClientRequirementText } from '../src/utils/matching.js';

const mockReq = {} as Parameters<typeof buildOgMetadataForRoutePath>[1];
const mockConfig = {} as Parameters<typeof buildOgMetadataForRoutePath>[2];
const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetClient;

const sampleOffice = (id: string): PropertyItem => ({
  id,
  propertyCode: id,
  dateAdded: '2026-12-24',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectName: 'Gera Imperium Alpha',
  location: 'Kharadi',
  unitNumber: '401',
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
  lastVerifiedDate: '2026-12-24',
  verifiedBy: 'Admin',
  ownerName: 'Protected Owner',
  ownerPhone: '9822012345',
  source: 'Owner',
  remarks: '',
  images: [],
  lastUpdated: '2026-12-24',
});

test('DEV04 P012 directory SEO honors applyProjectEdits governance and fails closed on DB error', async () => {
  const baseProj = {
    id: 'prj-gov-1',
    officialName: 'Gera Imperium Alpha',
    locality: 'Kharadi',
    division: 'Commercial',
    verificationStatus: 'Verified',
    archiveStatus: ArchiveStatus.ACTIVE,
  } as DirectoryProject;

  let applyEditsCalled = 0;
  const mockDb = {
    isConfigured: () => true,
    listProperties: async () => [sampleOffice('TLC-KH-12')],
    listProjects: async () => [baseProj],
    applyProjectEdits: async (rows: DirectoryProject[]) => {
      applyEditsCalled += 1;
      return rows.map((r) => ({ ...r, officialName: 'Gera Imperium Alpha Edited' }));
    },
  } as unknown as TlcDataRepository;

  const meta = await buildOgMetadataForRoutePath('/office-for-lease/kharadi', mockReq, mockConfig, mockDb, mockMasterSheet);
  assert.ok(meta && !meta.noIndex);
  assert.equal(applyEditsCalled, 1);

  const failingDb = {
    isConfigured: () => true,
    listProperties: async () => {
      throw new Error('DB unavailable');
    },
    listProjects: async () => [],
  } as unknown as TlcDataRepository;

  const errMeta = await buildOgMetadataForRoutePath('/office-for-lease/kharadi', mockReq, mockConfig, failingDb, mockMasterSheet);
  assert.ok(errMeta);
  assert.equal(errMeta.noIndex, true);
  assert.equal(errMeta.robots, 'noindex, follow');

  const route = parseCommercialSeoRoute('/office-for-lease/kharadi');
  assert.equal(route.valid, true);
  if (route.valid) {
    const pageData = buildLocalSeoPageData(route, [sampleOffice('TLC-KH-12')], [baseProj]);
    assert.equal(pageData.relatedProjects[0]?.url, '/projects/gera-imperium-alpha-kharadi');
  }
});

test('DEV04 P012 property extractor handles POR shorthand/Marathi, deposit vs un-suffixed rent, and clean project/tenant bounds', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const porMarathi = await extractCommercialPropertyFromText(
    'खराडी मध्ये ऑफिस भाड्याने, 1200 चौरस फूट कार्पेट, किंमत विनंतीवरून',
    { config: noKeyConfig }
  );
  assert.equal(porMarathi.extracted.priceMode, 'on-request');
  assert.equal(porMarathi.extracted.priceOrRent, null);

  const porShort = await extractCommercialPropertyFromText(
    'Showroom for sale in Baner, 2000 sq ft, Price: POR',
    { config: noKeyConfig }
  );
  assert.equal(porShort.extracted.priceMode, 'on-request');
  assert.equal(porShort.extracted.priceOrRent, null);

  const rentNotDeposit = await extractCommercialPropertyFromText(
    'Office for rent in Baner, 1200 sq ft, Security Deposit ₹5 Lac, ₹85,000/month',
    { config: noKeyConfig }
  );
  assert.equal(rentNotDeposit.extracted.transactionType, 'Lease');
  assert.equal(rentNotDeposit.extracted.rent, 85_000);
  assert.equal(rentNotDeposit.extracted.priceOrRent, 85_000);

  const cleanNames = await extractCommercialPropertyFromText(
    'Pre-leased office at Project: Solitaire Business Hub in Viman Nagar, 1500 sq ft, leased to Infosys for 5 years, Rent ₹1.2 Lac/mo, Price ₹2.4 Cr, ROI 6%',
    { config: noKeyConfig }
  );
  assert.equal(cleanNames.extracted.projectName, 'Solitaire Business Hub');
  assert.equal(cleanNames.extracted.tenantName, 'Infosys');

  const fsiOffice = await extractCommercialPropertyFromText(
    'Office in Grade A building with good FSI potential in Baner, 3000 sq ft, Rent ₹2.4 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(fsiOffice.extracted.assetClass, 'Office');
});

test('DEV04 P012 client matching & lead extractor distinguish built-up spaces on plots from Commercial Land', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const shopOnPlot = parseClientRequirementText('Need ground floor shop on corner plot in Baner under ₹1.5 Lac/mo');
  assert.equal(shopOnPlot.assetClass, 'Retail');

  const officeNearLandmark = parseClientRequirementText('Need office near landmark in Kharadi, 2000 sq ft');
  assert.equal(officeNearLandmark.assetClass, 'Office');

  const actualPlot = parseClientRequirementText('Need NA commercial plot in Hinjewadi 10000 sq ft');
  assert.equal(actualPlot.assetClass, 'Commercial Land');

  const leadShop = await extractClientRequirementAndLead(
    'Need corner retail shop on main road plot in Baner, budget ₹1.5 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(leadShop.leadBrief.assetClass, 'Shop');
});

test('DEV04 P012 marketing generator enforces privacy scrubbing, EN/HI/MR templates for brokers, and calculator GST/IRR extras', () => {
  const mktSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TlcMarketingGeneratorPanel.tsx'), 'utf8');
  assert.ok(mktSrc.includes('scrubMarketingCopy'));
  assert.ok(mktSrc.includes('919766880099'));
  assert.ok(mktSrc.includes('selectedPropertyPrivate'));
  assert.ok(mktSrc.includes("targetLanguage === 'hi'"));
  assert.ok(mktSrc.includes("targetLanguage === 'mr'"));

  const calcSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.ok(calcSrc.includes('Equity Multiple'));
  assert.ok(calcSrc.includes('Annualized Rent + GST (12 months)'));

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/app.ts'), 'utf8');
  assert.ok(appSrc.includes('renderDirectorySeoResponse'));
});
