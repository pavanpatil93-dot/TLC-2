import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import {
  FLOOR_OPTIONS,
  INTAKE_MODE_OPTIONS,
  SQM_TO_SQFT,
  buildVaultStrippedShareText,
  calculateCadAreaFromDimensions,
  calculateGrossYieldPct,
  computeFileDedupeKey,
  computeParserMissingFields,
  computePublishGateChecklist,
  computeUnitLiveMetrics,
  detectCombinedStockWarning,
  deterministicParsePropertyUpload,
  emptyUnit,
  normalizeUnitNumberPreservingFormat,
  parseIndianMoney,
  parseTransposedCostSheetText,
  stripBase64FromResponse,
  suggestIntakeMode,
} from '../src/utils/aiPropertyParser.js';
import { extractShareIntakePackage } from '../server/ai/shareIntakeExtractor.js';
import { createAiRouter } from '../server/ai/routes.js';
import type { GeminiInteractionsClient } from '../server/ai/client.js';

test('parseIndianMoney parses Lac, Lakh, Cr, Crore, formatted INR commas, and rejects unknown values without returning 0', () => {
  assert.equal(parseIndianMoney('1.5 Lac'), 150_000);
  assert.equal(parseIndianMoney('₹2.25 Lakhs'), 225_000);
  assert.equal(parseIndianMoney('3.2 Cr'), 32_000_000);
  assert.equal(parseIndianMoney('Rs. 1.05 Crore'), 10_500_000);
  assert.equal(parseIndianMoney('₹1,12,00,000'), 11_200_000);
  assert.equal(parseIndianMoney('85K'), 85_000);
  assert.equal(parseIndianMoney('On Request'), null);
  assert.equal(parseIndianMoney('N/A'), null);
  assert.equal(parseIndianMoney(''), null);
  assert.equal(parseIndianMoney(0), null);
});

test('multi-unit stacked flyer parses units[] array and separates contacts_vault[]', () => {
  const flyerText = [
    'Platinum Capital',
    'Kharadi, Pune | MahaRERA: P52100028491',
    'Unit 4: 1,200 sq.ft carpet | Rent: ₹1.2 Lac | Asking Price: ₹2.4 Cr',
    'Unit 2: 950 sq.ft carpet | Rent: ₹95,000 | Pre-Leased',
    'Unit 3: 1,500 sq.ft built-up | Asking Price: ₹3 Cr',
    'Broker: Rajesh Sharma Realty +91 98220 44112',
  ].join('\n');

  const parsed = deterministicParsePropertyUpload({ text: flyerText });
  assert.equal(parsed.kind, 'supply');
  assert.equal(parsed.project.micro_market, 'Kharadi');
  assert.equal(parsed.project.maharera, 'P52100028491');
  assert.ok(parsed.units.length >= 3, `Expected >= 3 units, got ${parsed.units.length}`);

  const u4 = parsed.units.find((u) => u.unit_number === '4');
  assert.ok(u4);
  assert.equal(u4.carpet_sqft, 1200);
  assert.equal(u4.area_basis, 'carpet');
  assert.equal(u4.rent_monthly, 120_000);
  assert.equal(u4.asking_price, 24_000_000);
  assert.equal(u4.gross_yield_pct, 6);

  const u2 = parsed.units.find((u) => u.unit_number === '2');
  assert.ok(u2);
  assert.equal(u2.rent_monthly, 95_000);
  assert.equal(u2.asking_price, null);
  assert.equal(u2.gross_yield_pct, null);

  assert.equal(parsed.contacts_vault.length, 1);
  assert.equal(parsed.contacts_vault[0].phone, '9822044112');
});

