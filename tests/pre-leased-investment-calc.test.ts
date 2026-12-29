import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildPreLeasedWhatsAppSummary,
  calculatePreLeasedReturns,
} from '../src/utils/preLeasedInvestmentCalc.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { PreLeasedCalculatorScreen } from '../src/screens/PreLeasedCalculatorScreen.js';

test('calculatePreLeasedReturns models 15%-every-3-years step-ups and 5% annual compounding accurately', () => {
  const stepUp = calculatePreLeasedReturns({
    purchasePriceInr: 20000000,
    monthlyRentInr: 100000,
    stampDutyAndRegPct: 7.5,
    escalationMode: 'every_3_years_15pct',
    annualPropertyTaxAndCostInr: 0,
    expectedAnnualAppreciationPct: 6,
    holdingYears: 9,
  });

  assert.equal(stepUp.totalAcquisitionCostInr, 21500000);
  assert.equal(stepUp.grossYieldPct, 6);
  assert.equal(stepUp.netYieldPct, Number(((1200000 / 21500000) * 100).toFixed(2)));
  assert.equal(stepUp.yearlyCashflow.length, 9);

  // Years 1–3 flat at ₹1,00,000
  assert.equal(stepUp.yearlyCashflow[0].monthlyRent, 100000);
  assert.equal(stepUp.yearlyCashflow[1].monthlyRent, 100000);
  assert.equal(stepUp.yearlyCashflow[2].monthlyRent, 100000);
  assert.equal(stepUp.yearlyCashflow[2].isEscalationYear, false);

  // Year 4 +15%
  assert.equal(stepUp.yearlyCashflow[3].monthlyRent, 115000);
  assert.equal(stepUp.yearlyCashflow[3].isEscalationYear, true);
  assert.equal(stepUp.yearlyCashflow[4].monthlyRent, 115000);
  assert.equal(stepUp.yearlyCashflow[5].monthlyRent, 115000);

  // Year 7 +15% compounded
  assert.equal(stepUp.yearlyCashflow[6].monthlyRent, Math.round(100000 * 1.15 * 1.15));
  assert.equal(stepUp.yearlyCashflow[6].isEscalationYear, true);
  assert.equal(stepUp.yearlyCashflow[8].monthlyRent, Math.round(100000 * 1.15 * 1.15));

  const annual5 = calculatePreLeasedReturns({
    purchasePriceInr: 20000000,
    monthlyRentInr: 100000,
    escalationMode: 'annual_5pct',
    holdingYears: 9,
  });
  assert.equal(annual5.yearlyCashflow[0].monthlyRent, 100000);
  assert.equal(annual5.yearlyCashflow[1].monthlyRent, 105000);
  assert.equal(annual5.yearlyCashflow[8].monthlyRent, Math.round(100000 * Math.pow(1.05, 8)));

  const wa = buildPreLeasedWhatsAppSummary({}, stepUp);
  assert.ok(wa.includes('Pre-Leased Commercial Investment Analysis'));
  assert.ok(wa.includes('Indicative investor estimate only'));
});

test('calculatePreLeasedReturns clamps zero, negative, and NaN inputs safely without NaN/Infinity', () => {
  const clamped = calculatePreLeasedReturns({
    purchasePriceInr: 0,
    monthlyRentInr: -5000,
    stampDutyAndRegPct: Number.NaN,
    annualPropertyTaxAndCostInr: -100,
    expectedAnnualAppreciationPct: -10,
    holdingYears: 1,
  });

  assert.equal(clamped.purchasePriceInr, 0);
  assert.equal(clamped.monthlyRentInr, 0);
  assert.equal(clamped.holdingYears, 3);
  assert.equal(clamped.grossYieldPct, 0);
  assert.equal(clamped.netYieldPct, 0);
  assert.equal(clamped.paybackYears, null);
  assert.equal(Number.isFinite(clamped.indicativeAnnualizedReturnPct), true);
  assert.equal(Number.isNaN(clamped.totalRentEarnedInr), false);
});

test('PreLeasedCalculatorScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(PreLeasedCalculatorScreen))
  );
  assert.ok(html.includes('Pre-Leased Investment &amp; 9-Year Cashflow Analyzer'));
  assert.ok(html.includes('Net Yield (All-In Cost)'));
  assert.ok(html.includes('indicative investor estimates'));
});
