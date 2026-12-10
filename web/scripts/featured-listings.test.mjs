import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../lib/featured-listings.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { diversifyFeaturedListings } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);

test('featured results show each building before repeating one', () => {
  const firstUnit = { projectName: 'Alpha', location: 'Kharadi', id: '1' };
  const secondUnit = { projectName: ' alpha ', location: 'KHARADI', id: '2' };
  const otherBuilding = { projectName: 'Beta', location: 'Kharadi', id: '3' };
  const otherLocality = { projectName: 'Alpha', location: 'Baner', id: '4' };
  const listings = [firstUnit, secondUnit, otherBuilding, otherLocality];

  assert.deepEqual(diversifyFeaturedListings(listings), [
    firstUnit,
    otherBuilding,
    otherLocality,
    secondUnit,
  ]);
  assert.deepEqual(listings, [firstUnit, secondUnit, otherBuilding, otherLocality]);
  assert.deepEqual(diversifyFeaturedListings([]), []);
});
