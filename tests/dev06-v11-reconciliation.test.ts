import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BROKER_FREE_LISTING_LIMIT,
  evaluateBrokerListingQuota,
  resolveBrokerFreeListingLimit,
} from '../server/brokerQuota.js';
import {
  BROKER_FREE_ACTIVE_LISTING_LIMIT,
  TLC_CONNECTOR_MAX_PERCENT,
  TLC_CONNECTOR_MIN_PERCENT,
  calculateConnectorCommission,
  calculateJointDealSplit,
  evaluateBrokerFreeListingLimit,
} from '../server/brokerageLedgerPostgres.js';
import { computeDetailedCompleteness } from '../src/utils/calculations.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  type PropertyItem,
} from '../src/types/tlc.js';

test('TLC-CONNECT-MASTER-V1.1 Rule 06: free broker active listing quota defaults to 50', () => {
  assert.equal(DEFAULT_BROKER_FREE_LISTING_LIMIT, 50);
  assert.equal(BROKER_FREE_ACTIVE_LISTING_LIMIT, 50);
  assert.equal(resolveBrokerFreeListingLimit(undefined), 50);

  const at49 = evaluateBrokerFreeListingLimit(49);
  assert.equal(at49.limit, 50);
  assert.equal(at49.remainingFree, 1);
  assert.equal(at49.canPublishFreeListing, true);

  const at50 = evaluateBrokerFreeListingLimit(50);
  assert.equal(at50.remainingFree, 0);
  assert.equal(at50.canPublishFreeListing, false);
  assert.equal(at50.requiresPaidEntitlement, true);

  const quota = evaluateBrokerListingQuota([], 'broker-1');
  assert.equal(quota.freeLimit, 50);
  assert.equal(quota.remaining, 50);
  assert.equal(quota.allowed, true);
});

test('TLC-CONNECT-MASTER-V1.1 Rules 03, 04, 15, 16: Connector 10%-25% flexible commission & separate receivables', () => {
  assert.equal(TLC_CONNECTOR_MIN_PERCENT, 10);
  assert.equal(TLC_CONNECTOR_MAX_PERCENT, 25);

  assert.throws(
    () =>
      calculateConnectorCommission({
        listingBrokerBrokerageInr: 100000,
        cooperatingBrokerBrokerageInr: 100000,
        agreedTlcPercent: 9,
        collectionMode: 'INDIVIDUAL_BROKER',
      }),
    /10% and 25%/,
  );

  assert.throws(
    () =>
      calculateConnectorCommission({
        listingBrokerBrokerageInr: 100000,
        cooperatingBrokerBrokerageInr: 100000,
        agreedTlcPercent: 26,
        collectionMode: 'TLC_CENTRALIZED',
      }),
    /10% and 25%/,
  );

  const result = calculateConnectorCommission({
    listingBrokerBrokerageInr: 200000,
    cooperatingBrokerBrokerageInr: 150000,
    agreedTlcPercent: 15,
    collectionMode: 'INDIVIDUAL_BROKER',
    listingBrokerCollected: true,
    cooperatingBrokerCollected: false,
  });

  assert.equal(result.listingBrokerReceivableInr, 30000);
  assert.equal(result.cooperatingBrokerReceivableInr, 22500);
  assert.equal(result.totalTlcReceivableInr, 52500);
  assert.equal(result.settlementWindowWorkingDays, 7);
  assert.equal(result.listingBrokerDue, true);
  assert.equal(result.cooperatingBrokerDue, false);

  const cancelled = calculateConnectorCommission({
    listingBrokerBrokerageInr: 200000,
    cooperatingBrokerBrokerageInr: 150000,
    agreedTlcPercent: 20,
    collectionMode: 'TLC_CENTRALIZED',
    isClosedWon: false,
  });
  assert.equal(cancelled.totalTlcReceivableInr, 0);
  assert.equal(cancelled.listingBrokerDue, false);
});

test('Existing agreed 50:50 joint-deal split arithmetic remains preserved', () => {
  const split = calculateJointDealSplit({
    grossBrokerageInr: 100000,
    approvedExpensesInr: 10000,
    isClosedWon: true,
    isFullyCollected: true,
  });
  assert.equal(split.netDistributableInr, 90000);
  assert.equal(split.tlcShareInr, 45000);
  assert.equal(split.partnerBrokerShareInr, 45000);
  assert.equal(split.settlementWindowWorkingDays, 7);
});

test('Reconciled posting completeness counts explicit Unfurnished commercial spaces as valid', () => {
  const base = {
    id: 'prop-test-1',
    propertyCode: 'TLC-TEST-1',
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    carpetAreaSqFt: 1200,
    unitNumber: '402',
    images: ['https://example.com/photo.jpg'],
    transactionType: 'Lease',
    tab: InventoryTab.COMMERCIAL_RENT,
    rent: 95000,
    priceOrRent: 95000,
    deposit: 570000,
    portfolio: 'Commercial',
    propertyType: 'Office Space',
    furnishing: FurnishingType.UNFURNISHED,
    archiveStatus: ArchiveStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
  } as unknown as PropertyItem;

  const breakdown = computeDetailedCompleteness(base);
  assert.ok(breakdown.completedFields.includes('Furnishing'));
  assert.ok(!breakdown.missingFields.includes('Furnishing'));
  assert.equal(breakdown.percent, 100);
});
