import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateAcquisitionMilestones } from '../server/developerSalesPolicy.ts';

const broker = (id: string, verified = true) => ({ canonicalBrokerId: id, verified });
const lead = (key: string) => ({
  canonicalLeadKey: key, scopeId: 'approved-scope-fixture',
  genuineVerified: true, commercialProjectVerified: true, tlcAttributionVerified: true,
});
const base = {
  brokerPopulationComplete: true, brokers: [],
  approvedLeadScopeId: 'approved-scope-fixture',
  leadPopulationComplete: true, leads: [],
};

test('empty reconciled populations remain free', () => {
  const r = evaluateAcquisitionMilestones(base);
  assert.deepEqual(r.brokers, {count: 0, target: 100, remaining: 100, state: 'Free acquisition', chargingEnabled: false});
  assert.equal(r.developerLeads.remaining, 10000);
});
test('duplicate broker identities, unverified and invalid IDs do not count', () => {
  const r = evaluateAcquisitionMilestones({...base, brokers: [broker('a'), broker('a'), broker('b', false), broker(' ')]});
  assert.equal(r.brokers.count, 1);
});
test('duplicate leads, wrong scope and missing qualification do not count', () => {
  const r = evaluateAcquisitionMilestones({...base, leads: [
    lead('a'), lead('a'), {...lead('b'), scopeId: 'other'},
    {...lead('c'), genuineVerified: false},
    {...lead('d'), commercialProjectVerified: false},
    {...lead('e'), tlcAttributionVerified: false}, lead(''),
  ]});
  assert.equal(r.developerLeads.count, 1);
});
test('missing scope prevents reporting a lead count', () => {
  const r = evaluateAcquisitionMilestones({...base, approvedLeadScopeId: null, leads: [lead('a')]});
  assert.equal(r.developerLeads.count, null);
  assert.equal(r.developerLeads.state, 'Unverified');
});
test('incomplete populations are unknown, never zero', () => {
  const r = evaluateAcquisitionMilestones({...base, brokerPopulationComplete: false, leadPopulationComplete: false});
  assert.equal(r.brokers.count, null);
  assert.equal(r.developerLeads.remaining, null);
});
test('exact thresholds trigger review, never charges', () => {
  const r = evaluateAcquisitionMilestones({...base,
    brokers: Array.from({length: 100}, (_, i) => broker('b' + i)),
    leads: Array.from({length: 10000}, (_, i) => lead('l' + i)),
  });
  assert.equal(r.brokers.state, 'Approval review required');
  assert.equal(r.developerLeads.state, 'Approval review required');
  assert.equal(r.brokers.chargingEnabled, false);
  assert.equal(r.developerLeads.chargingEnabled, false);
  assert.equal(r.paidServicesEnabled, false);
});
test('above threshold never produces negative remaining or activates charges', () => {
  const r = evaluateAcquisitionMilestones({...base,
    brokers: Array.from({length: 101}, (_, i) => broker('b' + i)),
    leads: Array.from({length: 10001}, (_, i) => lead('l' + i)),
  });
  assert.equal(r.brokers.remaining, 0);
  assert.equal(r.developerLeads.remaining, 0);
  assert.equal(r.paidServicesEnabled, false);
});
