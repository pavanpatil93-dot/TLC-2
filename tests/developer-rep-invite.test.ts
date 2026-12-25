import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVELOPER_REP_ROLE,
  DEVELOPER_REP_RESTRICTIONS,
  buildDeveloperRepInvitePath,
  buildDeveloperRepInviteWhatsAppUrl,
  buildLeadTagWhatsAppMessage,
  buildLeadTagWhatsAppUrl,
  canDeveloperRepEditProject,
  generateLeadTagId,
  getDeveloperContactForViewer,
  isDeveloperInviteValid,
} from '../src/utils/developerRepInvite.ts';

test('single-use 7-day invite token validation and burn', () => {
  const now = Date.parse('2026-12-25T05:00:00Z');
  const validInvite = {
    usedAt: null,
    expiresAt: '2027-01-01T05:00:00Z',
  };
  assert.equal(isDeveloperInviteValid(validInvite, now), true);

  // Burned token must be rejected
  assert.equal(isDeveloperInviteValid({ ...validInvite, usedAt: '2026-12-25T05:01:00Z' }, now), false);

  // Expired token must be rejected
  assert.equal(isDeveloperInviteValid({ usedAt: null, expiresAt: '2026-12-24T05:00:00Z' }, now), false);

  // Path and WhatsApp invite URL include token & project
  const path = buildDeveloperRepInvitePath('tok_abc123');
  assert.equal(path, '/invite/developer/tok_abc123');
  const waUrl = buildDeveloperRepInviteWhatsAppUrl({
    projectName: 'Gera Imperium Alpha',
    inviteUrl: `https://www.theleasingcompany.in${path}`,
    designation: 'Leasing Manager',
  });
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(waUrl).includes('Gera Imperium Alpha'));
  assert.ok(decodeURIComponent(waUrl).includes('Leasing Manager'));
  assert.ok(decodeURIComponent(waUrl).includes(path));
});

test('scoped edit permission: assigned allowed, other project blocked, destructive actions blocked', () => {
  const assigned = ['proj-101', 'proj-202'];
  assert.equal(canDeveloperRepEditProject(DEVELOPER_REP_ROLE, assigned, 'proj-101'), true);
  assert.equal(canDeveloperRepEditProject(DEVELOPER_REP_ROLE, assigned, 'proj-999'), false);
  assert.equal(canDeveloperRepEditProject('client', assigned, 'proj-101'), false);

  assert.equal(DEVELOPER_REP_RESTRICTIONS.canDeleteProject, false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.canChangeCanonicalSeoSlug, false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.canViewOtherBrokersOrOwnersPii, false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.canViewWaDumpSourceCp, false);
  assert.equal(DEVELOPER_REP_RESTRICTIONS.instantPublishBadge, 'Developer Direct');
});

test('contact visibility: public/client PII stripped, registered broker sees direct contact', () => {
  const rep = {
    name: 'Rahul Sharma',
    designation: 'Sourcing Manager',
    mobile: '+919822001122',
  };
  assert.equal(getDeveloperContactForViewer(null, rep), null);
  assert.equal(getDeveloperContactForViewer('public', rep), null);
  assert.equal(getDeveloperContactForViewer('client', rep), null);
  assert.equal(getDeveloperContactForViewer('investor', rep), null);

  assert.deepEqual(getDeveloperContactForViewer('broker', rep), rep);
  assert.deepEqual(getDeveloperContactForViewer('admin', rep), rep);
  assert.deepEqual(getDeveloperContactForViewer('super_admin', rep), rep);
});

test('lead-tag forwarding: TLC-TAG-XXXX format and exact WhatsApp message template', () => {
  const tagId = generateLeadTagId(42);
  assert.equal(tagId, 'TLC-TAG-0042');

  const msg = buildLeadTagWhatsAppMessage({
    tagId,
    projectName: 'Gera Imperium Alpha',
    clientName: 'Acme Corp',
    requirementSummary: '3,500 sq.ft Furnished Office',
    istTimestamp: '25 Dec 2026, 10:45 am',
  });
  assert.equal(
    msg,
    '[TLC OFFICIAL LEAD TAG] | Tag ID: TLC-TAG-0042 | Project: Gera Imperium Alpha | Client: Acme Corp | Req: 3,500 sq.ft Furnished Office | Channel Partner: The Leasing Company (RERA Registered) | Date/Time: 25 Dec 2026, 10:45 am — Please confirm lead registration.'
  );

  const url = buildLeadTagWhatsAppUrl({
    phone: '+91 98220 01122',
    tagId,
    projectName: 'Gera Imperium Alpha',
    clientName: 'Acme Corp',
    requirementSummary: '3,500 sq.ft Furnished Office',
    istTimestamp: '25 Dec 2026, 10:45 am',
  });
  assert.ok(url.startsWith('https://wa.me/919822001122?text='));
});
