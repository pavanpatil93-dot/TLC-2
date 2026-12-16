import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterEnquiriesForPrincipal } from '../server/projections';
import type { AuthenticatedPrincipal } from '../server/roles';
import { UserRole, type PropertyEnquiry } from '../src/types/tlc';

const principal = (id: string, role: UserRole, status: AuthenticatedPrincipal['status'] = 'Active'): AuthenticatedPrincipal => ({
  id, role, status, email: 'synthetic@example.invalid', name: 'Synthetic',
  phone: '', division: 'All Businesses', authProvider: 'email', tokenVerified: true,
});
const enquiry = (id: string, requesterId: string, ownerAccountId: string): PropertyEnquiry => ({
  id, requesterId, ownerAccountId, requesterName: 'Synthetic client',
  requesterRole: UserRole.CLIENT, requesterPhone: '9000000000',
  requesterEmail: 'client@example.invalid', kind: 'Property Enquiry',
  projectName: 'Synthetic project', location: 'Kharadi', message: 'Office requirement',
  status: 'New', createdAt: '2026-12-15', updatedAt: '2026-12-15',
});
const records = [enquiry('a', 'client-a', 'owner-a'), enquiry('b', 'client-b', 'owner-b')];

test('read-only staff receive no third-party phone or email in serialized responses', () => {
  const result = filterEnquiriesForPrincipal(records, principal('reader', UserRole.READ_ONLY));
  assert.equal(result.length, 2);
  for (const item of JSON.parse(JSON.stringify(result))) {
    assert.equal('requesterPhone' in item, false);
    assert.equal('requesterEmail' in item, false);
  }
  assert.equal(records[0].requesterPhone, '9000000000');
});
test('read-only staff can retain their own contact fields only', () => {
  const result = filterEnquiriesForPrincipal(records, principal('client-a', UserRole.READ_ONLY));
  assert.equal(result[0].requesterPhone, records[0].requesterPhone);
  assert.equal(result[1].requesterPhone, undefined);
});
test('active admins and sales staff retain current access', () => {
  for (const role of [UserRole.ADMIN, UserRole.SALES_EXECUTIVE]) {
    assert.deepEqual(filterEnquiriesForPrincipal(records, principal('staff', role)), records);
  }
});
test('owners and developers see only associated enquiries with direct contacts removed', () => {
  for (const role of [UserRole.OWNER, UserRole.DEVELOPER]) {
    const result = filterEnquiriesForPrincipal(records, principal('owner-a', role));
    assert.deepEqual(result.map(x => x.id), ['a']);
    assert.equal(result[0].requesterPhone, undefined);
    assert.equal(result[0].requesterEmail, undefined);
  }
});
test('clients see only their own enquiries; unrelated brokers see none', () => {
  assert.deepEqual(filterEnquiriesForPrincipal(records, principal('client-a', UserRole.CLIENT)), [records[0]]);
  assert.deepEqual(filterEnquiriesForPrincipal(records, principal('broker', UserRole.BROKER)), []);
});
test('inactive principals see no records', () => {
  for (const status of ['Suspended', 'Pending Approval'] as const) {
    for (const role of [UserRole.ADMIN, UserRole.READ_ONLY, UserRole.CLIENT, UserRole.OWNER]) {
      assert.deepEqual(filterEnquiriesForPrincipal(records, principal('client-a', role, status)), []);
    }
  }
});
