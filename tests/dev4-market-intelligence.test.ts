import test from 'node:test';
import assert from 'node:assert/strict';
import { annualGrossRentalYield, annualNetRentalYield, brokerageAmount, builtUpPsf, escalatedMonthlyRent, occupancyCost } from '../server/market/commercialCalculators.js';
import { summarizeVerifiedAskingMarkets } from '../server/market/verifiedAskingBenchmarks.js';
import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const create = (id: string, overrides: Partial<PropertyItem> = {}): PropertyItem => ({
  id, propertyCode: id, dateAdded: '2026-12-18', tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial', transactionType: 'Lease', projectName: 'Test Business Park',
  location: 'Kharadi', unitNumber: id, floor: '3', propertyType: 'Office',
  subType: 'Commercial', carpetAreaSqFt: 700, builtUpAreaSqFt: 1000, priceMode: 'public',
  priceOrRent: 100000, askingPriceUnit: 'INR', priceSale: null, rent: 100000,
  deposit: null, roiPercent: null, possession: '', furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE, verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE, approvalStatus: 'Approved', lastVerifiedDate: '2026-12-18',
  verifiedBy: 'Admin', ownerName: 'Private', ownerPhone: '0000000000',
  source: 'Owner', remarks: '', images: [], lastUpdated: '2026-12-18', ...overrides,
});
test('commercial calculators work from inputs and distinguish refundable deposits', () => {
  assert.deepEqual(builtUpPsf(100000, 1000), { valid: true, value: 100 });
  assert.equal(builtUpPsf(100000, 0).valid, false);
  assert.deepEqual(annualGrossRentalYield(100000, 20000000), { valid: true, value: 6 });
  assert.equal(annualNetRentalYield(100000, 20000000, 5000, 0, 1).value, 5.2);
  assert.ok(Math.abs((escalatedMonthlyRent(100000, 10, 2).value ?? 0) - 121000) < 0.001);
  assert.equal(brokerageAmount(100000, 2).value, 2000);
  assert.deepEqual(occupancyCost({
    monthlyRentInr: 100000, monthlyMaintenanceInr: 5000, monthlyParkingInr: 0,
    monthlyOtherChargesInr: 0, refundableDepositInr: 600000,
    oneTimeFitOutInr: 100000, brokerageInr: 100000, leaseMonths: 12,
  }), { valid: true, value: 1460000, refundableDepositExcluded: 600000 });
});
test('benchmarks exclude hidden prices and unapproved/closed/residential inventory, suppress thin samples', () => {
  const three = [create('a', { priceOrRent: 100000, rent: 100000 }),
    create('b', { priceOrRent: 110000, rent: 110000 }),
    create('c', { priceOrRent: 120000, rent: 120000 })];
  const contaminated = [
    ...three, create('d', { priceMode: 'on-request', priceOrRent: 999999, rent: 999999 }),
    create('e', { approvalStatus: 'Pending Review' }),
    create('f', { availabilityStatus: AvailabilityStatus.SOLD }),
    create('g', { portfolio: 'Residential' }),
    create('h', { builtUpAreaSqFt: null }),
    create('a', { id: 'duplicate-id', priceOrRent: 900000, rent: 900000 }),
  ];
  const summary = summarizeVerifiedAskingMarkets(contaminated).find(row => row.projectName === 'Test Business Park');
  assert.ok(summary);
  assert.equal(summary.eligibleListingCount, 4);
  assert.equal(summary.sampleSize, 3);
  assert.equal(summary.medianAskingBuiltUpPsf, 110);
  assert.equal(summary.suppressed, false);
  const thin = summarizeVerifiedAskingMarkets([create('a')])[0];
  assert.equal(thin.medianAskingBuiltUpPsf, null);
  assert.equal(thin.suppressed, true);
  assert.throws(() => summarizeVerifiedAskingMarkets([], 1), RangeError);
});
