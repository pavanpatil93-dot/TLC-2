import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRelativeLastPosted,
  isWaDumpVisible,
  buildWaEnquiryMessage,
  buildSourceCpConfirmUrl,
} from '../src/utils/waDumpSimple.js';

const NOW = Date.parse('2026-12-25T00:00:00.000Z');
const daysAgo = (d: number) => new Date(NOW - d * 24 * 60 * 60 * 1000).toISOString();

test('90-day visibility rule with high-ticket exception', () => {
  // Normal < 90d visible
  assert.equal(isWaDumpVisible({ isRental: true, amountInr: 75_000, lastPostedAt: daysAgo(45) }, NOW), true);
  // Normal > 90d hidden
  assert.equal(isWaDumpVisible({ isRental: true, amountInr: 75_000, lastPostedAt: daysAgo(95) }, NOW), false);
  assert.equal(isWaDumpVisible({ isRental: false, amountInr: 8_000_000, lastPostedAt: daysAgo(120) }, NOW), false);
  // High-ticket Lease >= 2L > 90d visible
  assert.equal(isWaDumpVisible({ isRental: true, amountInr: 200_000, lastPostedAt: daysAgo(120) }, NOW), true);
  // High-ticket Sale >= 2Cr > 90d visible
  assert.equal(isWaDumpVisible({ isRental: false, amountInr: 20_000_000, lastPostedAt: daysAgo(150) }, NOW), true);
});

test('formatRelativeLastPosted formats human-friendly relative times', () => {
  assert.equal(formatRelativeLastPosted(new Date(NOW - 10 * 60_000), NOW), '10 mins ago');
  assert.equal(formatRelativeLastPosted(daysAgo(1), NOW), 'Yesterday');
  assert.equal(formatRelativeLastPosted(daysAgo(3), NOW), '3 days ago');
});

test('enquiry message includes canonical URL, code, building, and price', () => {
  const msg = buildWaEnquiryMessage({
    canonicalUrl: 'https://www.theleasingcompany.in/property/lo101',
    propertyCode: 'LO101',
    projectName: 'Gera Imperium Alpha',
    priceLabel: '₹1.2L/mo',
  });
  assert.ok(msg.includes('https://www.theleasingcompany.in/property/lo101'));
  assert.ok(msg.includes('LO101'));
  assert.ok(msg.includes('Gera Imperium Alpha'));
  assert.ok(msg.includes('₹1.2L/mo'));

  const cpUrl = buildSourceCpConfirmUrl({
    phone: '+91 98765 43210',
    propertyCode: 'LO101',
    projectName: 'Gera Imperium Alpha',
    canonicalUrl: 'https://www.theleasingcompany.in/property/lo101',
  });
  assert.ok(cpUrl.startsWith('https://wa.me/919876543210?text='));
});
