import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPropertiesForLead } from '../src/utils/matching';
import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, type CrmLead, type PropertyItem } from '../src/types/tlc';

const lead = {
  id: 'lead-test', name: 'Synthetic', segment: 'Commercial',
  requirement: 'Office investment', propertyType: 'Office',
  transaction: 'Pre-Leased', location: 'Kharadi', budget: '1 Cr',
  budgetNumeric: 10000000, notes: '', carpetSqFt: 500,
} as CrmLead;

const property = (id: string, tab: InventoryTab, transactionType: string, overrides: Partial<PropertyItem> = {}): PropertyItem => ({
  id, tab, transactionType, portfolio: 'Commercial', location: 'Kharadi',
  carpetAreaSqFt: 500, priceOrRent: 10000000, priceSale: 10000000,
  possession: 'Ready', furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE, archiveStatus: ArchiveStatus.ACTIVE,
  ...overrides,
} as PropertyItem);

const investment = property('investment', InventoryTab.PRE_LEASED, 'Sale');
const vacant = property('vacant', InventoryTab.OFFICE_OUTRIGHT, 'Sale');
const rental = property('rental', InventoryTab.OFFICE_LEASE, 'Lease');
const explicit = property('explicit', InventoryTab.OFFICE_OUTRIGHT, 'Pre-Leased Sale');

test('pre-leased requirements exclude ordinary sale and rental stock', () => {
  assert.deepEqual(matchPropertiesForLead([vacant, investment, rental], lead).map(x => x.property.id), ['investment']);
});
test('explicit pre-leased transaction classification is supported', () => {
  assert.equal(matchPropertiesForLead([explicit], lead)[0]?.property.id, 'explicit');
});
test('no pre-leased stock produces no matches rather than vacant substitutes', () => {
  assert.deepEqual(matchPropertiesForLead([vacant, rental], lead), []);
});
test('closed, archived and residential investments remain excluded', () => {
  assert.deepEqual(matchPropertiesForLead([
    {...investment, id: 'sold', availabilityStatus: AvailabilityStatus.SOLD},
    {...investment, id: 'archived', archiveStatus: ArchiveStatus.ARCHIVED},
    {...investment, id: 'residential', portfolio: 'Residential'},
  ], lead), []);
});
test('ordinary sale and lease lead matching retains its existing transaction behavior', () => {
  assert.deepEqual(matchPropertiesForLead([vacant, rental], {...lead, transaction: 'Sale'}).map(x => x.property.id), ['vacant']);
  assert.deepEqual(matchPropertiesForLead([vacant, rental], {...lead, transaction: 'Lease'}).map(x => x.property.id), ['rental']);
});
