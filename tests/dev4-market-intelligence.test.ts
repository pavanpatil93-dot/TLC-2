import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annualGrossRentalYield,
  annualNetRentalYield,
  brokerageAmount,
  builtUpPsf,
  carpetToBuiltUpLoading,
  coworkingVsConventionalComparison,
  emiAndFinancingScenario,
  escalatedMonthlyRent,
  investmentPaybackPeriod,
  leaseEscalationSchedule,
  leaseVsPurchaseComparison,
  loanInterestOverHorizon,
  annualCashFlowProjection,
  investmentIrrAndNpv,
  commercialGstCalculation,
  occupancyCost,
  preLeasedInvestmentAnalysis,
  propertyAcquisitionCost,
  rentFreePeriodSavings,
  securityDepositCalculation,
} from '../server/market/commercialCalculators.js';
import {
  summarizeCategoryBenchmarks,
  summarizeLocalityBenchmarks,
  summarizeSupplyDemand,
  summarizeVerifiedAskingMarkets,
} from '../server/market/verifiedAskingBenchmarks.js';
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
  // Negative net rental yield when expenses/vacancy exceed rent
  const negYield = annualNetRentalYield(50000, 10000000, 60000, 100000, 2);
  assert.equal(negYield.valid, true);
  assert.ok((negYield.value ?? 0) < 0);
  assert.ok(Math.abs((escalatedMonthlyRent(100000, 10, 2).value ?? 0) - 121000) < 0.001);
  assert.equal(brokerageAmount(100000, 2).value, 2000);
  assert.deepEqual(occupancyCost({
    monthlyRentInr: 100000, monthlyMaintenanceInr: 5000, monthlyParkingInr: 0,
    monthlyOtherChargesInr: 0, refundableDepositInr: 600000,
    oneTimeFitOutInr: 100000, brokerageInr: 100000, leaseMonths: 12,
  }), { valid: true, value: 1460000, refundableDepositExcluded: 600000 });

  const loading = carpetToBuiltUpLoading(700, 1000);
  assert.equal(loading.valid, true);
  if (loading.valid) {
    assert.ok(Math.abs(loading.efficiencyPercent - 70) < 0.001);
  }
  const schedule = leaseEscalationSchedule(100000, 10, 12, 24);
  assert.equal(schedule.valid, true);
  if (schedule.valid) {
    assert.equal(schedule.schedule.length, 2);
    assert.equal(schedule.totalLeaseRentInr, 1200000 + 1320000);
  }
  assert.deepEqual(securityDepositCalculation(100000, 6), { valid: true, value: 600000, refundable: true });
  assert.deepEqual(rentFreePeriodSavings(100000, 2), { valid: true, value: 200000 });
  assert.deepEqual(propertyAcquisitionCost(10000000, 6, 30000, 20000, 100000), {
    valid: true, value: 10750000, stampDutyInr: 600000,
  });
  assert.deepEqual(investmentPaybackPeriod(10000000, 1000000), { valid: true, value: 10 });
  const emiZero = emiAndFinancingScenario(1200000, 0, 12);
  assert.equal(emiZero.valid, true);
  if (emiZero.valid) assert.equal(emiZero.monthlyEmiInr, 100000);
  const lvp = leaseVsPurchaseComparison({
    totalLeaseOccupancyCostInr: 5000000,
    allInAcquisitionCostInr: 10000000,
    totalInterestPaidInr: 2000000,
    ownershipMaintenanceOverHorizonInr: 500000,
    estimatedResaleValueInr: 9000000,
  });
  assert.equal(lvp.valid, true);
  if (lvp.valid) assert.equal(lvp.netPurchaseOutflowInr, 3500000);
  const preLeased = preLeasedInvestmentAnalysis({
    monthlyRentInr: 100000,
    allInAcquisitionCostInr: 20000000,
    monthlyMaintenanceInr: 0,
    annualOtherExpensesInr: 0,
  });
  assert.equal(preLeased.valid, true);
  if (preLeased.valid) assert.equal(preLeased.grossYieldPercent, 6);
  const cowork = coworkingVsConventionalComparison({
    seats: 20,
    coworkingPerSeatMonthlyInr: 8000,
    conventionalMonthlyRentInr: 120000,
    conventionalMonthlyMaintenanceInr: 20000,
    conventionalMonthlyUtilitiesInr: 15000,
    conventionalFitOutAmortizedMonthlyInr: 25000,
  });
  assert.equal(cowork.valid, true);
  if (cowork.valid) assert.equal(cowork.monthlySavingsWithCoworkingInr, 20000);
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
  assert.equal(summary.conflictingDuplicateCount, 1);
  assert.equal(summary.suppressed, false);

  const locality = summarizeLocalityBenchmarks(contaminated).find(row => row.location === 'Kharadi');
  assert.ok(locality);
  assert.equal(locality.medianAskingBuiltUpPsf, 110);

  const category = summarizeCategoryBenchmarks(contaminated).find(row => row.category === 'Office');
  assert.ok(category);
  assert.equal(category.medianAskingBuiltUpPsf, 110);

  const supplyDemand = summarizeSupplyDemand(contaminated, [{ location: 'Kharadi', transactionType: 'Lease' }]);
  assert.equal(supplyDemand[0].verifiedSupplyCount, 4);
  assert.equal(supplyDemand[0].activeDemandCount, 1);
  assert.equal(supplyDemand[0].supplyDemandRatio, 4);

  const thin = summarizeVerifiedAskingMarkets([create('a')])[0];
  assert.equal(thin.medianAskingBuiltUpPsf, null);
  assert.equal(thin.suppressed, true);
  assert.throws(() => summarizeVerifiedAskingMarkets([], 1), RangeError);
});

