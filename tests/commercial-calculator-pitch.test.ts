import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  calculateInvestmentYield,
  calculateLeaseOutgo,
} from '../src/utils/commercialCalculator.js';
import {
  buildSanitizedWhatsAppPitch,
  buildWhatsAppPitchShareUrl,
} from '../src/utils/whatsappPitchBuilder.js';
import { CommercialCalculatorCard } from '../src/components/CommercialCalculatorCard.js';

test('calculateLeaseOutgo computes Base Rent + CAM + 18% GST + 6-month Deposit accurately', () => {
  const res = calculateLeaseOutgo({
    monthlyRent: 150000,
    areaSqFt: 1500,
    depositMonths: 6,
    camPsf: 12,
    escalationPct: 5,
    gstPct: 18,
  });
  assert.equal(res.baseRent, 150000);
  assert.equal(res.camMonthly, 18000); // 1500 * 12
  assert.equal(res.subtotalBeforeGst, 168000);
  assert.equal(res.gstAmount, 30240); // 168000 * 0.18
  assert.equal(res.totalMonthlyOutgo, 198240);
  assert.equal(res.upfrontDeposit, 900000); // 150000 * 6
  assert.equal(res.effectiveRatePsf, 132.16);
  assert.equal(res.year2MonthlyBaseRent, 157500);
});

test('calculateInvestmentYield computes Gross Yield, Net Effective Yield (after 7% stamp duty), and Payback Years', () => {
  const res = calculateInvestmentYield({
    askingPrice: 20_000_000, // 2 Cr
    monthlyRent: 150_000, // 18 Lac/yr
    stampDutyPct: 7,
  });
  assert.equal(res.annualRent, 1_800_000);
  assert.equal(res.stampDutyAmount, 1_400_000);
  assert.equal(res.totalAcquisitionCost, 21_400_000);
  assert.equal(res.grossYieldPct, 9);
  assert.equal(res.netEffectiveYieldPct, 8.41);
  assert.equal(res.paybackYears, 11.9);
});

test('buildSanitizedWhatsAppPitch strictly strips ownerPhone, ownerName, unitNumber, and private tenant brand', () => {
  const pitch = buildSanitizedWhatsAppPitch({
    propertyType: 'Office',
    transactionType: 'Pre-Leased',
    projectName: 'Gera Imperium Alpha',
    locality: 'Kharadi',
    areaSqFt: 1500,
    areaBasis: 'Carpet',
    furnishing: 'Fully Furnished',
    priceInr: 20_000_000,
    isLease: false,
    canonicalUrl: 'https://www.theleasingcompany.in/properties/gera-imperium-alpha-kharadi',
    ownerPhone: '9850011223',
    ownerName: 'Secret Owner Sharma',
    unitNumber: '904-PRIVATE',
    tenantBrandPrivate: 'Confidential MNC Bank',
    brokerPhone: '9822099887',
  });

  assert.match(pitch, /Gera Imperium Alpha/);
  assert.match(pitch, /Kharadi/);
  assert.match(pitch, /The Leasing Company \(Pune\)/);
  assert.match(pitch, /https:\/\/www\.theleasingcompany\.in\/properties\/gera-imperium-alpha-kharadi/);
  assert.doesNotMatch(pitch, /9850011223/);
  assert.doesNotMatch(pitch, /9822099887/);
  assert.doesNotMatch(pitch, /Secret Owner Sharma/);
  assert.doesNotMatch(pitch, /904-PRIVATE/);
  assert.doesNotMatch(pitch, /Confidential MNC Bank/);

  const url = buildWhatsAppPitchShareUrl({
    propertyType: 'Office',
    transactionType: 'Lease',
    projectName: 'WTC Kharadi',
    locality: 'Kharadi',
    areaSqFt: 2000,
    priceInr: 200000,
    isLease: true,
    canonicalUrl: 'https://www.theleasingcompany.in/properties/wtc-kharadi',
  });
  assert.ok(url.startsWith('https://wa.me/?text='));
});

test('CommercialCalculatorCard renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(
    React.createElement(CommercialCalculatorCard, {
      defaultMode: 'lease',
      initialAreaSqFt: 1500,
      initialMonthlyRent: 150000,
    })
  );
  assert.match(html, /Interactive Lease Outgo/);
  assert.match(html, /Total Monthly Outgo/);
  assert.match(html, /1\.98 Lac\/mo/);
});
