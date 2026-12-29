import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyLeadSourceKind,
  resolveLeadRoutingDecision,
  TLC_ADMIN_RECIPIENT_LABEL,
  TLC_ADMIN_WHATSAPP_DIGITS,
} from '../server/leadRoutingPolicy.ts';

test('3-lane lead routing: Lane 1 broker listing routes to listing broker with mandatory admin copy', () => {
  assert.equal(classifyLeadSourceKind({ sourceType: 'broker' }), 'broker');
  const decision = resolveLeadRoutingDecision({
    sourceType: 'broker',
    listingBrokerPhone: '9876543210',
    listingBrokerName: 'Pune Elite Realty',
  });
  assert.equal(decision.lane, 'broker_with_admin_copy');
  assert.equal(decision.primaryRecipient, 'listing_broker');
  assert.equal(decision.whatsappDigits, '919876543210');
  assert.equal(decision.recipientLabel, 'Pune Elite Realty');
  assert.equal(decision.adminCopyLogged, true);
  assert.equal(decision.exposeOwnerDetails, false);

  // Falls back safely to TLC Admin if broker phone is missing/invalid
  const fallback = resolveLeadRoutingDecision({ sourceType: 'broker', listingBrokerPhone: '123' });
  assert.equal(fallback.whatsappDigits, TLC_ADMIN_WHATSAPP_DIGITS);
  assert.equal(fallback.primaryRecipient, 'tlc_admin');
  assert.equal(fallback.adminCopyLogged, true);
});

test('3-lane lead routing: Lane 2 owner listing strictly routes 100% to TLC Admin (Pawan) and never exposes owner PII', () => {
  assert.equal(classifyLeadSourceKind({ listingRole: 'owner' }), 'owner');
  const decision = resolveLeadRoutingDecision({
    sourceType: 'owner',
    listingBrokerPhone: '9876543210', // must be ignored on owner listings
  });
  assert.equal(decision.lane, 'tlc_admin_only');
  assert.equal(decision.sourceKind, 'owner');
  assert.equal(decision.primaryRecipient, 'tlc_admin');
  assert.equal(decision.whatsappDigits, TLC_ADMIN_WHATSAPP_DIGITS);
  assert.equal(decision.recipientLabel, TLC_ADMIN_RECIPIENT_LABEL);
  assert.equal(decision.adminCopyLogged, true);
  assert.equal(decision.exposeOwnerDetails, false);
});

test('3-lane lead routing: Lane 3 developer/builder project strictly routes to TLC Admin unless explicitly enabled', () => {
  const blocked = resolveLeadRoutingDecision({
    isProjectInquiry: true,
    sourceType: 'developer',
    developerSalespersonPhone: '9822001122',
  });
  assert.equal(blocked.lane, 'tlc_admin_only');
  assert.equal(blocked.sourceKind, 'developer_project');
  assert.equal(blocked.primaryRecipient, 'tlc_admin');
  assert.equal(blocked.whatsappDigits, TLC_ADMIN_WHATSAPP_DIGITS);
  assert.equal(blocked.bypassDeveloperBlocked, true);
  assert.equal(blocked.adminCopyLogged, true);

  // Explicit opt-in enables direct developer salesperson routing while still logging admin copy
  const enabled = resolveLeadRoutingDecision({
    isProjectInquiry: true,
    developerSalespersonPhone: '9822001122',
    explicitDeveloperDirectRoutingEnabled: true,
  });
  assert.equal(enabled.primaryRecipient, 'developer_salesperson');
  assert.equal(enabled.whatsappDigits, '919822001122');
  assert.equal(enabled.adminCopyLogged, true);
  assert.equal(enabled.bypassDeveloperBlocked, false);
});
