import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COWORKING_DEFAULT_INCLUSIONS,
  applyTenantBrandPrivacySplit,
  buildStandardCommercialDefaults,
  classifyIntakeFile,
  computeBuiltUpFromCarpet,
  computeLoadingFromAreas,
  computePreLeasedMetrics,
  createEmptyStudioUnit,
  filterPublicGalleryFiles,
  formatReadableInrHint,
  validateStudioUnitDraft,
} from '../src/utils/inventoryStudio.js';

test('classifyIntakeFile auto-tags mixed files and filterPublicGalleryFiles excludes costing_doc and brochure_pdf', () => {
  assert.equal(classifyIntakeFile('Unit-412-costing-sheet.pdf', 'application/pdf'), 'costing_doc');
  assert.equal(classifyIntakeFile('rate_card.png', 'image/png'), 'costing_doc');
  assert.equal(classifyIntakeFile('Gera-Imperium-Brochure.pdf', 'application/pdf'), 'brochure_pdf');
  assert.equal(classifyIntakeFile('floor-plan-layout.webp', 'image/webp'), 'floor_plan');
  assert.equal(classifyIntakeFile('tower-facade-exterior.jpg', 'image/jpeg'), 'project_exterior');
  assert.equal(classifyIntakeFile('conference-room.jpg', 'image/jpeg'), 'unit_interior');

  const mixed = [
    { name: 'a.jpg', category: classifyIntakeFile('conference-room.jpg', 'image/jpeg') },
    { name: 'b.jpg', category: classifyIntakeFile('building-exterior.jpg', 'image/jpeg') },
    { name: 'c.png', category: classifyIntakeFile('floor-plan.png', 'image/png') },
    { name: 'd.pdf', category: classifyIntakeFile('cost-quote.pdf', 'application/pdf') },
    { name: 'e.pdf', category: classifyIntakeFile('brochure.pdf', 'application/pdf') },
  ];
  const publicOnly = filterPublicGalleryFiles(mixed);
  assert.equal(publicOnly.length, 3);
  assert.ok(publicOnly.every((f) => f.category !== 'costing_doc' && f.category !== 'brochure_pdf'));
});

test('buildStandardCommercialDefaults provides Pune commercial standards for Office, Retail, Pre-Leased, and Coworking', () => {
  const office = buildStandardCommercialDefaults('lease', 'Office', 1000, null, 'Ready to Move');
  assert.equal(office.loadingPct, 45);
  assert.equal(office.builtUpAreaSqFt, 1450);
  assert.equal(office.depositMonths, 6);
  assert.equal(office.leaseTenureMonths, 60);
  assert.equal(office.lockInMonths, 36);
  assert.equal(office.escalation, '5% Yearly');
  assert.equal(office.camMode, 'Extra at Actuals');
  assert.equal(office.possession, 'Immediate');

  const retail = buildStandardCommercialDefaults('lease', 'Showroom', 1000, null, null);
  assert.equal(retail.loadingPct, 50);
  assert.equal(retail.builtUpAreaSqFt, 1500);

  const preLeased = buildStandardCommercialDefaults('pre_leased', 'Office', 1000, 40, null);
  assert.equal(preLeased.loadingPct, 40);
  assert.equal(preLeased.builtUpAreaSqFt, 1400);
  assert.equal(preLeased.escalation, '15% / 3 Yrs');

  const cowork = buildStandardCommercialDefaults('coworking', 'Office', null, null, null);
  assert.equal(cowork.depositMonths, 2);
  assert.equal(cowork.lockInMonths, 12);
  assert.deepEqual(cowork.coworkingInclusions, [...COWORKING_DEFAULT_INCLUSIONS]);

  assert.equal(computeBuiltUpFromCarpet(1000, 45), 1450);
  assert.equal(computeLoadingFromAreas(1000, 1450), 45);
  assert.equal(formatReadableInrHint(177000), '₹1.77 Lac');
  assert.equal(formatReadableInrHint(24500000), '₹2.45 Cr');
});

test('Pre-Leased ROI metrics, tenant brand privacy split, and specific missing Asking Sale Price error', () => {
  const metrics = computePreLeasedMetrics(15100000, 55000);
  assert.equal(metrics.grossRoiPct, 4.37);
  assert.equal(metrics.paybackYears, 22.9);

  const base = createEmptyStudioUnit('pre_leased', 'Office', 1);
  const split = applyTenantBrandPrivacySplit(base, 'JESUS CALLS');
  assert.equal(split.tenantBrandPrivate, 'JESUS CALLS');
  assert.equal(split.approveExactTenantBrandPublic, false);
  assert.ok(split.tenantCategory.length > 0);

  const errors = validateStudioUnitDraft(
    'pre_leased',
    {
      ...split,
      areaBasis: 'carpet',
      carpetAreaSqFt: 1000,
      monthlyRent: 55000,
      askingSalePrice: null,
    },
    { projectName: 'Gera Imperium Alpha', locality: 'Kharadi', contactPhone: '9822001122' }
  );
  const saleErr = errors.find((e) => e.field === 'askingSalePrice');
  assert.ok(saleErr);
  assert.match(
    saleErr.message,
    /Asking Sale Price is required for Pre-Leased Sale — enter Sale Price or switch tab to Lease/
  );
});

test('ShareIntakeScreen replaces global tag pills with per-file selector and mounts InventoryStudioPanel', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.doesNotMatch(src, /aria-label="Default media category"/);
  assert.match(src, /data-file-category=/);
  assert.match(src, /<InventoryStudioPanel/);
  assert.match(src, /filterPublicGalleryFiles/);
});
