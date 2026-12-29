import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildLeaseCostWhatsAppSummary,
  calculateCommercialLeaseCost,
  calculateCommercialPurchaseCost,
} from '../src/utils/maharashtraLeaseCost.js';
import { LeaseCostCalculatorScreen } from '../src/screens/LeaseCostCalculatorScreen.js';

test('calculateCommercialLeaseCost computes 36m & 60m 5% escalation, rent-free credit, and 0.25% L&L stamp duty', () => {
  const r36 = calculateCommercialLeaseCost({
    monthlyBaseRentInr: 100000,
    monthlyCamInr: 0,
    gstPct: 18,
    tenureMonths: 36,
    annualEscalationPct: 5,
    securityDepositMonths: 6,
    rentFreeDays: 30,
    stampDutyRatePct: 0.25,
    registrationFeeInr: 1000,
  });

  assert.equal(r36.yearlySchedule.length, 3);
  assert.equal(r36.yearlySchedule[0].monthlyBaseRent, 100000);
  assert.equal(r36.yearlySchedule[1].monthlyBaseRent, 105000);
  assert.equal(r36.yearlySchedule[2].monthlyBaseRent, 110250);
  assert.equal(r36.rentFreeCreditInr, 100000);
  assert.equal(r36.securityDepositInr, 600000);
  // Total base rent = 12*(100000 + 105000 + 110250) = 3,783,000
  // Effective rent base after 30d credit = 3,683,000; 0.25% = 9,208
  assert.equal(r36.totalBaseRentInr, 3783000);
  assert.equal(r36.indicativeStampDutyInr, Math.round(3683000 * 0.0025));
  assert.equal(r36.firstMonthGrossRentInr, 118000);
  assert.equal(
    r36.upfrontMoveInCashflowInr,
    600000 + 118000 + r36.indicativeStampDutyInr + 1000
  );

  const r60 = calculateCommercialLeaseCost({
    monthlyBaseRentInr: 100000,
    tenureMonths: 60,
    annualEscalationPct: 5,
    rentFreeDays: 0,
  });
  assert.equal(r60.yearlySchedule.length, 5);
  assert.equal(r60.yearlySchedule[4].monthlyBaseRent, Math.round(100000 * Math.pow(1.05, 4)));
  assert.ok(r60.totalTenureOutgoInr > r36.totalTenureOutgoInr);

  const wa = buildLeaseCostWhatsAppSummary(r36);
  assert.ok(wa.includes('Maharashtra Commercial Lease Cost Summary'));
  assert.ok(wa.includes('IGR ready-reckoner'));
});

test('calculateCommercialPurchaseCost computes 7% Pune urban stamp duty, total cost, and net yield', () => {
  const purchase = calculateCommercialPurchaseCost({
    agreementValueInr: 20000000,
    stampDutyPct: 7,
    registrationInr: 30000,
    monthlyRentInr: 150000,
  });
  assert.equal(purchase.indicativeStampDutyInr, 1400000);
  assert.equal(purchase.totalAcquisitionCostInr, 21430000);
  assert.equal(purchase.annualRentInr, 1800000);
  assert.equal(purchase.grossYieldPct, 9);
  assert.equal(purchase.netYieldPct, Number(((1800000 / 21430000) * 100).toFixed(2)));
});

test('lease & purchase calculators clamp zero/negative/NaN inputs safely', () => {
  const clampedLease = calculateCommercialLeaseCost({
    monthlyBaseRentInr: -5000,
    monthlyCamInr: Number.NaN,
    gstPct: -10,
    tenureMonths: 5,
    annualEscalationPct: -2,
    securityDepositMonths: -4,
    rentFreeDays: -30,
  });
  assert.equal(clampedLease.monthlyBaseRentInr, 0);
  assert.equal(clampedLease.tenureMonths, 12);
  assert.equal(Number.isNaN(clampedLease.totalTenureOutgoInr), false);
  assert.equal(Number.isNaN(clampedLease.upfrontMoveInCashflowInr), false);

  const clampedPurchase = calculateCommercialPurchaseCost({
    agreementValueInr: -100,
    stampDutyPct: -5,
    registrationInr: -1000,
  });
  assert.equal(clampedPurchase.agreementValueInr, 0);
  assert.equal(clampedPurchase.totalAcquisitionCostInr, 0);
  assert.equal(clampedPurchase.netYieldPct, null);
});

test('LeaseCostCalculatorScreen renders cleanly in Node SSR with IGR Maharashtra disclaimer', () => {
  const html = renderToStaticMarkup(React.createElement(LeaseCostCalculatorScreen));
  assert.ok(html.includes('Commercial Lease &amp; Stamp Duty Calculator'));
  assert.ok(html.includes('Upfront Move-In Cashflow'));
  assert.ok(html.includes('IGR Maharashtra'));
  assert.ok(html.includes('Year-by-Year Escalation Schedule'));
});
