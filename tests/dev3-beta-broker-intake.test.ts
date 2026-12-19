import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import { createBetaFeedbackRouter, createInMemoryBetaFeedbackStore } from '../server/betaFeedbackRoute.js';
import { createInMemorySourcingIntakeStore, createSourcingIntakeRouter } from '../server/sourcingIntakeRoute.js';
import {
  createAuditTimelineEvent,
  formatIstTimestampTooltip,
  formatPostedAgeIst,
  getAttributionDisplay,
} from '../src/utils/attributionTimeline.js';

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('P0.1: Beta Feedback API enforces auth, role isolation, validation, and admin acknowledgment', async () => {
  const store = createInMemoryBetaFeedbackStore();
  let principal: { userId: string; role: UserRole; status: string; tokenVerified: boolean } | null = null;

  const app = express();
  app.use(express.json());
  app.use('/api/beta/feedback', createBetaFeedbackRouter({ store, getPrincipal: () => principal }));

  await withServer(app, async (base) => {
    // 1. Unauthenticated denied
    const unauth = await fetch(`${base}/api/beta/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Bug', screen: 'My Listings', description: 'Filter button misaligned' }),
    });
    assert.equal(unauth.status, 401);

    // 2. Broker submits valid feedback
    principal = { userId: 'brk-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const invalid = await fetch(`${base}/api/beta/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Bug', screen: 'My Listings', description: 'hi' }),
    });
    assert.equal(invalid.status, 400);

    const created = await fetch(`${base}/api/beta/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'UX / Mobile', screen: 'My Listings', description: 'Mobile filter wraps nicely' }),
    });
    assert.equal(created.status, 201);
    const createdJson = (await created.json()) as { data: { feedback: { id: string; actorId: string } } };
    assert.equal(createdJson.data.feedback.actorId, 'brk-1');

    // 3. Another broker cannot see brk-1 feedback or acknowledge it
    principal = { userId: 'brk-2', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const listOther = await fetch(`${base}/api/beta/feedback`);
    const listOtherJson = (await listOther.json()) as { data: { items: unknown[] } };
    assert.equal(listOtherJson.data.items.length, 0);

    const nonAdminAck = await fetch(`${base}/api/beta/feedback/${createdJson.data.feedback.id}/ack`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Acknowledged' }),
    });
    assert.equal(nonAdminAck.status, 403);

    // 4. Admin sees all and acknowledges
    principal = { userId: 'adm-1', role: UserRole.SUPER_ADMIN, status: 'Active', tokenVerified: true };
    const listAdmin = await fetch(`${base}/api/beta/feedback`);
    const listAdminJson = (await listAdmin.json()) as { data: { items: unknown[] } };
    assert.equal(listAdminJson.data.items.length, 1);

    const ackRes = await fetch(`${base}/api/beta/feedback/${createdJson.data.feedback.id}/ack`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Resolved', adminNote: 'Fixed in beta build' }),
    });
    assert.equal(ackRes.status, 200);
  });
});

test('P0.2: IST posted age, midnight IST boundary, future skew guard, and verified/consented attribution', () => {
  // 10 min ago
  const now = new Date('2026-12-19T06:30:00Z'); // 12:00 PM IST
  assert.equal(formatPostedAgeIst('2026-12-19T06:20:00Z', now), '10 min ago');
  // 22 hours ago on same IST day (00:05 IST -> 22:05 IST)
  const lateIst = new Date('2026-12-19T16:35:00Z'); // 22:05 IST
  assert.equal(formatPostedAgeIst('2026-12-18T18:35:00Z', lateIst), '22 hours ago');
  // Midnight IST boundary: 2026-12-18T18:29:00Z is 23:59 IST on Dec 18; 18:31Z is 00:01 IST on Dec 19
  const justAfterMidnightIst = new Date('2026-12-18T18:31:00Z');
  assert.equal(formatPostedAgeIst('2026-12-18T18:29:00Z', justAfterMidnightIst), 'Posted yesterday');
  // Missing / future skew -> Date unavailable (never negative)
  assert.equal(formatPostedAgeIst(null, now), 'Date unavailable');
  assert.equal(formatPostedAgeIst('2026-12-20T00:00:00Z', now), 'Date unavailable');
  assert.match(formatIstTimestampTooltip('2026-12-19T06:20:00Z'), /IST$/);

  // Attribution never leaks unconsented name, never fakes verified, never uses updatedAt as firstPublishedAt
  const attr = getAttributionDisplay({
    submittedByName: 'Rohan Broker',
    submittedByOrganization: 'Pune Realty',
    submitterVerified: false,
    consentToDisplayAttribution: true,
    firstPublishedAt: null,
    createdAt: null,
    updatedAt: '2026-12-19T06:20:00Z',
  }, now);
  assert.equal(attr.isVerified, false);
  assert.equal(attr.postedAgeLabel, 'Date unavailable');

  const evt = createAuditTimelineEvent({
    action: 'Published',
    actorId: 'adm-1',
    actorRole: UserRole.SUPER_ADMIN,
    status: 'Approved',
  });
  assert.equal(evt.action, 'Published');
});

test('P0.3: Shareable Sourcing Intake supports Project/Property/Land, revocable tokens, sold-out TLC guard, and admin review', async () => {
  const store = createInMemorySourcingIntakeStore();
  let principal: { userId: string; role: UserRole; status: string; tokenVerified: boolean } | null = {
    userId: 'brk-1',
    role: UserRole.BROKER,
    status: 'Active',
    tokenVerified: true,
  };

  const app = express();
  app.use(express.json());
  app.use('/api/intake', createSourcingIntakeRouter({ store, getPrincipal: () => principal }));

  await withServer(app, async (base) => {
    // 1. Create scoped invitation
    const invRes = await fetch(`${base}/api/intake/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intakeScope: 'Land', label: 'Hinjewadi Landowner', expiresInHours: 24 }),
    });
    assert.equal(invRes.status, 201);
    const invJson = (await invRes.json()) as { data: { invitation: { id: string }; inviteToken: string } };
    const token = invJson.data.inviteToken;

    // 2. Validate token as external user
    principal = null;
    const valRes = await fetch(`${base}/api/intake/validate?token=${encodeURIComponent(token)}`);
    assert.equal(valRes.status, 200);

    // 3. Scope mismatch rejected (Land token cannot submit Commercial Project)
    const scopeMismatch = await fetch(`${base}/api/intake/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteToken: token,
        intakeType: 'Commercial Project',
        title: 'Wrong Scope Tower',
        locality: 'Baner',
        payload: {},
      }),
    });
    assert.equal(scopeMismatch.status, 403);

    // 4. Valid Land submission via invite token
    const landSub = await fetch(`${base}/api/intake/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteToken: token,
        intakeType: 'Land',
        title: 'Hinjewadi Phase 2 Corner Plot',
        locality: 'Hinjewadi',
        payload: { areaValue: 2.5, areaUnit: 'Acres', priceOrPor: 'POR' },
      }),
    });
    assert.equal(landSub.status, 201);
    const landJson = (await landSub.json()) as { data: { submission: { id: string; status: string; auditTimeline: unknown[] } } };
    assert.equal(landJson.data.submission.status, 'Submitted');
    assert.equal(landJson.data.submission.auditTimeline.length, 2);

    // 5. Revoke invitation -> 410 Gone
    principal = { userId: 'brk-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const revRes = await fetch(`${base}/api/intake/invitations/${invJson.data.invitation.id}/revoke`, { method: 'POST' });
    assert.equal(revRes.status, 200);

    principal = null;
    const valRevoked = await fetch(`${base}/api/intake/validate?token=${encodeURIComponent(token)}`);
    assert.equal(valRevoked.status, 410);

    // 6. Sold-out Commercial Project cannot assign Sourcing manager
    principal = { userId: 'dev-1', role: UserRole.DEVELOPER, status: 'Active', tokenVerified: true };
    const soldOutRes = await fetch(`${base}/api/intake/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intakeType: 'Commercial Project',
        title: 'Baner Sold Out Plaza',
        locality: 'Baner',
        payload: { saleOrLeaseStatus: 'Sold Out', pocs: [{ name: 'X', role: 'Sourcing manager' }] },
      }),
    });
    assert.equal(soldOutRes.status, 409);

    // 7. Non-admin cannot review; Admin approves with reason and appends auditTimeline
    const nonAdminReview = await fetch(`${base}/api/intake/submissions/${landJson.data.submission.id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved', reason: 'Try self approve' }),
    });
    assert.equal(nonAdminReview.status, 403);

    principal = { userId: 'adm-1', role: UserRole.SUPER_ADMIN, status: 'Active', tokenVerified: true };
    const adminReview = await fetch(`${base}/api/intake/submissions/${landJson.data.submission.id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved', reason: 'Verified land area and zoning docs' }),
    });
    assert.equal(adminReview.status, 200);
    const reviewJson = (await adminReview.json()) as { data: { submission: { status: string; auditTimeline: unknown[] } } };
    assert.equal(reviewJson.data.submission.status, 'Approved');
    assert.equal(reviewJson.data.submission.auditTimeline.length, 3);
  });
});
