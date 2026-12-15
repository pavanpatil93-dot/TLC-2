import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCrmDuplicateCandidates, normalizeCrmMobile, normalizeCrmEmail, type CrmDuplicateInput } from '../server/crmDuplicateCandidates';

const record = (recordKey: string, extra: Partial<CrmDuplicateInput> = {}): CrmDuplicateInput => ({ recordKey, segment: 'Commercial', ...extra });

test('trusted account links different requirements without identifying them as duplicate source records', () => {
  const result = findCrmDuplicateCandidates([record('lead:1', { trustedAccountId: 'account-a', sourceEnquiryId: 'ENQ-1' }), record('lead:2', { trustedAccountId: 'account-a', sourceEnquiryId: 'ENQ-2' })]);
  assert.deepEqual(result, [{ recordKeys: ['lead:1', 'lead:2'], evidence: ['same-account'], disposition: 'account-link-review' }]);
});
test('exact source reference produces source review even without contact fields', () => {
  assert.deepEqual(findCrmDuplicateCandidates([record('lead:1', { sourceEnquiryId: 'ENQ-1' }), record('enquiry:1', { sourceEnquiryId: 'ENQ-1' })]), [{ recordKeys: ['enquiry:1', 'lead:1'], evidence: ['same-source'], disposition: 'source-review' }]);
});
test('public and referral identifiers never act as client account evidence', () => {
  for (const id of ['PUBLIC-WEB', ' public_web ', 'REF:broker-a', 'ref:broker-a', 'REF', 'GUEST', 'UNKNOWN']) {
    assert.deepEqual(findCrmDuplicateCandidates([record('a', { trustedAccountId: id }), record('b', { trustedAccountId: id })]), []);
  }
});
test('Indian mobile formats normalize without accepting malformed numbers or extensions', () => {
  for (const value of ['9876543210', '+91 98765 43210', '919876543210', '09876543210']) assert.equal(normalizeCrmMobile(value), '9876543210');
  for (const value of ['+1 9876543210', '1234567890', '9876543210 ext 9', '+9876543210', '98***43210', '', undefined]) assert.equal(normalizeCrmMobile(value), undefined);
});
test('email comparison is normalized but never removes plus tags or dots', () => {
  assert.equal(normalizeCrmEmail(' User.Name+tag@Example.COM '), 'user.name+tag@example.com');
  assert.equal(normalizeCrmEmail('bad@@example.com'), undefined);
  assert.deepEqual(findCrmDuplicateCandidates([record('a', { email: 'user+one@example.com' }), record('b', { email: 'user@example.com' })]), []);
});
test('contact matches remain review-only, with no raw contacts in output', () => {
  const result = findCrmDuplicateCandidates([record('a', { phone: '+91 98765 43210', email: 'A@example.com' }), record('b', { phone: '9876543210', email: 'a@example.com' })]);
  assert.deepEqual(result, [{ recordKeys: ['a', 'b'], evidence: ['phone-match', 'email-match'], disposition: 'contact-review' }]);
  assert.doesNotMatch(JSON.stringify(result), /9876543210|example\.com/);
});
test('conflicting trusted accounts override shared contact or source evidence', () => {
  const result = findCrmDuplicateCandidates([record('a', { trustedAccountId: 'account-a', sourceEnquiryId: 'ENQ-1', phone: '9876543210' }), record('b', { trustedAccountId: 'account-b', sourceEnquiryId: 'ENQ-1', phone: '9876543210' })]);
  assert.deepEqual(result, [{ recordKeys: ['a', 'b'], evidence: ['same-source', 'phone-match'], disposition: 'identity-conflict' }]);
});
test('contact evidence does not transitively link unrelated record pairs', () => {
  const result = findCrmDuplicateCandidates([record('a', { phone: '9876543210' }), record('b', { phone: '9876543210', email: 'x@example.com' }), record('c', { email: 'x@example.com' })]);
  assert.deepEqual(result.map(x => x.recordKeys), [['a', 'b'], ['b', 'c']]);
});
test('residential and unknown scope records are excluded', () => {
  assert.deepEqual(findCrmDuplicateCandidates([record('a', { phone: '9876543210' }), record('b', { phone: '9876543210', segment: 'Residential' }), record('c', { phone: '9876543210', segment: 'Unknown' })]), []);
});
test('duplicate or blank record keys fail closed', () => {
  assert.throws(() => findCrmDuplicateCandidates([record('a'), record('a')]), /distinct/);
  assert.throws(() => findCrmDuplicateCandidates([record(' ')]), /non-empty/);
});
test('review is deterministic and preserves distinct records, requirements and activity history', () => {
  const a = Object.freeze({ ...record('a', { trustedAccountId: 'account-a' }), requirement: 'Office', activities: Object.freeze([{ id: 'act-a' }]) });
  const b = Object.freeze({ ...record('b', { trustedAccountId: 'account-a' }), requirement: 'Showroom', activities: Object.freeze([{ id: 'act-b' }]) });
  const records = Object.freeze([a, b]);
  const snapshot = JSON.stringify(records);
  assert.deepEqual(findCrmDuplicateCandidates(records), findCrmDuplicateCandidates([b, a]));
  assert.equal(JSON.stringify(records), snapshot);
});
test('oversized shared-contact buckets fail closed instead of generating unbounded candidates', () => {
  assert.throws(() => findCrmDuplicateCandidates(Array.from({ length: 450 }, (_, i) => record('lead:' + i, { phone: '9876543210' }))), /comparison limit/);
});