test('transposed cost sheet parses columns as units, embedded parking note, and separates 12% commercial vs 5% residential GST cues', () => {
  const commercialSheet = [
    'Particulars | Unit 601 | Unit 602',
    'Carpet Area | 1,000 | 1,250',
    'Saleable Area | 1,400 | 1,750',
    'PSF Rate | 12,000 | 12,500',
    'Agreement Value | ₹1,68,00,000 (incl. 1 covered parking) | ₹2,18,75,000 (incl. 2 covered parking)',
    'Stamp Duty | ₹11,76,000 | ₹15,31,250',
    'GST (12%) | ₹20,16,000 | ₹26,25,000',
    'Registration | ₹30,000 | ₹30,000',
  ].join('\n');

  const units = parseTransposedCostSheetText(commercialSheet);
  assert.equal(units.length, 2);
  assert.equal(units[0].unit_number, '601');
  assert.equal(units[0].carpet_sqft, 1000);
  assert.equal(units[0].saleable_sqft, 1400);
  assert.equal(units[0].cost_breakdown?.psf, 12000);
  assert.equal(units[0].cost_breakdown?.agreement_value, 16_800_000);
  assert.equal(units[0].cost_breakdown?.stamp_duty, 1_176_000);
  assert.equal(units[0].cost_breakdown?.gst, 2_016_000);
  assert.equal(units[0].cost_breakdown?.gst_rate_pct, 12);
  assert.equal(units[0].cost_breakdown?.gst_segment_cue, 'commercial');
  assert.equal(units[0].cost_breakdown?.registration, 30_000);
  assert.match(units[0].parking_note || '', /1 covered parking/i);

  const residentialSheet = [
    'Particulars | Flat 301 | Flat 302',
    'Carpet | 850 | 950',
    'GST (5%) | ₹4,50,000 | ₹5,00,000',
  ].join('\n');
  const resUnits = parseTransposedCostSheetText(residentialSheet);
  assert.equal(resUnits[0].cost_breakdown?.gst_rate_pct, 5);
  assert.equal(resUnits[0].cost_breakdown?.gst_segment_cue, 'residential');
});

test('range & mandate posters are marked kind: "demand" without forcing a single supply unit', () => {
  const demandText = 'URGENT REQUIREMENT\nOffice space wanted in Baner\n600 - 5,000 sq.ft.\nBrand: Ascend';
  const parsed = deterministicParsePropertyUpload({ text: demandText });
  assert.equal(parsed.kind, 'demand');
  assert.equal(parsed.brand, 'TLC');
  assert.equal(parsed.project.micro_market, 'Baner');
  assert.equal(parsed.units[0]?.area_range_sqft, '600 - 5,000 sq.ft.');
  assert.equal(parsed.units[0]?.transaction_type, 'demand');
  assert.ok(!parsed.missing_fields.includes('unit.unit_number'));
  assert.ok(!parsed.missing_fields.includes('project.maharera'));
});

test('F&B, retail, and whole-building flyers preserve features and asset types', () => {
  const fnbText =
    'Aurea High Street\nKoregaon Park\n5-floor building lease with Loft, Mezzanine, Liquor Licence and 45 Workstations';
  const parsed = deterministicParsePropertyUpload({ text: fnbText });
  assert.equal(parsed.brand, 'TLC');
  const feats = parsed.units[0]?.features || [];
  assert.ok(feats.includes('Loft'));
  assert.ok(feats.includes('Mezzanine'));
  assert.ok(feats.includes('Liquor Licence'));
  assert.ok(feats.includes('45 Workstations'));
  assert.ok(feats.includes('Whole Building'));
  assert.equal(parsed.units[0]?.asset_type, 'Whole Building');
});

test('CAD plan math uses exact 1 sq.m. = 10.7639 sq.ft. conversion and preserves Existing vs Proposed labels', () => {
  assert.equal(SQM_TO_SQFT, 10.7639);
  const cad = calculateCadAreaFromDimensions(10, 12, 'm', 35);
  assert.equal(cad.areaSqm, 120);
  assert.equal(cad.areaSqft, Math.round(120 * 10.7639 * 100) / 100);
  assert.equal(cad.estimatedBuiltUpSqft, Math.round(cad.areaSqft * 1.35 * 100) / 100);

  const planText = 'Omicron Commerz\nUnit 601 Proposed Floor Plan\n10m x 12m\nBaner';
  const parsed = deterministicParsePropertyUpload({ text: planText });
  assert.equal(parsed.kind, 'floor_plan');
  assert.equal(parsed.units[0]?.plan_status, 'Proposed');
  assert.equal(parsed.units[0]?.carpet_sqft, cad.areaSqft);
  assert.match(parsed.units[0]?.dimensions_label || '', /120 sq\.m\./);

  const existingPlan = deterministicParsePropertyUpload({ text: 'Unit 602 Existing layout 8m × 10m' });
  assert.equal(existingPlan.units[0]?.plan_status, 'Existing');
});

