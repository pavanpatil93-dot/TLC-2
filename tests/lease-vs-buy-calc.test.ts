import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildLeaseVsBuyWhatsAppSummary,
  calculateCommercialLeaseVsBuy,
} from '../src/utils/leaseVsBuyCalc.js';
import { LeaseVsBuyCalculatorScreen } from '../src/screens/LeaseVsBuyCalculatorScreen.js';

test('calculateCommercialLeaseVsBuy computes accurate EMI, remaining balance, and 5% rent escalation', () => {
  const res = calculateCommercialLeaseVsBuy({
    carpetAreaSqft: 2000,
    monthlyRentPsf: 100, // ₹2,00,000/mo Year 1
    annualRentEscalationPct: 5,
    purchaseRatePsf: 15000, // ₹3,00,00,000
    stampDutyAndRegPct: 7.5, // ₹22,50,000
    downPaymentPct: 30, // ₹90,00,000 down, ₹2,10,00,000 loan
    loanInterestRatePct: 9.5,
    loanTenureYears: 12,
    holdingYears: 7,
    expectedAnnualAppreciationPct: 6,
  });

  assert.equal(res.propertyPriceInr, 30000000);
  assert.equal(res.loanAmountInr, 21000000);
  assert.equal(res.downPaymentPlusClosingInr, 11250000);

  // Verify standard EMI formula: P * r * (1+r)^n / ((1+r)^n - 1)
  const r = 9.5 / 12 / 100;
  const n = 144;
  const expectedEmi = Math.round((21000000 * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
  assert.equal(res.monthlyEmiInr, expectedEmi);

  // Remaining balance after 7 years (84 months) should be strictly between 0 and loan amount
  assert.ok(res.remainingLoanBalanceInr > 0 && res.remainingLoanBalanceInr < res.loanAmountInr);
  assert.equal(res.yearlyComparison.length, 7);

  // Verify 5% annual rent compounding for Year 1 & Year 2
  assert.equal(res.yearlyComparison[0].cumulativeRentOutflow, 2400000);
  assert.equal(res.yearlyComparison[1].cumulativeRentOutflow, 2400000 + 2520000);

  const wa = buildLeaseVsBuyWhatsAppSummary({}, res);
  assert.ok(wa.includes('Commercial Lease vs. Buy Analysis'));
  assert.ok(wa.includes('not formal tax or financial advice'));
});

test('calculateCommercialLeaseVsBuy handles 100% cash, 0% interest, and zero/negative/NaN inputs safely', () => {
  const cashBuy = calculateCommercialLeaseVsBuy({
    carpetAreaSqft: 1000,
    purchaseRatePsf: 10000,
    downPaymentPct: 100,
    loanInterestRatePct: 9.5,
  });
  assert.equal(cashBuy.loanAmountInr, 0);
  assert.equal(cashBuy.monthlyEmiInr, 0);
  assert.equal(cashBuy.remainingLoanBalanceInr, 0);

  const zeroInterest = calculateCommercialLeaseVsBuy({
    carpetAreaSqft: 1000,
    purchaseRatePsf: 10000, // 1 Cr
    downPaymentPct: 0,
    loanInterestRatePct: 0,
    loanTenureYears: 10, // 120 months
  });
  assert.equal(zeroInterest.monthlyEmiInr, Math.round(10000000 / 120));

  const clamped = calculateCommercialLeaseVsBuy({
    carpetAreaSqft: -100,
    monthlyRentPsf: Number.NaN,
    purchaseRatePsf: -5000,
    downPaymentPct: -20,
    loanInterestRatePct: -5,
    loanTenureYears: 0,
    holdingYears: 2,
  });
  assert.equal(clamped.carpetAreaSqft, 0);
  assert.equal(clamped.propertyPriceInr, 0);
  assert.equal(clamped.holdingYears, 5);
  assert.equal(Number.isFinite(clamped.netBuyCostInr), true);
  assert.equal(Number.isNaN(clamped.netAdvantageInr), false);
});

test('LeaseVsBuyCalculatorScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(React.createElement(LeaseVsBuyCalculatorScreen));
  assert.ok(html.includes('Commercial Lease vs. Buy Analyzer'));
  assert.ok(html.includes('Net Equity at Exit'));
  assert.ok(html.includes('not constitute formal tax or financial advice'));
  assert.ok(html.includes('Year-by-Year Lease vs. Buy Comparison'));
});
