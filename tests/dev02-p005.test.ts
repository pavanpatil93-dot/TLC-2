import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPlanOrDocumentCategory } from '../src/components/PropertyMediaCard.tsx';

test('isPlanOrDocumentCategory uses contain mode for floor plans and documents, cover mode for photos', () => {
  assert.equal(isPlanOrDocumentCategory('Floor Plan'), true);
  assert.equal(isPlanOrDocumentCategory('Layout Plan'), true);
  assert.equal(isPlanOrDocumentCategory('Brochure / Document'), true);
  assert.equal(isPlanOrDocumentCategory('Interior / Workstations'), false);
  assert.equal(isPlanOrDocumentCategory('Building Elevation'), false);
});

test('PropertyMediaCard exposes all 7 required footer controls and contain/cover styling', () => {
  const src = readFileSync(new URL('../src/components/PropertyMediaCard.tsx', import.meta.url), 'utf8');
  assert.match(src, /Photo Type/);
  assert.match(src, /Scope/);
  assert.match(src, /Set Cover/);
  assert.match(src, /Verified/);
  assert.match(src, /Replace/);
  assert.match(src, /Remove photo/);
  assert.match(src, /Optional caption/);
  assert.match(src, /object-contain/);
  assert.match(src, /object-cover/);
});

test('PropertyUploadScreen supports 3 posting methods, sticky actions, and PropertyMediaCard', () => {
  const src = readFileSync(new URL('../src/screens/PropertyUploadScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /Quick Post/);
  assert.match(src, /AI Smart Post/);
  assert.match(src, /Detailed Post/);
  assert.match(src, /aria-label="Sticky listing actions"/);
  assert.match(src, /<PropertyMediaCard/);
});

test('ExploreScreen exposes separate Min/Max numeric inputs with units beside inputs', () => {
  const src = readFileSync(new URL('../src/screens/ExploreScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /aria-label="Minimum budget in INR"/);
  assert.match(src, /aria-label="Maximum budget in INR"/);
  assert.match(src, /aria-label="Minimum built-up area in sq\.ft\."/);
  assert.match(src, /aria-label="Maximum built-up area in sq\.ft\."/);
  assert.match(src, /inputMode="numeric"/);
});

test('Hybrid 4-Tab Property Form supports Built-up OR Carpet area, 10-digit mobile normalization, and 1-tap photo upload', async () => {
  const { minimumRequiredMissingFields, computeDetailedCompleteness } = await import('../src/utils/calculations.ts');
  const { normalizeTenDigitMobile } = await import('../src/utils/propertyIntake.ts');
  const { AvailabilityStatus, InventoryTab } = await import('../src/types/tlc.ts');

  assert.equal(normalizeTenDigitMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeTenDigitMobile('098765 43210'), '9876543210');
  assert.equal(normalizeTenDigitMobile('91 91234 56789'), '9123456789');

  const baseFixture = {
    tab: InventoryTab.RENTAL_OFFICE,
    portfolio: 'Commercial',
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    propertyType: 'Office',
    transactionType: 'Lease',
    unitNumber: '402',
    floor: '4',
    rent: 145000,
    priceOrRent: 145000,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    possession: 'Immediately',
    ownerName: 'Rohan Patil',
    ownerPhone: '9876543210',
    source: 'Direct Owner',
  };

  const builtUpOnlyMissing = minimumRequiredMissingFields({
    ...baseFixture,
    carpetAreaSqFt: 0,
    builtUpAreaSqFt: 1500,
  } as any);
  assert.deepEqual(builtUpOnlyMissing, []);

  const carpetOnlyCompleteness = computeDetailedCompleteness({
    ...baseFixture,
    carpetAreaSqFt: 1125,
    builtUpAreaSqFt: 0,
  } as any);
  assert.ok(!carpetOnlyCompleteness.missingFields.includes('Carpet Area'));

  const builtUpOnlyCompleteness = computeDetailedCompleteness({
    ...baseFixture,
    carpetAreaSqFt: 0,
    builtUpAreaSqFt: 1500,
  } as any);
  assert.ok(!builtUpOnlyCompleteness.missingFields.includes('Carpet Area'));

  const src = readFileSync(new URL('../src/screens/PropertyUploadScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /1\. Property/);
  assert.match(src, /2\. Specs/);
  assert.match(src, /3\. Photos/);
  assert.match(src, /4\. Contact/);
  assert.match(src, /Paste WhatsApp Forward to Auto-Fill/);
  assert.match(src, /Choose Photos \/ Drop Here/);
  assert.match(src, /Advanced Compliance (?:&|&amp;) Building Specs \(Optional\)/);
  assert.match(src, /Internal Source Contact \(Excluded from Public (?:&|&amp;) WhatsApp Shares\)/);
  assert.match(src, /approvedForPublic:\s*canApprove/);
  assert.match(src, /\+ More Types ▾/);
  assert.match(src, /Change ✕/);
  assert.doesNotMatch(src, /\(\{selectedProjectId\}\)/);
  assert.match(src, /🚗 4W:/);
  assert.match(src, /🛵 2W:/);
  assert.match(src, /aria-label="Pick Date"/);

  const {
    APPROVED_LOADING_PRESETS,
    calculateBuiltUpFromCarpet,
    calculateCarpetFromBuiltUp,
  } = await import('../src/utils/calculations.ts');
  assert.ok(APPROVED_LOADING_PRESETS.includes(50));
  assert.equal(calculateBuiltUpFromCarpet(1000, 50), 1500);
  assert.equal(calculateCarpetFromBuiltUp(1500, 50), 1000);

  const {
    FLOOR_STEP_OPTIONS,
    normalizeFloorOption,
    stepFloorOption,
    parseCompactParkingState,
    formatCompactParkingString,
    QUICK_LOADING_CHIPS,
  } = await import('../src/screens/PropertyUploadScreen.tsx');

  assert.deepEqual(QUICK_LOADING_CHIPS, [30, 35, 40, 45, 50]);
  assert.equal(FLOOR_STEP_OPTIONS[0], 'Basement 2');
  assert.equal(FLOOR_STEP_OPTIONS[3], 'Ground Floor');
  assert.equal(FLOOR_STEP_OPTIONS[5], '1st Floor');
  assert.equal(FLOOR_STEP_OPTIONS[FLOOR_STEP_OPTIONS.length - 2], '35th Floor');
  assert.equal(FLOOR_STEP_OPTIONS[FLOOR_STEP_OPTIONS.length - 1], 'Entire Building');
  assert.equal(normalizeFloorOption('1st'), '1st Floor');
  assert.equal(normalizeFloorOption('15'), '15th Floor');
  assert.equal(normalizeFloorOption('GF'), 'Ground Floor');
  assert.equal(stepFloorOption('Ground Floor', 1), 'Upper Ground');
  assert.equal(stepFloorOption('Upper Ground', 1), '1st Floor');
  assert.equal(stepFloorOption('1st Floor', -1), 'Upper Ground');

  assert.deepEqual(parseCompactParkingState('2 Covered'), {
    car: 2,
    two: 0,
    type: 'Covered',
  });
  assert.deepEqual(parseCompactParkingState('4 4W + 80 2W (Open)'), {
    car: 4,
    two: 80,
    type: 'Open',
  });
  assert.equal(formatCompactParkingString(2, 10, 'Covered'), '2 4W + 10 2W (Covered)');
  assert.equal(formatCompactParkingString(0, 0, 'Common / Visitor'), 'Common / Visitor');

  const { validateIntakeTerms } = await import('../src/utils/propertyIntakeTerms.ts');
  const validatedHigh2W = validateIntakeTerms({
    parking: formatCompactParkingString(4, 85, 'Covered'),
    carParkingCount: 4,
  });
  assert.equal(validatedHigh2W.ok, true);
});