test('gross_yield_pct only calculates when both monthly rent and asking price exist', () => {
  assert.equal(calculateGrossYieldPct(100_000, 15_000_000), 8);
  assert.equal(calculateGrossYieldPct(100_000, null), null);
  assert.equal(calculateGrossYieldPct(null, 15_000_000), null);
  assert.equal(calculateGrossYieldPct(0, 15_000_000), null);
});

test('stripBase64FromResponse removes base64 payloads and data URLs recursively', () => {
  const dirty = {
    ok: true,
    base64Data: 'AAAA',
    pdfDataUrl: 'data:application/pdf;base64,JVBERi0x',
    nested: {
      preview: 'data:image/webp;base64,UklGR',
      safe: 'Platinum Capital',
    },
  };
  const clean = stripBase64FromResponse(dirty) as Record<string, unknown>;
  assert.equal('base64Data' in clean, false);
  assert.equal('pdfDataUrl' in clean, false);
  assert.equal((clean.nested as Record<string, unknown>).preview, '[STRIPPED_BASE64]');
  assert.equal((clean.nested as Record<string, unknown>).safe, 'Platinum Capital');
});

test('extractShareIntakePackage keeps raw phones out of Gemini prompt while populating contacts_vault[] and parsed.units[]', async () => {
  let capturedPromptText = '';
  const mockClient: GeminiInteractionsClient = {
    interactions: {
      create: async (req) => {
        const parts = Array.isArray(req.input) ? req.input : [];
        capturedPromptText = parts
          .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
          .map((p) => p.text)
          .join('\n');
        return {
          output_text: JSON.stringify({
            kind: 'supply',
            brand: 'tlc',
            phaseOrTower: 'Phase 2',
            projectName: 'Omicron Commerz',
            developerName: 'Omicron Group',
            mahareraNumber: 'P52100099999',
            microMarket: 'Baner',
            address: null,
            totalTowers: null,
            totalFloors: null,
            totalUnits: null,
            possessionStatus: 'Ready to Move',
            possessionDate: null,
            unitSizes: null,
            typicalFloorPlate: null,
            carpetAreaSqft: 1100,
            loadingPercent: null,
            parkingRatio: null,
            powerBackup: null,
            floorHeight: null,
            askingPsf: 110,
            askingRent: null,
            amenities: [],
            highlights: [],
            description: 'Corner offices on Baner main road.',
            units: [
              {
                unit_number: '601',
                floor: '6th Floor',
                label: 'Unit 601',
                asset_type: 'Office',
                transaction_type: 'pre_leased',
                area_sqft: 1100,
                area_basis: 'carpet',
                carpet_sqft: 1100,
                usable_sqft: null,
                built_up_sqft: null,
                saleable_sqft: null,
                area_range_sqft: null,
                dimensions_label: null,
                plan_status: 'Existing',
                rent_monthly: 100_000,
                deposit: 600_000,
                maintenance: null,
                cam: null,
                escalation: '5% p.a.',
                lock_in_years: 3,
                lease_years: 5,
                asking_price: 15_000_000,
                parking_note: '1 covered parking',
                features: ['Pre-Leased'],
                tenant_name: null,
                cost_breakdown: null,
              },
              {
                unit_number: '602',
                floor: '6th Floor',
                label: 'Unit 602',
                asset_type: 'Office',
                transaction_type: 'sale',
                area_sqft: 1200,
                area_basis: 'carpet',
                carpet_sqft: 1200,
                usable_sqft: null,
                built_up_sqft: null,
                saleable_sqft: null,
                area_range_sqft: null,
                dimensions_label: null,
                plan_status: 'Proposed',
                rent_monthly: null,
                deposit: null,
                maintenance: null,
                cam: null,
                escalation: null,
                lock_in_years: null,
                lease_years: null,
                asking_price: 0,
                parking_note: null,
                features: [],
                tenant_name: null,
                cost_breakdown: null,
              },
            ],
          }),
        };
      },
    },
  };

  const result = await extractShareIntakePackage({
    text: 'Omicron Commerz Phase 2 Baner\nCall Broker Amit 9822011223',
    clientOverride: mockClient,
  });

  // Raw phone must NEVER appear in Gemini prompt
  assert.equal(capturedPromptText.includes('9822011223'), false);
  // Vault must still capture the phone strictly separated
  assert.equal(result.parsed.contacts_vault.length, 1);
  assert.equal(result.parsed.contacts_vault[0].phone, '9822011223');
  assert.equal(result.parsed.units.length, 2);
  assert.equal(result.parsed.units[0].gross_yield_pct, 8);
  // Zero must never be persisted for unknown asking_price
  assert.equal(result.parsed.units[1].asking_price, null);
  assert.equal(result.parsed.units[1].gross_yield_pct, null);
  assert.equal(result.parsed.project.phase_or_tower, 'Phase 2');
  assert.equal(result.extracted.projectName, 'Omicron Commerz');
});

