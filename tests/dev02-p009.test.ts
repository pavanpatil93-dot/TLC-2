import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('TLC-DEV02-P009: ExploreScreen shares renderPropertyCards across grid and split-map and surfaces advanced filter count', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.equal((explore.match(/displayedProperties\.map/g) ?? []).length, 2);
  assert.match(explore, /const renderPropertyCards = \(gridClassName: string\)/);
  assert.match(explore, /renderPropertyCards\('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-3'\)/);
  assert.match(explore, /renderPropertyCards\('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-5'\)/);
  assert.match(explore, /const advancedPublicFiltersCount =/);
  assert.match(explore, /More filters\{advancedPublicFiltersCount > 0 \? ` \(\$\{advancedPublicFiltersCount\}\)` : ''\}/);
});

test('TLC-DEV02-P009: FlexCoworkingScreen supports micro-market filter, Meeting Room / Managed Office matching, and seating comparison row', () => {
  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /aria-label="Filter coworking by micro-market"/);
  assert.match(flex, /All Pune Micro-Markets/);
  assert.match(flex, /matchesMeetingRoom = typeFilter === 'Meeting Room' && p\.conferenceRooms != null && p\.conferenceRooms > 0/);
  assert.match(flex, /matchesManagedOffice =/);
  assert.match(flex, /Seating &amp; Rooms/);
  assert.match(flex, /locationFilter !== 'All'/);
});

test('TLC-DEV02-P009: PropertyDetailPage provides Print / Brochure action with print:hidden chrome', () => {
  const propPage = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propPage, /onClick=\{\(\) => window\.print\(\)\}/);
  assert.match(propPage, /Print \/ Brochure/);
  assert.match(propPage, /aria-label="Sticky mobile property actions"[\s\S]*print:hidden/);
});
