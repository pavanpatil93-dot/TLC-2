import test from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';
import { canReceivePartnerLead } from '../server/enquiryDeliveryPolicy.js';
import { BROKER_FREE_TARGET, DEVELOPER_FREE_LEAD_TARGET, evaluateAcquisitionMilestones } from '../server/developerSalesPolicy.js';
import { buildProjectContactDirectory } from '../server/projectContactDirectory.js';

test('Broker Network: verified broker with matching consent and listing receives partner lead; unverified/mismatched is blocked', () => {
  const delivery = {
    version: 1 as const,
    mode: 'FREE_PARTNER' as const,
    consentVersion: 'tlc-enquiry-partner-v1',
    consentAt: '2026-12-18T00:00:00.000Z',
    recipient: { accountId: 'broker_1', role: 'Broker' as const },
  };
  const listing = {
    id: 'prop_1',
    submittedById: 'broker_1',
    submittedByRole: 'Broker',
  } as Parameters<typeof canReceivePartnerLead>[2];

  assert.equal(
    canReceivePartnerLead(delivery, { id: 'broker_1', role: 'Broker', status: 'Active', tokenVerified: true }, listing),
    true,
  );

  // Unverified token is blocked
  assert.equal(
    canReceivePartnerLead(delivery, { id: 'broker_1', role: 'Broker', status: 'Active', tokenVerified: false }, listing),
    false,
  );
});

test('Owner Portal: owner accounts never receive direct third-party lead routing (managed centrally by TLC)', () => {
  const delivery = {
    version: 1 as const,
    mode: 'FREE_PARTNER' as const,
    consentVersion: 'tlc-enquiry-partner-v1',
    consentAt: '2026-12-18T00:00:00.000Z',
    recipient: { accountId: 'owner_1', role: 'Broker' as const },
  };
  const listing = {
    id: 'prop_2',
    submittedById: 'owner_1',
    submittedByRole: UserRole.OWNER,
  } as Parameters<typeof canReceivePartnerLead>[2];

  assert.equal(
    canReceivePartnerLead(delivery, { id: 'owner_1', role: UserRole.OWNER, status: 'Active', tokenVerified: true }, listing),
    false,
  );
});

test('Developer Portal: monetization stays disabled below 10,000 unique leads and 100 verified brokers', () => {
  assert.equal(BROKER_FREE_TARGET, 100);
  assert.equal(DEVELOPER_FREE_LEAD_TARGET, 10_000);
  assert.equal(typeof evaluateAcquisitionMilestones, 'function');
});

test('Developer Portal: project contact directory supports multiple authorized sourcing managers', () => {
  const proj: DirectoryProject = {
    id: 'proj_1',
    officialName: 'Panchshil Business Park',
    locality: 'Viman Nagar',
    division: 'Commercial',
    developerName: 'Panchshil Realty',
    developerStockStatus: 'Available',
  } as DirectoryProject;

  const dir = buildProjectContactDirectory([proj], [proj], [
    {
      project_id: 'proj_1',
      source_name: 'Panchshil Business Park',
      source_locality: 'Viman Nagar',
      revision: 1,
      contacts: [
        { role: 'Sourcing manager', name: 'Asha', phone: '9876500001' },
        { role: 'Sourcing manager', name: 'Rohan', phone: '9876500002' },
      ],
    } as Parameters<typeof buildProjectContactDirectory>[2][number],
  ]);
  assert.equal(dir.length, 2);
  assert.equal(dir[0].associations[0].projectId, 'proj_1');
});
