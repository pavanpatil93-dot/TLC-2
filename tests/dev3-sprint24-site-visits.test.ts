import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import { createInMemorySiteVisitStore, createSiteVisitsRouter, type SiteVisitRecord } from '../server/siteVisitsRoute.js';

test('Site Visits API enforces RBAC, creates IST-scheduled visits, and transitions all 6 statuses', async () => {
  let principal: { userId: string; role: UserRole; status: string; tokenVerified: boolean } | null = null;
  const app = express();
  app.use(express.json());
  const store = createInMemorySiteVisitStore();
  app.use('/api/crm/site-visits', createSiteVisitsRouter({ store, getPrincipal: () => principal }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const unauth = await fetch(`${baseUrl}/api/crm/site-visits`);
    assert.equal(unauth.status, 401);

    principal = { userId: 'client_1', role: UserRole.CLIENT, status: 'Active', tokenVerified: true };
    const forbidden = await fetch(`${baseUrl}/api/crm/site-visits`);
    assert.equal(forbidden.status, 403);

    principal = { userId: 'broker_1', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const createRes = await fetch(`${baseUrl}/api/crm/site-visits`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead_sv_1',
        clientName: 'Apex Logistics',
        propertyOrProject: 'Panchshil Business Park · Unit 402',
        visitDateIst: '2026-12-20',
        visitTimeIst: '11:30 AM IST',
        meetingLocation: 'Main Lobby Reception',
        contactPerson: 'Rahul Deshmukh',
        instructions: 'Bring floor plan',
      }),
    });
    assert.equal(createRes.status, 201);
    const { visit } = (await createRes.json()) as { visit: SiteVisitRecord };
    assert.equal(visit.status, 'Scheduled');

    for (const status of ['Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'No Show']) {
      const patchRes = await fetch(`${baseUrl}/api/crm/site-visits/${visit.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      assert.equal(patchRes.status, 200);
      const patched = (await patchRes.json()) as { visit: SiteVisitRecord };
      assert.equal(patched.visit.status, status);
    }

    const badPatch = await fetch(`${baseUrl}/api/crm/site-visits/${visit.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'InvalidStatus' }),
    });
    assert.equal(badPatch.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
