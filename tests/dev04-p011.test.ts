import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadGeminiConfig } from '../server/ai/config.js';
import { extractClientRequirementAndLead } from '../server/ai/leadAndMatcher.js';
import { extractCommercialPropertyFromText } from '../server/ai/propertyExtractor.js';
import { createAiRouter } from '../server/ai/routes.js';
import { InventoryTab, ArchiveStatus, AvailabilityStatus, FurnishingType, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';
import { parseClientRequirementText } from '../src/utils/matching.js';

const baseLandProp = (id: string): PropertyItem => ({
  id,
  propertyCode: id,
  dateAdded: '2026-12-24',
  tab: InventoryTab.OFFICE_OUTRIGHT,
  portfolio: 'Commercial',
  transactionType: 'Sale',
  projectName: 'Hinjewadi Commercial Plot',
  location: 'Hinjewadi',
  unitNumber: 'Plot-9',
  floor: 'Ground',
  propertyType: 'Commercial Land',
  subType: 'Commercial Land / Plot',
  carpetAreaSqFt: 10000,
  builtUpAreaSqFt: 10000,
  priceMode: 'public',
  priceOrRent: 50_000_000,
  askingPriceUnit: 'INR',
  priceSale: 50_000_000,
  rent: null,
  deposit: null,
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
});

test('DEV04 P011 property extractor infers transaction/tab from explicit Rent/Asking Price and guards locality/tenant false positives', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const rentOnly = await extractCommercialPropertyFromText(
    'Office in IT Park Kharadi, 1200 sq ft carpet, Rent: ₹95,000, Deposit: 6 months',
    { config: noKeyConfig }
  );
  assert.equal(rentOnly.extracted.transactionType, 'Lease');
  assert.equal(rentOnly.extracted.tab, InventoryTab.OFFICE_LEASE);
  assert.equal(rentOnly.extracted.priceOrRent, 95_000);
  assert.equal(rentOnly.extracted.projectName, null);
  assert.equal(rentOnly.extracted.location, 'Kharadi');

  const saleOnly = await extractCommercialPropertyFromText(
    'Showroom in Baner, 1800 sq ft, Asking Price: ₹3.5 Cr',
    { config: noKeyConfig }
  );
  assert.equal(saleOnly.extracted.transactionType, 'Sale');
  assert.equal(saleOnly.extracted.tab, InventoryTab.SHOP_OUTRIGHT);
  assert.equal(saleOnly.extracted.priceOrRent, 35_000_000);

  const preLeasedTenantPhrase = await extractCommercialPropertyFromText(
    'Pre-leased office with running tenant in Kharadi, 2000 sq ft, Current Rent: ₹1.6 Lac/mo, Asking Price: ₹3.2 Cr, ROI: 6%',
    { config: noKeyConfig }
  );
  assert.equal(preLeasedTenantPhrase.extracted.transactionType, 'Pre-Leased Sale');
  assert.equal(preLeasedTenantPhrase.extracted.tab, InventoryTab.PRE_LEASED);
  assert.equal(preLeasedTenantPhrase.extracted.tenantName, null);
});

test('DEV04 P011 lead extractor ignores area k-suffixes as budgets and preserves Office-in-Building classification', async () => {
  const noKeyConfig = loadGeminiConfig({ GEMINI_API_KEY: '' });

  const warehouse = await extractClientRequirementAndLead(
    'Need 10k sq ft warehouse in Chakan MIDC, budget ₹2.5 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(warehouse.leadBrief.assetClass, 'Warehouse');
  assert.equal(warehouse.leadBrief.budgetMaxInr, 250_000);
  assert.equal(warehouse.conflicts.some((c) => c.field === 'budgetMaxInr'), false);

  const officeInBuilding = await extractClientRequirementAndLead(
    'Need 1500 sq ft office in Commercial Building, Kharadi under ₹1.5 Lac/mo',
    { config: noKeyConfig }
  );
  assert.equal(officeInBuilding.leadBrief.assetClass, 'Office');
});

test('DEV04 P011 client matcher parses area ranges via midpoint and routes match-requirements includeLandOrPlot', async () => {
  const ranged = parseClientRequirementText('Office for rent 1500-2500 sq ft in Kharadi under ₹2 Lac/mo');
  assert.equal(ranged.targetAreaSqFt, 2000);
  assert.equal(ranged.targetBudget, 200_000);

  const app = express();
  app.use('/api/ai/assistant', createAiRouter({
    config: loadGeminiConfig({ GEMINI_API_KEY: 'test-key' }),
    clientOverride: {
      interactions: {
        async create() {
          throw new Error('force deterministic fallback');
        },
      },
    },
    getExistingInventory: () => [baseLandProp('LAND-HJ-1')],
  }));

  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const excludedResp = await fetch(`http://127.0.0.1:${port}/api/ai/assistant/match-requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queryText: 'Investment property in Hinjewadi',
        includeLandOrPlot: false,
      }),
    });
    assert.equal(excludedResp.status, 200);
    const excludedJson = (await excludedResp.json()) as { ok: boolean; result: { matches: unknown[] } };
    assert.equal(excludedJson.result.matches.length, 0);

    const includedResp = await fetch(`http://127.0.0.1:${port}/api/ai/assistant/match-requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queryText: 'Investment property in Hinjewadi',
        includeLandOrPlot: true,
      }),
    });
    assert.equal(includedResp.status, 200);
    const includedJson = (await includedResp.json()) as { ok: boolean; result: { matches: unknown[] } };
    assert.equal(includedJson.result.matches.length, 1);
  } finally {
    server.close();
  }
});

test('DEV04 P011 calculator & intelligence UI expose Sale/Lease Built-Up PSF and mobile numeric inputMode', () => {
  const calcSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CommercialCalculatorsPanel.tsx'), 'utf8');
  assert.ok(calcSrc.includes('Lease PSF (Monthly Rent / Built-Up)'));
  assert.ok(calcSrc.includes('Sale PSF (Acquisition Value / Built-Up)'));
  assert.ok(calcSrc.includes('inputMode="decimal"'));

  const intelSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/PuneIntelligenceScreen.tsx'), 'utf8');
  assert.ok(intelSrc.includes('inputMode="decimal"'));
});
