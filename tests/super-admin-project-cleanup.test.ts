import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isProtectedProjectProvenance,
  normalizeProjectNameKey,
} from '../src/components/SuperAdminProjectCleanup';
import {
  COMMERCIAL_ASSET_CATEGORIES,
  resolveCommercialAssetCategory,
  validateCommercialSubtypeSelection,
} from '../src/screens/PropertyUploadScreen';
import { InventoryTab } from '../src/types/tlc';

test('normalizeProjectNameKey normalizes casing, punctuation, and extra spaces for duplicate review', () => {
  assert.equal(normalizeProjectNameKey('Gera Imperium Alpha'), 'gera imperium alpha');
  assert.equal(normalizeProjectNameKey('Gera   Imperium-Alpha!'), 'gera imperium alpha');
  assert.equal(normalizeProjectNameKey('  WTC Tower-1, Kharadi '), 'wtc tower 1 kharadi');
});

test('isProtectedProjectProvenance protects ChatGPT and Gemini uploads case-insensitively', () => {
  assert.equal(isProtectedProjectProvenance('chatgpt'), true);
  assert.equal(isProtectedProjectProvenance('Gemini'), true);
  assert.equal(isProtectedProjectProvenance('master-sheet'), false);
  assert.equal(isProtectedProjectProvenance(undefined), false);
});

test('12-category commercial subtype validation accepts all 12 categories, normalizes legacy aliases, and rejects residential/invalid subtypes', () => {
  assert.equal(COMMERCIAL_ASSET_CATEGORIES.length, 12);
  for (const category of COMMERCIAL_ASSET_CATEGORIES) {
    const res = validateCommercialSubtypeSelection({
      portfolio: 'Commercial',
      propertyType: category,
      tab: InventoryTab.OFFICE_LEASE,
    });
    assert.equal(res.valid, true, `Expected ${category} to be valid`);
    assert.equal(res.normalizedCategory, category);
  }

  assert.equal(resolveCommercialAssetCategory('Showroom / Retail Shop'), 'Retail');
  assert.equal(resolveCommercialAssetCategory('Office Space'), 'Office');
  assert.equal(resolveCommercialAssetCategory('Warehouse'), 'Warehouse / Logistics');
  assert.equal(resolveCommercialAssetCategory('F&B'), 'Food & Beverage');

  for (const invalid of ['', '   ', 'Apartment', '3 BHK', 'Residential', 'Villa']) {
    const res = validateCommercialSubtypeSelection({
      portfolio: 'Commercial',
      propertyType: invalid,
      tab: InventoryTab.OFFICE_LEASE,
    });
    assert.equal(res.valid, false, `Expected "${invalid}" to fail closed`);
  }

  const badPortfolio = validateCommercialSubtypeSelection({
    portfolio: 'Residential',
    propertyType: 'Office',
    tab: InventoryTab.OFFICE_LEASE,
  });
  assert.equal(badPortfolio.valid, false);

  const badTab = validateCommercialSubtypeSelection({
    portfolio: 'Commercial',
    propertyType: 'Office',
    tab: InventoryTab.RESIDENTIAL_RENT,
  });
  assert.equal(badTab.valid, false);
});