test('POST /api/ai/assistant/extract-share-intake sets Cache-Control: private, no-store', async () => {
  const app = express();
  app.use(
    '/api/ai/assistant',
    createAiRouter({
      clientOverride: {
        interactions: {
          create: async () => ({
            output_text: JSON.stringify({
              projectName: 'PKC Shops',
              developerName: null,
              mahareraNumber: null,
              microMarket: 'Viman Nagar',
              address: null,
              totalTowers: null,
              totalFloors: null,
              totalUnits: null,
              possessionStatus: null,
              possessionDate: null,
              unitSizes: null,
              typicalFloorPlate: null,
              carpetAreaSqft: null,
              loadingPercent: null,
              parkingRatio: null,
              powerBackup: null,
              floorHeight: null,
              askingPsf: null,
              askingRent: null,
              amenities: [],
              highlights: [],
              description: null,
            }),
          }),
        },
      },
    })
  );

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const resp = await fetch(`http://127.0.0.1:${port}/api/ai/assistant/extract-share-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'PKC Shops Viman Nagar' }),
    });
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get('cache-control'), 'private, no-store');
    const json = (await resp.json()) as {
      ok: boolean;
      result: { parsed?: { missing_fields: string[] } };
    };
    assert.equal(json.ok, true);
    assert.ok(Array.isArray(json.result.parsed?.missing_fields));
  } finally {
    server.close();
  }
});

test('ShareIntakeScreen wires dynamic missing-field rendering, multi-unit checklist, vault, and duplicate guard', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(src, /data-missing-fields-card="true"/);
  assert.match(src, /data-missing-input=/);
  assert.match(src, /data-parsed-units-list="true"/);
  assert.match(src, /data-contacts-vault="true"/);
  assert.match(src, /Found \$\{parsed\.units\.length\} units/);
  assert.match(src, /findLikelyDuplicateProjects/);
  assert.match(src, /computeParserMissingFields/);
  assert.match(src, /\.slice\(0, 8\)/);

  const missing = computeParserMissingFields({
    kind: 'supply',
    project: { name: null, developer: null, micro_market: null, maharera: null, phase_or_tower: null },
    units: [],
    contacts_vault: [],
  });
  assert.deepEqual(missing, [
    'project.name',
    'project.micro_market',
    'unit.unit_number',
    'unit.area_sqft',
    'unit.area_basis',
    'contacts_vault',
  ]);
});

test('Single TLC brand, 6 modes + Demand/Mandate, combined stock warning, vault-stripped share copy, and Review Queue wiring', () => {
  assert.equal(INTAKE_MODE_OPTIONS.length, 7);
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_project'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_project_units'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_individual_property'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_multiple_properties'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_photo_project'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'add_photo_property'));
  assert.ok(INTAKE_MODE_OPTIONS.some((m) => m.id === 'demand_mandate'));

  assert.equal(
    suggestIntakeMode({ kind: 'demand', units: [] }),
    'demand_mandate'
  );
  assert.equal(
    suggestIntakeMode({ kind: 'supply', units: [] }, { hasOnlyImages: true }),
    'add_photo_project'
  );
  assert.equal(
    suggestIntakeMode(
      { kind: 'supply', units: [emptyUnit(), emptyUnit()] },
      { instruction: 'photo only to existing unit' }
    ),
    'add_photo_property'
  );
  assert.equal(
    suggestIntakeMode({ kind: 'project_proposal', units: [emptyUnit(), emptyUnit()] }),
    'add_project_units'
  );

  const u1 = emptyUnit();
  u1.unit_number = '601';
  u1.area_sqft = 1000;
  u1.area_basis = 'carpet';
  u1.rent_monthly = 100_000;
  const uCombined = emptyUnit();
  uCombined.unit_number = '601+602';
  uCombined.label = 'Combined 601 & 602';
  assert.match(detectCombinedStockWarning([u1, uCombined]) || '', /double-counting/i);
  assert.equal(detectCombinedStockWarning([u1]), null);

  const shareText = buildVaultStrippedShareText({
    projectName: 'Omicron Commerz',
    microMarket: 'Baner',
    unit: u1,
  });
  assert.match(shareText, /The Leasing Company \(TLC\)/);
  assert.match(shareText, /Omicron Commerz/);
  assert.doesNotMatch(shareText, /98220/);

  const screenSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(screenSrc, /data-intake-mode-selector="true"/);
  assert.match(screenSrc, /data-instruction-box="true"/);
  assert.match(screenSrc, /data-batch-overrides="true"/);
  assert.match(screenSrc, /data-review-queue="true"/);
  assert.match(screenSrc, /data-copy-share-preview="true"/);
  assert.match(screenSrc, /data-combined-stock-warning="true"/);
  assert.doesNotMatch(screenSrc, /ascend|aurea/i);
});

test('UX & data-quality helpers preserve unit number format, include floor options, detect GST/package discrepancies, dedupe files, and compute publish-gate checklist', () => {
  assert.equal(normalizeUnitNumberPreservingFormat(' 01 '), '01');
  assert.equal(normalizeUnitNumberPreservingFormat('702-A'), '702-A');
  assert.ok(FLOOR_OPTIONS.includes('LG'));
  assert.ok(FLOOR_OPTIONS.includes('UG'));
  assert.ok(FLOOR_OPTIONS.includes('GF'));
  assert.ok(FLOOR_OPTIONS.includes('35'));
  assert.ok(FLOOR_OPTIONS.includes('Whole Building'));

  const unit = emptyUnit();
  unit.area_sqft = 1000;
  unit.area_basis = 'carpet';
  unit.rent_monthly = 100_000;
  unit.asking_price = 15_000_000;
  unit.parking_note = 'Inclusive of GST and 1 covered parking';
  unit.cost_breakdown = {
    psf: 12_000,
    agreement_value: 12_000_000,
    stamp_duty: 840_000,
    gst: 1_440_000,
    gst_rate_pct: 12,
    gst_segment_cue: 'commercial',
    registration: 30_000,
    parking_cost: null,
    parking_note: null,
    other_charges: null,
    total_all_inclusive: 15_000_000,
  };
  const metrics = computeUnitLiveMetrics(unit);
  assert.equal(metrics.effectiveAreaSqft, 1000);
  assert.equal(metrics.equivalentPsf, 15_000);
  assert.equal(metrics.grossYieldPct, 8);
  assert.ok(metrics.areaSqmSubtle && metrics.areaSqmSubtle > 90 && metrics.areaSqmSubtle < 95);
  assert.ok(metrics.discrepancyWarnings.some((w) => /GST cue mismatch/i.test(w)));
  assert.ok(metrics.discrepancyWarnings.some((w) => /differs from itemized total/i.test(w)));

  const k1 = computeFileDedupeKey({ name: 'Shot_1.PNG', size: 1024, type: 'image/png' });
  const k2 = computeFileDedupeKey({ name: 'shot_1.png', size: 1024, type: 'image/png' });
  assert.equal(k1, k2);

  const gate = computePublishGateChecklist({
    draftMode: 'unit',
    projectName: 'Omicron Commerz',
    microMarket: 'Baner',
    constructionStatus: 'Ready to Move',
    areaSqft: 1000,
    areaBasis: 'unknown',
    priceOrRent: 100_000,
    hasSource: true,
  });
  const basisItem = gate.find((g) => g.key === 'area_basis');
  assert.equal(basisItem?.ok, false);

  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(src, /data-preleased-grid="true"/);
  assert.match(src, /data-unit-inline-editor="true"/);
  assert.match(src, /data-publish-gate-checklist="true"/);
  assert.match(src, /data-demand-mandate-card="true"/);
  assert.match(src, /Save to Enquiries \/ Mandates/);
  assert.match(src, /inputMode="decimal"/);
  assert.match(src, /type="tel"/);
  assert.match(src, /data-file-dedupe-notice="true"/);
});

test('extractShareIntakePackage handles markdown-fenced JSON with stray prose and sends max_output_tokens=8192 + response_format.mime_type=application/json without invalid generation_config.response_mime_type', async () => {
  let capturedMaxTokens: number | undefined;
  let capturedMime: string | undefined;
  let hasInvalidGenConfigMime = false;
  const fencedClient: GeminiInteractionsClient = {
    interactions: {
      create: async (req) => {
        capturedMaxTokens = req.generation_config?.max_output_tokens;
        capturedMime = req.response_format?.mime_type;
        hasInvalidGenConfigMime = Boolean(
          req.generation_config && 'response_mime_type' in req.generation_config
        );
        return {
          output_text:
            'Here is the extracted listing:\n```json\n{"kind":"floor_plan","brand":"tlc","projectName":"PKC Shops","developerName":"PKC Group","mahareraNumber":null,"microMarket":"Viman Nagar","address":null,"totalTowers":1,"totalFloors":3,"totalUnits":35,"possessionStatus":null,"possessionDate":null,"unitSizes":"300 - 1,200 sq.ft.","typicalFloorPlate":null,"carpetAreaSqft":null,"loadingPercent":null,"parkingRatio":null,"powerBackup":null,"floorHeight":null,"askingPsf":null,"askingRent":null,"amenities":[],"highlights":[],"description":"35 shops listed on ground floor plan.","units":[]}\n```\nHope this helps!',
        };
      },
    },
  };

  const result = await extractShareIntakePackage({
    text: 'PKC SHOPS FLOOR PLAN Viman Nagar',
    clientOverride: fencedClient,
  });

  assert.equal(capturedMaxTokens, 8192);
  assert.equal(capturedMime, 'application/json');
  assert.equal(hasInvalidGenConfigMime, false);
  assert.equal(result.usedAi, true);
  assert.equal(result.extracted.projectName, 'PKC Shops');
  assert.equal(result.extracted.totalUnits, 35);
  assert.equal(result.parsed.kind, 'floor_plan');
});

test('extractShareIntakePackage salvages complete project metadata and units when Gemini hits MAX_TOKENS mid-array', async () => {
  const truncatedUnits = Array.from({ length: 4 }, (_, i) => ({
    unit_number: `S-${i + 1}`,
    floor: 'Ground Floor',
    label: `Shop ${i + 1}`,
    asset_type: 'Retail / Shop',
    transaction_type: 'sale',
    area_sqft: 450 + i * 25,
    area_basis: 'carpet',
    carpet_sqft: 450 + i * 25,
  }))
    .map((u) => JSON.stringify(u))
    .join(',');

  // Simulate MAX_TOKENS cutting off mid-way through Shop 5 of 35
  const truncatedJson = `{"kind":"floor_plan","brand":"tlc","projectName":"PKC SHOPS FLOOR PLAN","microMarket":"Viman Nagar","totalUnits":35,"units":[${truncatedUnits},{"unit_number":"S-5","floor":"Gro`;

  const truncatedClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => ({
        finish_reason: 'MAX_TOKENS',
        output_text: truncatedJson,
      }),
    },
  };

  const result = await extractShareIntakePackage({
    text: 'PKC SHOPS FLOOR PLAN Viman Nagar',
    clientOverride: truncatedClient,
  });

  assert.equal(result.usedAi, true);
  assert.equal(result.extracted.projectName, 'PKC SHOPS FLOOR PLAN');
  assert.equal(result.extracted.microMarket, 'Viman Nagar');
  assert.equal(result.extracted.totalUnits, 35);
  assert.equal(result.parsed.units.length, 4);
  assert.equal(result.parsed.units[0].unit_number, 'S-1');
  assert.ok(
    result.warnings.some((w) => /partial\/summary extraction shown/i.test(w)),
    'Expected partial/summary extraction warning'
  );
});

test('extractShareIntakePackage retries once in summary mode and falls back cleanly without throwing on unparseable output', async () => {
  let calls = 0;
  const retrySuccessClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => {
        calls += 1;
        if (calls === 1) {
          return { output_text: 'NOT JSON AT ALL — SORRY!' };
        }
        return {
          output_text: JSON.stringify({
            kind: 'floor_plan',
            brand: 'tlc',
            projectName: 'PKC Plaza',
            microMarket: 'Viman Nagar',
            totalUnits: 35,
            unitSizes: '350 - 900 sq.ft.',
            description: '35 shops across ground and first floor.',
          }),
        };
      },
    },
  };

  const retried = await extractShareIntakePackage({
    text: 'PKC Plaza Viman Nagar',
    clientOverride: retrySuccessClient,
  });
  assert.equal(calls, 2);
  assert.equal(retried.usedAi, true);
  assert.equal(retried.extracted.projectName, 'PKC Plaza');
  assert.equal(retried.extracted.totalUnits, 35);
  assert.ok(retried.warnings.some((w) => /partial\/summary extraction shown/i.test(w)));

  // Even when both calls return garbage, never throw "Model output was not valid JSON."
  const alwaysBrokenClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => ({ output_text: '<<<invalid>>>' }),
    },
  };
  const fallback = await extractShareIntakePackage({
    text: 'PKC Shops\nViman Nagar\n35 shops',
    clientOverride: alwaysBrokenClient,
  });
  assert.equal(fallback.usedAi, false);
  assert.equal(fallback.extracted.microMarket, 'Viman Nagar');
  assert.ok(fallback.warnings.some((w) => /partial\/summary extraction shown/i.test(w)));
});

