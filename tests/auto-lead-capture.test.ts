import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import {
  createLeadsRouter,
  generateTlcLeadTag,
  normalizeIndianMobile,
  projectLeadForRole,
  validateLeadCapturePayload,
  type CapturedLeadRecord,
} from '../server/leadsRoute.js';

test('generateTlcLeadTag generates TLC-TAG-XXXX hex tags', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i += 1) {
    const tag = generateTlcLeadTag();
    assert.match(tag, /^TLC-TAG-[A-F0-9]{4}$/);
    seen.add(tag);
  }
  assert.ok(seen.size > 1);
});

test('normalizeIndianMobile and validateLeadCapturePayload validate intake payloads', () => {
  assert.equal(normalizeIndianMobile('+91 98220-12345'), '9822012345');
  assert.equal(normalizeIndianMobile('12345'), '');
  assert.equal(normalizeIndianMobile('5551234567'), '');

  const valid = validateLeadCapturePayload({
    requirementType: 'Lease',
    carpetAreaBand: '1,500–5,000',
    fitOut: 'Furnished',
    clientName: 'Aarav Mehta',
    phone: '+91 9822012345',
    projectId: 'proj-1',
    projectName: 'Gera Imperium Alpha',
    microMarket: 'Kharadi',
    pageUrl: 'https://www.theleasingcompany.in/projects/gera-imperium-alpha',
    intent: 'whatsapp_enquiry',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.phone, '9822012345');
    assert.equal(valid.data.clientName, 'Aarav Mehta');
  }

  const badPhone = validateLeadCapturePayload({
    requirementType: 'Lease',
    carpetAreaBand: '1,500–5,000',
    fitOut: 'Furnished',
    clientName: 'Aarav Mehta',
    phone: '12345',
  });
  assert.equal(badPhone.ok, false);

  const badName = validateLeadCapturePayload({
    requirementType: 'Buy',
    carpetAreaBand: '5,000+ sq.ft',
    fitOut: 'Bare Shell',
    clientName: 'A',
    phone: '9822012345',
  });
  assert.equal(badName.ok, false);

  const badType = validateLeadCapturePayload({
    requirementType: 'RentResidential',
    carpetAreaBand: '< 500',
    fitOut: 'Warm Shell',
    clientName: 'Aarav Mehta',
    phone: '9822012345',
  });
  assert.equal(badType.ok, false);

  const badFitOut = validateLeadCapturePayload({
    requirementType: 'Pre-Leased',
    carpetAreaBand: '< 500',
    fitOut: 'Luxury',
    clientName: 'Aarav Mehta',
    phone: '9822012345',
  });
  assert.equal(badFitOut.ok, false);
});

test('projectLeadForRole exposes phone to internal desk and masks for developer_rep / broker', () => {
  const sample: CapturedLeadRecord = {
    id: 'lead-1',
    tlcTag: 'TLC-TAG-A1B2',
    projectId: 'proj-1',
    projectName: 'Gera Imperium Alpha',
    microMarket: 'Kharadi',
    pageUrl: 'https://www.theleasingcompany.in/projects/gera-imperium-alpha',
    requirementType: 'Lease',
    carpetAreaBand: '1,500–5,000',
    fitOut: 'Furnished',
    clientName: 'Rohan Kulkarni',
    phone: '9822012345',
    intent: 'whatsapp_enquiry',
    status: 'New',
    createdAt: '2026-12-25T10:00:00.000Z',
  };

  const superAdminView = projectLeadForRole(sample, UserRole.SUPER_ADMIN);
  assert.equal(superAdminView.phone, '9822012345');
  assert.equal(superAdminView.clientName, 'Rohan Kulkarni');
  assert.equal(superAdminView.tlcTag, 'TLC-TAG-A1B2');

  const devView = projectLeadForRole(sample, UserRole.DEVELOPER);
  assert.equal(devView.phone, undefined);
  assert.equal(devView.clientName, undefined);
  assert.equal(devView.tlcTag, 'TLC-TAG-A1B2');
  assert.equal(devView.requirementSummary, 'Lease · 1,500–5,000 · Furnished');

  const devRepView = projectLeadForRole(sample, 'developer_rep');
  assert.equal(devRepView.phone, undefined);
  assert.equal(devRepView.clientName, undefined);

  const brokerView = projectLeadForRole(sample, UserRole.BROKER);
  assert.equal(brokerView.phone, undefined);
  assert.equal(brokerView.clientName, undefined);
});

