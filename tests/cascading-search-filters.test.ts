import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_CASCADING_FILTERS,
  getAvailableTransactionTypes,
  getCascadingLocalityOptions,
  getFurnishingOptionsForType,
  normalizePuneLocality,
  parseCascadingFiltersFromQuery,
  serializeCascadingFiltersToQuery,
  updateCascadingFilterState,
  type CascadingInventoryItem,
} from '../src/utils/cascadingSearchFilters.js';

const SAMPLE_ITEMS: CascadingInventoryItem[] = [
  { propertyType: 'Office', transactionType: 'Lease', location: 'Kharadi', furnishing: 'Plug & Play' },
  { propertyType: 'Office', transactionType: 'Lease', location: 'Hinjawadi', furnishing: 'Warm Shell' },
  { propertyType: 'Office', transactionType: 'Sale', location: 'Hinjewadi', furnishing: 'Bare Shell' },
  { propertyType: 'Showroom', transactionType: 'Lease', location: 'Vimannagar', furnishing: 'High-Street' },
  { propertyType: 'Retail', transactionType: 'Sale', location: 'Baner', furnishing: 'Fitted / Ready' },
  { propertyType: 'Coworking', transactionType: 'Lease', location: 'Kharadi', furnishing: 'Private Cabin' },
  { propertyType: 'Warehouse', transactionType: 'Lease', location: 'Wagholi', furnishing: 'PEB Shed' },
];

test('Coworking / Managed restricts transactions to Lease/Managed and shows seat/cabin options', () => {
  assert.deepEqual(getAvailableTransactionTypes('Coworking / Managed'), ['Lease', 'Managed']);
  assert.deepEqual(getFurnishingOptionsForType('Coworking / Managed'), [
    'Dedicated Desks',
    'Private Cabin',
    'Enterprise Suite',
  ]);

  const updated = updateCascadingFilterState(
    { propertyType: 'Office', transactionType: 'Sale', locality: 'Baner', furnishing: 'Plug & Play' },
    { propertyType: 'Coworking / Managed' },
    SAMPLE_ITEMS
  );
  assert.equal(updated.transactionType, 'Lease');
  assert.equal(updated.furnishing, 'All');
  assert.equal(updated.locality, 'All');
});

test('Switching Office -> Retail / Shop clears office-only furnishing values (Plug & Play)', () => {
  const start = {
    propertyType: 'Office' as const,
    transactionType: 'Lease' as const,
    locality: 'Kharadi',
    furnishing: 'Plug & Play',
  };
  const next = updateCascadingFilterState(start, { propertyType: 'Retail / Shop' }, SAMPLE_ITEMS);
  assert.equal(next.furnishing, 'All');
  assert.deepEqual(getFurnishingOptionsForType('Retail / Shop'), [
    'Bare Shell',
    'Warm Shell',
    'Fitted / Ready',
    'High-Street',
    'Mall / Commercial Complex',
  ]);
  assert.deepEqual(getFurnishingOptionsForType('Warehouse / Industrial'), [
    'PEB Shed',
    'RCC',
    'Cold Storage',
    'Open Plot',
  ]);
});

test('Locality options reflect live inventory counts and normalize Hinjawadi/Hinjewadi & Vimannagar/Viman Nagar', () => {
  assert.equal(normalizePuneLocality('Hinjawadi'), 'Hinjewadi');
  assert.equal(normalizePuneLocality('Hinjewadi Pune'), 'Hinjewadi');
  assert.equal(normalizePuneLocality('Vimannagar'), 'Viman Nagar');

  const officeLocalities = getCascadingLocalityOptions(SAMPLE_ITEMS, 'Office', 'All');
  assert.equal(officeLocalities[0]?.locality, 'Kharadi');
  assert.equal(officeLocalities[0]?.count, 1);
  const hinj = officeLocalities.find((l) => l.locality === 'Hinjewadi');
  assert.equal(hinj?.count, 2, 'Hinjawadi + Hinjewadi must merge into count 2');

  const showroomLocalities = getCascadingLocalityOptions(SAMPLE_ITEMS, 'Showroom', 'Lease');
  assert.deepEqual(showroomLocalities, [{ locality: 'Viman Nagar', count: 1 }]);
});

test('URL query serialization and parsing round-trip cleanly for WhatsApp sharing', () => {
  const qs = serializeCascadingFiltersToQuery({
    propertyType: 'Office',
    transactionType: 'Lease',
    locality: 'Kharadi',
    furnishing: 'Fully Furnished',
  });
  assert.equal(qs, '?type=office&txn=lease&locality=kharadi&furnishing=fully-furnished');

  const parsed = parseCascadingFiltersFromQuery(qs);
  assert.deepEqual(parsed, {
    propertyType: 'Office',
    transactionType: 'Lease',
    locality: 'Kharadi',
    furnishing: 'Fully Furnished',
  });

  assert.equal(serializeCascadingFiltersToQuery(EMPTY_CASCADING_FILTERS), '');
});