test('KEY: Value fast-track parses multi-block batches without LLM, normalizes numbers/phones, protects pre-leased brands, computes math, grounds projects, and builds Quick Ask-Back', async () => {
  const {
    isStructuredKeyValueIntake,
    parseStructuredKeyValueBlocks,
    normalizeIndianPhone10,
    computeDeterministicUnitFinancials,
    groundParsedProjectAgainstDirectory,
    buildQuickAskBackWhatsAppText,
    buildVaultStrippedShareText,
    findIntakeDuplicateUnitMatches,
  } = await import('../src/utils/aiPropertyParser.js');

  const multiPaste = `RECORD_TYPE: PROPERTY_UNIT
PROJECT: Gera Imperium Alpha
LOCALITY: Kharadi
TX: pre_leased
TYPE: Office
UNIT: 412
CARPET: 1000
RENT: 55k
PRICE: 1.51 Cr
DEPOSIT_MONTHS: 6
PRELEASED_BRAND: HDFC Bank
PHONE: +91 98220 01122
HIGHLIGHTS: Corner unit, 2 car parks
---
RECORD_TYPE: COWORKING_MANAGED
PROJECT: Awfis Space
LOCALITY: Viman Nagar
TX: lease
AREA: 2000
PSF: 90
DEPOSIT_MONTHS: 3
SEATS: 40
PHONE: 09811122233`;

  assert.equal(isStructuredKeyValueIntake(multiPaste), true);
  const parsed = parseStructuredKeyValueBlocks(multiPaste);
  assert.equal(parsed.units.length, 2);

  // Block 1 assertions
  const u1 = parsed.units[0];
  assert.equal(u1.record_type, 'PROPERTY_UNIT');
  assert.equal(u1.rent_monthly, 55000);
  assert.equal(u1.asking_price, 15100000);
  assert.equal(u1.deposit, 330000); // 6 * 55000
  assert.equal(u1.gross_yield_pct, 4.37); // (55000 * 12 / 15100000) * 100
  assert.equal(u1.area_basis, 'carpet');
  assert.equal(u1.tenant_name, null);
  assert.equal(u1.preleasedTenantCategory, 'Banking & Financial Services');
  assert.match(u1.privateNotes || '', /HDFC Bank/);

  // Block 2 assertions (PSF * Area -> Monthly Rent, unknown area basis flagged!)
  const u2 = parsed.units[1];
  assert.equal(u2.record_type, 'COWORKING_MANAGED');
  assert.equal(u2.asset_type, 'Coworking / Flex');
  assert.equal(u2.area_basis, 'unknown');
  assert.equal(u2.rent_monthly, 180000); // 2000 * 90
  assert.equal(u2.deposit, 540000); // 3 * 180000
  assert.ok(parsed.warnings.some((w) => /missing explicit basis/i.test(w)));

  // Contacts normalized to 10 digits
  assert.equal(normalizeIndianPhone10('+91 98220 01122'), '9822001122');
  assert.equal(normalizeIndianPhone10('09811122233'), '9811122233');
  assert.equal(normalizeIndianPhone10('12345'), null);
  assert.deepEqual(
    parsed.contacts_vault.map((c) => c.phone),
    ['9822001122', '9811122233']
  );

  // Sanitized WhatsApp pitch must strip private unit number & brand name
  const pitch = buildVaultStrippedShareText({
    projectName: 'Gera Imperium Alpha',
    microMarket: 'Kharadi',
    unit: u1,
    highlights: u1.features,
  });
  assert.doesNotMatch(pitch, /412/);
  assert.doesNotMatch(pitch, /HDFC/i);
  assert.doesNotMatch(pitch, /9822001122/);
  assert.match(pitch, /theleasingcompany\.in/);

  // Pure math helper check
  const saleFin = computeDeterministicUnitFinancials({
    transactionType: 'sale',
    areaSqft: 1000,
    psf: 12000,
  });
  assert.equal(saleFin.askingPrice, 12000000);

  // Server extractor must skip LLM when pure KEY: Value text is passed
  let llmCalls = 0;
  const spyClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => {
        llmCalls++;
        return { output_text: '{}' };
      },
    },
  };
  const extracted = await extractShareIntakePackage({
    text: multiPaste,
    clientOverride: spyClient,
  });
  assert.equal(llmCalls, 0);
  assert.equal(extracted.usedAi, false);

  // Alias grounding against tlc_projects
  const directory = [
    { id: 'CP-0101', officialName: 'Gera Imperium Alpha', alternateName: 'GIA Kharadi', locality: 'Kharadi', reraNumber: 'P52100000101' },
  ];
  const matched = groundParsedProjectAgainstDirectory({ projectName: 'GIA Kharadi' }, directory);
  assert.equal(matched.projectId, 'CP-0101');
  assert.equal(matched.locality, 'Kharadi');
  assert.equal(matched.mahareraNo, 'P52100000101');
  assert.equal(matched.unmatchedForReview, false);

  const unmatched = groundParsedProjectAgainstDirectory({ projectName: 'Mystery Tower X' }, directory);
  assert.equal(unmatched.projectId, null);
  assert.equal(unmatched.unmatchedForReview, true);

  // Quick Ask-Back lists only missing items
  const askBack = buildQuickAskBackWhatsAppText({
    projectName: 'Gera Imperium Alpha',
    missingFields: ['Area Basis', 'Price / Rent'],
  });
  assert.match(askBack, /Carpet or Built-up area\?/);
  assert.match(askBack, /Exact Price \/ Monthly Rent\?/);
  assert.doesNotMatch(askBack, /Contact Phone/i);

  // Duplicate unit matcher (±5% area + phone OR identical unit number)
  const existing = [
    { id: 'e1', propertyCode: 'CP-1', projectId: 'CP-0101', projectName: 'Gera Imperium Alpha', unitNumber: '412', ownerPhone: '9822001122', carpetAreaSqFt: 1000, portfolio: 'Commercial' as const, archiveStatus: 'Active' as const },
  ];
  const dupByUnit = findIntakeDuplicateUnitMatches({ projectId: 'CP-0101', unitNumber: '412' }, existing);
  assert.equal(dupByUnit.length, 1);
  assert.ok(dupByUnit[0].reasons.includes('Same Project & Unit Number'));

  const dupByPhoneArea = findIntakeDuplicateUnitMatches({ projectId: 'CP-0101', ownerPhone: '+91 98220 01122', carpetAreaSqFt: 1040 }, existing);
  assert.equal(dupByPhoneArea.length, 1);
  assert.ok(dupByPhoneArea[0].reasons.includes('Same Project, Contact & Area (±5%)'));

  const notDupArea = findIntakeDuplicateUnitMatches({ projectId: 'CP-0101', ownerPhone: '9822001122', carpetAreaSqFt: 1200 }, existing);
  assert.equal(notDupArea.length, 0);
});

