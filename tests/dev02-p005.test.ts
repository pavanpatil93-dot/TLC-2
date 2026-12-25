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
  assert.match(src, /2\. Price & Specs/);
  assert.match(src, /3\. Photos/);
  assert.match(src, /4\. Contacts/);
  assert.match(src, /Paste WhatsApp Forward to Auto-Fill/);
  assert.match(src, /Choose Photos \/ Drop Here/);
  assert.match(src, /Advanced Compliance (?:&|&amp;) Building Specs \(Optional\)/);
  assert.match(src, /Internal Source Contact \(Excluded from Public (?:&|&amp;) WhatsApp Shares\)/);
  assert.match(src, /approvedForPublic:\s*canApprove/);
});