test('lease-vs-buy with escalated lease occupancy and financing interest computes accurate net delta', () => {
  const schedule = leaseEscalationSchedule(150000, 15, 36, 60);
  assert.equal(schedule.valid, true);
  if (!schedule.valid) return;
  // 36 months @ 150000 + 24 months @ 172500 = 5400000 + 4140000 = 9540000
  assert.equal(schedule.totalLeaseRentInr, 9540000);

  const occ = occupancyCost({
    monthlyRentInr: 150000,
    monthlyMaintenanceInr: 12000,
    monthlyParkingInr: 10000,
    monthlyOtherChargesInr: 0,
    refundableDepositInr: 900000,
    oneTimeFitOutInr: 500000,
    brokerageInr: 150000,
    leaseMonths: 60,
  });
  assert.equal(occ.valid, true);
  if (!occ.valid) return;
  assert.equal(occ.refundableDepositExcluded, 900000);
  assert.equal(occ.value, (150000 + 12000 + 10000) * 60 + 500000 + 150000);

  const totalEscalatedLease = schedule.totalLeaseRentInr + (12000 + 10000) * 60 + 500000 + 150000;
  const lvp = leaseVsPurchaseComparison({
    totalLeaseOccupancyCostInr: totalEscalatedLease,
    allInAcquisitionCostInr: 25000000,
    totalInterestPaidInr: 5000000,
    ownershipMaintenanceOverHorizonInr: 12000 * 60,
    estimatedResaleValueInr: 30000000,
  });
  assert.equal(lvp.valid, true);
  if (!lvp.valid) return;
  assert.equal(lvp.netPurchaseOutflowInr, 720000);
  assert.equal(lvp.leaseMinusPurchaseDifferenceInr, totalEscalatedLease - 720000);
});

test('cash flow projection, IRR/NPV, loan interest horizon, and GST calculators are deterministic', () => {
  const gst = commercialGstCalculation(100000, 18);
  assert.equal(gst.valid, true);
  if (gst.valid) {
    assert.equal(gst.gstAmountInr, 18000);
    assert.equal(gst.totalWithGstInr, 118000);
  }
  assert.equal(commercialGstCalculation(-1, 18).valid, false);

  const loan = loanInterestOverHorizon(10_000_000, 9.6, 120, 60);
  assert.equal(loan.valid, true);
  if (loan.valid) {
    assert.ok(loan.interestPaidInr > 0);
    assert.ok(loan.remainingPrincipalInr < 10_000_000);
  }

  const cf = annualCashFlowProjection({
    initialAnnualGrossRentInr: 1_800_000,
    annualOperatingExpensesInr: 200_000,
    annualRentEscalationPercent: 15,
    escalationIntervalYears: 3,
    holdingYears: 5,
    annualDebtServiceInr: 0,
    initialEquityOutflowInr: 20_000_000,
  });
  assert.equal(cf.valid, true);
  if (!cf.valid) return;
  assert.equal(cf.rows.length, 5);
  assert.equal(cf.rows[0].netCashFlowInr, 1_600_000);
  assert.equal(cf.rows[3].grossRentInr, 1_800_000 * 1.15);

  const irr = investmentIrrAndNpv({
    initialOutflowInr: 20_000_000,
    annualCashFlowsInr: cf.rows.map((r) => r.netCashFlowInr),
    exitProceedsInr: 26_000_000,
    discountRatePercent: 10,
  });
  assert.equal(irr.valid, true);
  if (irr.valid) {
    assert.ok(irr.irrPercent !== null && irr.irrPercent > 8 && irr.irrPercent < 20);
    assert.ok(irr.npvInr > 0);
    assert.ok(irr.totalNetProfitInr > 0);
  }
});

