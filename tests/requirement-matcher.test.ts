import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildRequirementWhatsAppBrief,
  matchPropertiesToRequirement,
} from '../src/utils/requirementMatcher.js';
import { RequirementMatcherModal } from '../src/components/RequirementMatcherModal.js';

test('matchPropertiesToRequirement ranks exact matches above ±20% tolerance near matches', () => {
  const matches = matchPropertiesToRequirement(
    [
      {
        id: 'exact-1',
        propertyCode: 'TLC-101',
        projectName: 'Gera Imperium Alpha',
        location: 'Hinjawadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1200,
        priceOrRent: 120_000,
        furnishing: 'Furnished',
        ownerName: 'SECRET_OWNER',
        ownerPhone: '9876543210',
        unitNumber: 'UNIT-404',
      },
      {
        id: 'near-2',
        propertyCode: 'TLC-102',
        projectName: 'Baner Tech Park',
        location: 'Baner',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1700, // +13.3% above maxArea 1500 (inside ±20%)
        priceOrRent: 165_000, // +10% above maxBudget 150k (inside ±15%)
        furnishing: 'Warm Shell',
      },
      {
        id: 'wrong-tx',
        propertyCode: 'TLC-103',
        projectName: 'Sale Tower',
        location: 'Hinjewadi',
        propertyType: 'Office',
        transactionType: 'Sale',
        carpetAreaSqFt: 1200,
        priceSale: 15_000_000,
      },
    ],
    {
      transactionType: 'lease',
      assetType: 'office',
      localities: ['Hinjewadi'],
      minAreaSqft: 1000,
      maxAreaSqft: 1500,
      maxBudgetInr: 150_000,
      furnishing: 'Furnished',
    }
  );

  assert.equal(matches.length, 2);
  assert.equal(matches[0].id, 'exact-1');
  assert.equal(matches[0].locality, 'Hinjewadi');
  assert.equal(matches[0].score, 100);
  assert.ok(matches[0].reasons.includes('Exact Locality'));
  assert.ok(matches[0].reasons.includes('Area Match'));

  assert.equal(matches[1].id, 'near-2');
  assert.ok(matches[1].score < matches[0].score);
  assert.ok(matches[1].reasons.includes('Near Area'));
});

test('buildRequirementWhatsAppBrief excludes vault PII and phone numbers', () => {
  const brief = buildRequirementWhatsAppBrief(
    {
      transactionType: 'lease',
      assetType: 'office',
      localities: ['Hinjawadi'],
      minAreaSqft: 1000,
      maxAreaSqft: 1500,
      maxBudgetInr: 150_000,
    },
    [
      {
        id: 'p1',
        propertyCode: 'TLC-101',
        projectName: 'Gera Alpha Call 9876543210',
        locality: 'Hinjewadi',
        propertyType: 'Office',
        transactionType: 'lease',
        areaSqft: 1200,
        priceInr: 120_000,
        furnishing: 'Furnished',
        score: 98,
        reasons: ['Exact Locality'],
        urlPath: '/property/TLC-101',
      },
    ]
  );

  assert.match(brief, /TLC Commercial Requirement Brief/);
  assert.match(brief, /Hinjewadi/);
  assert.match(brief, /98% match/);
  assert.equal(brief.includes('9876543210'), false);
});

test('RequirementMatcherModal renders cleanly in Node SSR without window', () => {
  const closedHtml = renderToStaticMarkup(
    React.createElement(RequirementMatcherModal, {
      open: false,
      properties: [],
      onClose: () => {},
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(RequirementMatcherModal, {
      open: true,
      properties: [],
      onClose: () => {},
    })
  );
  assert.match(openHtml, /Find My Space — 30s Match/);
  assert.match(openHtml, /Transaction Type/);
  assert.match(openHtml, /Step 1 of 4/);
});
