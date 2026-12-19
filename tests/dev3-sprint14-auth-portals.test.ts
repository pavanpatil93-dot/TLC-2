import test from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '../src/types/tlc.js';
import { canManageBrokerageLedger } from '../server/brokerageLedgerRoute.js';
import { buildWhatsAppUrl, formatShortlistForWhatsApp } from '../src/utils/whatsapp.js';

test('Brokerage ledger RBAC denies inactive, unverified, and non-commercial-staff roles', () => {
  assert.equal(canManageBrokerageLedger(null), false);
  assert.equal(canManageBrokerageLedger({role:UserRole.ADMIN}),false);
  assert.equal(canManageBrokerageLedger({role:UserRole.ADMIN,status: 'Active',tokenVerified:true}),false);
  assert.equal(canManageBrokerageLedger({ userId: 'u1', role: UserRole.ADMIN, status: 'Suspended', tokenVerified: true }), false);
  assert.equal(canManageBrokerageLedger({ userId: 'u1', role: UserRole.ADMIN, status: 'Active', tokenVerified: false }), false);
  assert.equal(canManageBrokerageLedger({ userId: 'u1', role: UserRole.RESIDENTIAL_MANAGER, status: 'Active', tokenVerified: true }), false);
  assert.equal(canManageBrokerageLedger({ userId: 'u1', role: UserRole.COMMERCIAL_MANAGER, status: 'Active', tokenVerified: true }), true);
});

test('WhatsApp shortlist sharing omits phone when privacy-restricted', () => {
  const msg = formatShortlistForWhatsApp([]);
  const urlNoPhone = buildWhatsAppUrl(msg);
  assert.ok(urlNoPhone.startsWith('https://wa.me/?text='));
  const urlWithPhone = buildWhatsAppUrl(msg, '919876543210');
  assert.ok(urlWithPhone.startsWith('https://wa.me/919876543210?text='));
});
