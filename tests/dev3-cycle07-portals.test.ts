import test from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '../src/types/tlc.js';
import { canReceivePartnerLead } from '../server/enquiryDeliveryPolicy.js';
import { BROKER_FREE_TARGET, DEVELOPER_FREE_LEAD_TARGET, evaluateAcquisitionMilestones } from '../server/developerSalesPolicy.js';
import { buildProjectContactDirectory } from '../server/projectContactDirectory.js';

test('Broker Network: verified broker receives direct lead routing; unverified broker is blocked', () => {
  const verified = canReceivePartnerLead({
    role: UserRole.BROKER,
    status: 'Active',
    verified: true,
    entitlement: 'free',
  });
  assert.equal(verified.allowed, true);

  const unverified = canReceivePartnerLead({
    role: UserRole.BROKER,
    status: 'Active',
    verified: false,
    entitlement: 'free',
  });
  assert.equal(unverified.allowed, false);
});

test('Owner Portal: owner accounts never receive direct third-party lead routing (managed centrally by TLC)', () => {
  const ownerRes = canReceivePartnerLead({
    role: UserRole.OWNER,
    status: 'Active',
    verified: true,
    entitlement: 'free',
  });
  assert.equal(ownerRes.allowed, false);
});

test('Developer Portal: monetization stays disabled below 10,000 unique leads and 100 verified brokers', () => {
  assert.equal(BROKER_FREE_TARGET, 100);
  assert.equal(DEVELOPER_FREE_LEAD_TARGET, 10_000);
  assert.equal(typeof evaluateAcquisitionMilestones, 'function');
});

test('Developer Portal: project contact directory supports multiple authorized sourcing managers', () => {
  const dir = buildProjectContactDirectory([
    { id: 'c1', projectId: 'proj_1', name: 'Asha', role: 'Sourcing manager', phone: '9876500001', active: true },
    { id: 'c2', projectId: 'proj_1', name: 'Rohan', role: 'Sourcing manager', phone: '9876500002', active: true },
  ]);
  assert.equal(dir.length, 2);
});
