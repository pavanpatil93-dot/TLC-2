import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildFitoutWhatsAppSummary,
  calculateFitoutVsFurnished,
} from '../src/utils/fitoutCapexCalc.js';
import { FitoutCalculatorScreen } from '../src/screens/FitoutCalculatorScreen.js';

test('calculateFitoutVsFurnished computes accurate CapEx across economy, standard_corporate, and executive_grade_a', () => {
  const econ = calculateFitoutVsFurnished({ carpetAreaSqft: 3000, fitoutGrade: 'economy' });
  const std = calculateFitoutVsFurnished({ carpetAreaSqft: 3000, fitoutGrade: 'standard_corporate' });
  const exec = calculateFitoutVsFurnished({ carpetAreaSqft: 3000, fitoutGrade: 'executive_grade_a' });

  assert.equal(econ.totalFitoutCapexInr, 3000 * 1600);
  assert.equal(std.totalFitoutCapexInr, 3000 * 2400);
  assert.equal(exec.totalFitoutCapexInr, 3000 * 3500);

  // Breakdown sums exactly to totalFitoutCapexInr
  const b = std.capexBreakdown;
  assert.equal(
    b.civilCeilingInr +
      b.hvacMepInr +
      b.workstationsSeatingInr +
      b.glassPartitionsCabinsInr +
      b.itAvContingencyInr,
    std.totalFitoutCapexInr
  );

  // Verify break-even math: shell 75, furnished 115 -> spread 40/sqft/mo
  // netCapex = 7,200,000 - (2 * 3000 * 75) = 6,750,000; monthlySavings = 120,000 -> ceil(6750000/120000) = 57
  assert.equal(std.breakEvenMonths, 57);
  assert.equal(std.recommendedOption, 'plug_and_play_furnished');

  const longTenure = calculateFitoutVsFurnished({
    carpetAreaSqft: 3000,
    fitoutGrade: 'economy',
    shellRentPsf: 75,
    furnishedRentPsf: 120,
    tenureMonths: 60,
    rentFreeFitoutMonths: 2,
  });
  assert.equal(longTenure.recommendedOption, 'shell_plus_fitout');
  assert.ok(longTenure.netSavingsInr > 0);

  const wa = buildFitoutWhatsAppSummary({}, std);
  assert.ok(wa.includes('Office Fit-Out CapEx vs. Furnished Rent Analysis'));
  assert.ok(wa.includes('fitout-calculator'));
});

test('calculateFitoutVsFurnished handles furnished <= shell rent and zero/negative/NaN inputs safely', () => {
  const flat = calculateFitoutVsFurnished({
    carpetAreaSqft: 2000,
    shellRentPsf: 110,
    furnishedRentPsf: 100,
  });
  assert.equal(flat.breakEvenMonths, null);
  assert.equal(flat.recommendedOption, 'plug_and_play_furnished');

  const clamped = calculateFitoutVsFurnished({
    carpetAreaSqft: -500,
    fitoutGrade: 'custom',
    customFitoutPsf: Number.NaN,
    shellRentPsf: -10,
    furnishedRentPsf: -20,
    tenureMonths: 2,
    rentFreeFitoutMonths: -3,
  });
  assert.equal(clamped.carpetAreaSqft, 0);
  assert.equal(clamped.totalFitoutCapexInr, 0);
  assert.equal(clamped.tenureMonths, 12);
  assert.equal(clamped.breakEvenMonths, null);
  assert.equal(Number.isNaN(clamped.netSavingsInr), false);
});

test('FitoutCalculatorScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(React.createElement(FitoutCalculatorScreen));
  assert.ok(html.includes('Office Fit-Out CapEx vs. Furnished Rent Calculator'));
  assert.ok(html.includes('Total Fit-Out CapEx'));
  assert.ok(html.includes('Break-Even Month'));
  assert.ok(html.includes('indicative Pune commercial benchmarks'));
});
