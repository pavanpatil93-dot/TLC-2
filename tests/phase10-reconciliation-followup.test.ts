import test from 'node:test';
import assert from 'node:assert/strict';
import { formatReconciliationMetric } from '../src/components/SuperAdminReconciliationCard';
import {
  canAccessEnquiryFollowUps,
  classifyFollowUpDueDate,
  getKolkataDateString,
} from '../src/components/EnquiryFollowUpPanel';
import { UserRole } from '../src/types/tlc';

test('formatReconciliationMetric renders numeric values and never silently displays 0 for missing fields', () => {
  assert.equal(formatReconciliationMetric(42), 42);
  assert.equal(formatReconciliationMetric(0), 0);
  assert.equal(formatReconciliationMetric(undefined), '—');
  assert.equal(formatReconciliationMetric(null), '—');
  assert.equal(formatReconciliationMetric(Number.NaN), '—');
});

test('getKolkataDateString uses Asia/Kolkata calendar date across UTC midnight boundaries', () => {
  // 18:35 UTC on Dec 18 is 00:05 IST on Dec 19
  const utcEvening = new Date('2026-12-18T18:35:00.000Z');
  assert.equal(getKolkataDateString(utcEvening), '2026-12-19');
});

test('classifyFollowUpDueDate classifies overdue, today, upcoming, and missing dates', () => {
  const today = '2026-12-19';
  assert.equal(classifyFollowUpDueDate('2026-12-18', today), 'overdue');
  assert.equal(classifyFollowUpDueDate('2026-12-19', today), 'today');
  assert.equal(classifyFollowUpDueDate('2026-12-20', today), 'upcoming');
  assert.equal(classifyFollowUpDueDate(undefined, today), 'none');
});

test('canAccessEnquiryFollowUps restricts access to active verified ADMIN and SUPER_ADMIN only', () => {
  assert.equal(canAccessEnquiryFollowUps(UserRole.ADMIN, true), true);
  assert.equal(canAccessEnquiryFollowUps(UserRole.SUPER_ADMIN, true), true);
  assert.equal(canAccessEnquiryFollowUps(UserRole.ADMIN, false), false);
  assert.equal(canAccessEnquiryFollowUps(UserRole.BROKER, true), false);
  assert.equal(canAccessEnquiryFollowUps(UserRole.CLIENT, true), false);
  assert.equal(canAccessEnquiryFollowUps(UserRole.OWNER, true), false);
});
