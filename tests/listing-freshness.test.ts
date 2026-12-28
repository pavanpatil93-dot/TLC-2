import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOwnerReverifyWhatsAppUrl,
  evaluateListingFreshness,
  normalizeIndianPhoneForWhatsApp,
} from '../src/utils/listingFreshness.js';

function daysAgoIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

test('evaluateListingFreshness enforces exact 0/30/31/44/45/90 day boundaries', () => {
  const now = new Date('2026-12-28T12:00:00Z');

  for (const d of [0, 30]) {
    const res = evaluateListingFreshness({ updated_at: daysAgoIso(now, d) }, now);
    assert.equal(res.daysSinceUpdate, d);
    assert.equal(res.tier, 'fresh');
    assert.equal(res.showVerifiedBadge, true);
    assert.equal(res.badgeLabel, 'Verified Recently');
  }

  for (const d of [31, 44]) {
    const res = evaluateListingFreshness({ updated_at: daysAgoIso(now, d) }, now);
    assert.equal(res.daysSinceUpdate, d);
    assert.equal(res.tier, 'aging');
    assert.equal(res.showVerifiedBadge, false);
    assert.equal(res.badgeLabel, null);
  }

  for (const d of [45, 90]) {
    const res = evaluateListingFreshness({ updated_at: daysAgoIso(now, d) }, now);
    assert.equal(res.daysSinceUpdate, d);
    assert.equal(res.tier, 'stale');
    assert.equal(res.showVerifiedBadge, false);
    assert.equal(res.badgeLabel, null);
  }
});

test('evaluateListingFreshness falls back gracefully when timestamps are missing or malformed', () => {
  const now = new Date('2026-12-28T12:00:00Z');

  const missing = evaluateListingFreshness({}, now);
  assert.equal(missing.daysSinceUpdate, null);
  assert.equal(missing.tier, 'aging');
  assert.equal(missing.showVerifiedBadge, false);
  assert.equal(missing.badgeLabel, null);

  const malformed = evaluateListingFreshness({ updated_at: 'not-a-date', created_at: 'also-bad' }, now);
  assert.equal(malformed.daysSinceUpdate, null);
  assert.equal(malformed.tier, 'aging');
  assert.equal(malformed.showVerifiedBadge, false);

  const fallbackCreated = evaluateListingFreshness(
    { updated_at: 'invalid', created_at: daysAgoIso(now, 10) },
    now
  );
  assert.equal(fallbackCreated.tier, 'fresh');
  assert.equal(fallbackCreated.daysSinceUpdate, 10);
});

test('buildOwnerReverifyWhatsAppUrl normalizes phone numbers and returns null on invalid phones', () => {
  assert.equal(normalizeIndianPhoneForWhatsApp('+91 98765 43210'), '919876543210');
  assert.equal(normalizeIndianPhoneForWhatsApp('98765-43210'), '919876543210');
  assert.equal(normalizeIndianPhoneForWhatsApp('12345'), null);
  assert.equal(normalizeIndianPhoneForWhatsApp('5123456789'), null);

  assert.equal(buildOwnerReverifyWhatsAppUrl({ ownerPhone: 'invalid' }), null);
  assert.equal(buildOwnerReverifyWhatsAppUrl(null), null);

  const url = buildOwnerReverifyWhatsAppUrl({
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    carpetAreaSqFt: 2400,
    monthlyRent: 195000,
    ownerName: 'Mr. Kulkarni',
    ownerPhone: '+91 98765 43210',
  });
  assert.ok(url && url.startsWith('https://wa.me/919876543210?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('Mr. Kulkarni'));
  assert.ok(decoded.includes('Gera Imperium Alpha, Kharadi'));
  assert.ok(decoded.includes('2,400 sq.ft'));
  assert.ok(decoded.includes('AVAILABLE'));
  assert.ok(decoded.includes('LEASED / SOLD'));
});
