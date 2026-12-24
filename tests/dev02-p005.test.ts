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