test('leadsRoute HTTP endpoints: public capture, role-masked list, and admin-only status patch', async () => {
  let activeRole: UserRole | null = null;
  const app = express();
  app.use(express.json());
  app.use(
    createLeadsRouter({
      pool: null,
      resolvePrincipal: async () => {
        if (!activeRole) return null;
        return {
          userId: 'u-1',
          email: 'desk@theleasingcompany.in',
          role: activeRole,
          status: 'Active',
        } as AuthenticatedPrincipal;
      },
    })
  );

  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Public POST /api/leads/capture requires no auth
    const captureRes = await fetch(`${baseUrl}/api/leads/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requirementType: 'Lease',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Warm Shell',
        clientName: 'Vikram Joshi',
        phone: '9822098765',
        projectId: 'proj-kharadi-1',
        projectName: 'EON Free Zone',
        microMarket: 'Kharadi',
        intent: 'site_visit',
      }),
    });
    assert.equal(captureRes.status, 201);
    const captured = (await captureRes.json()) as {
      ok: boolean;
      lead: { id: string; tlcTag: string };
    };
    assert.equal(captured.ok, true);
    assert.match(captured.lead.tlcTag, /^TLC-TAG-[A-F0-9]{4}$/);

    // 2. Unauthenticated GET /api/leads -> 401
    const unauthList = await fetch(`${baseUrl}/api/leads`);
    assert.equal(unauthList.status, 401);

    // 3. SUPER_ADMIN GET /api/leads -> sees raw phone & clientName
    activeRole = UserRole.SUPER_ADMIN;
    const adminList = await fetch(`${baseUrl}/api/leads`);
    assert.equal(adminList.status, 200);
    const adminJson = (await adminList.json()) as { leads: CapturedLeadRecord[] };
    assert.equal(adminJson.leads.length, 1);
    assert.equal(adminJson.leads[0].phone, '9822098765');
    assert.equal(adminJson.leads[0].clientName, 'Vikram Joshi');

    // 4. DEVELOPER & BROKER GET /api/leads -> phone & clientName omitted
    for (const maskedRole of [UserRole.DEVELOPER, UserRole.BROKER]) {
      activeRole = maskedRole;
      const maskedRes = await fetch(`${baseUrl}/api/leads`);
      assert.equal(maskedRes.status, 200);
      const maskedJson = (await maskedRes.json()) as { leads: Record<string, unknown>[] };
      assert.equal(maskedJson.leads.length, 1);
      assert.equal(maskedJson.leads[0].phone, undefined);
      assert.equal(maskedJson.leads[0].clientName, undefined);
      assert.equal(maskedJson.leads[0].tlcTag, captured.lead.tlcTag);
      assert.equal(
        maskedJson.leads[0].requirementSummary,
        'Lease · 1,500–5,000 · Warm Shell'
      );
    }

    // 5. PATCH /api/admin/leads/:id/status -> 403 for BROKER, 200 for SUPER_ADMIN
    activeRole = UserRole.BROKER;
    const forbiddenPatch = await fetch(
      `${baseUrl}/api/admin/leads/${captured.lead.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Options Sent' }),
      }
    );
    assert.equal(forbiddenPatch.status, 403);

    activeRole = UserRole.SUPER_ADMIN;
    const okPatch = await fetch(
      `${baseUrl}/api/admin/leads/${captured.lead.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Options Sent' }),
      }
    );
    assert.equal(okPatch.status, 200);
    const patchedJson = (await okPatch.json()) as {
      ok: boolean;
      id: string;
      status: string;
    };
    assert.equal(patchedJson.ok, true);
    assert.equal(patchedJson.id, captured.lead.id);
    assert.equal(patchedJson.status, 'Options Sent');
  } finally {
    server.close();
  }
});
