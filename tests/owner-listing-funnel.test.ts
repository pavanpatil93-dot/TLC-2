import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildOwnerListingWhatsAppHandoff,
  normalizeOwnerIndianMobile,
  normalizeOwnerListingLocality,
  validateOwnerListingSubmission,
} from '../src/utils/ownerListingFunnel.js';
import { validateLeadCapturePayload } from '../server/leadsRoute.js';
import { ListPropertyScreen } from '../src/screens/ListPropertyScreen.js';

test('validateOwnerListingSubmission validates fields, normalizes Pune localities, and checks 10-digit Indian mobiles', () => {
  assert.equal(normalizeOwnerListingLocality('hinjawadi'), 'Hinjewadi');
  assert.equal(normalizeOwnerListingLocality('kp'), 'Koregaon Park');
  assert.equal(normalizeOwnerListingLocality('viman-nagar'), 'Viman Nagar');

  assert.equal(normalizeOwnerIndianMobile('+91 98765 43210'), '9876543210');
  assert.equal(normalizeOwnerIndianMobile('12345'), '');
  assert.equal(normalizeOwnerIndianMobile('5123456789'), '');

  const badPhone = validateOwnerListingSubmission({
    ownerRole: 'owner',
    transactionType: 'lease',
    assetType: 'office',
    locality: 'hinjawadi',
    projectOrBuildingName: 'EON IT Park',
    carpetAreaSqft: 2200,
    expectedPriceOrRentInr: 180000,
    furnishing: 'Warm Shell',
    contactName: 'Rohan Patil',
    contactPhone: '12345',
  });
  assert.equal(badPhone.ok, false);

  const badArea = validateOwnerListingSubmission({
    ownerRole: 'owner',
    transactionType: 'lease',
    assetType: 'office',
    locality: 'Kharadi',
    projectOrBuildingName: 'EON IT Park',
    carpetAreaSqft: 0,
    expectedPriceOrRentInr: 180000,
    furnishing: 'Warm Shell',
    contactName: 'Rohan Patil',
    contactPhone: '9876543210',
  });
  assert.equal(badArea.ok, false);

  const ok = validateOwnerListingSubmission({
    ownerRole: 'developer',
    transactionType: 'pre_leased',
    assetType: 'retail',
    locality: 'hinjawadi',
    projectOrBuildingName: 'Grand High Street',
    carpetAreaSqft: '1500',
    expectedPriceOrRentInr: '30000000',
    furnishing: 'Fully Furnished',
    contactName: 'Rohan Patil',
    contactPhone: '+91 98765 43210',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.locality, 'Hinjewadi');
    assert.equal(ok.data.contactPhone, '9876543210');
    assert.equal(ok.data.carpetAreaSqft, 1500);
    assert.equal(ok.data.effectivePsf, 20000);
  }
});

test('buildOwnerListingWhatsAppHandoff encodes structured summary to +91 97660 80099 and backend accepts owner_listing intent', () => {
  const validated = validateOwnerListingSubmission({
    ownerRole: 'owner',
    transactionType: 'lease',
    assetType: 'office',
    locality: 'Kharadi',
    projectOrBuildingName: 'Gera Imperium Alpha',
    carpetAreaSqft: 2000,
    expectedPriceOrRentInr: 180000,
    furnishing: 'Warm Shell',
    contactName: 'Anil Deshmukh',
    contactPhone: '9876543210',
  });
  assert.equal(validated.ok, true);
  if (!validated.ok) return;

  const url = buildOwnerListingWhatsAppHandoff(validated.data, { tlcTag: 'TLC-TAG-AB12' });
  assert.ok(url.startsWith('https://wa.me/919766080099?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('TLC-TAG-AB12'));
  assert.ok(decoded.includes('Gera Imperium Alpha, Kharadi, Pune'));
  assert.ok(decoded.includes('2,000 sq.ft'));
  assert.ok(decoded.includes('TLC Vault'));

  const backendCheck = validateLeadCapturePayload({
    requirementType: 'Lease',
    carpetAreaBand: '1,500–5,000',
    fitOut: 'Warm Shell',
    name: 'Anil Deshmukh',
    phone: '9876543210',
    intent: 'owner_listing',
  });
  assert.equal(backendCheck.ok, true);
  if (backendCheck.ok) {
    assert.equal(backendCheck.data.intent, 'owner_listing');
  }
});

test('ListPropertyScreen renders cleanly in Node SSR without window errors and shows TLC Vault Privacy badge', () => {
  const html = renderToStaticMarkup(React.createElement(ListPropertyScreen));
  assert.ok(html.includes('List Your Commercial Property in Pune'));
  assert.ok(html.includes('TLC Vault Privacy Guarantee'));
  assert.ok(html.includes('Property Owner'));
  assert.ok(html.includes('Developer'));
});
