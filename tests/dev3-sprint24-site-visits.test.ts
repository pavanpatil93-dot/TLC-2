import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import type { BrokerageLedgerPrincipal } from '../server/brokerageLedgerRoute.js';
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

test('broker isolation, verified identities, invalid dates and unconfirmed storage', async () => {
  let principal: BrokerageLedgerPrincipal | null = { userId: 'broker_a', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
  const store = createInMemorySiteVisitStore();
  const app = express();
  app.use(express.json());
  app.use('/visits', createSiteVisitsRouter({ store, getPrincipal: () => principal }));
  app.use('/unavailable', createSiteVisitsRouter({ store: null, getPrincipal: () => principal }));
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as {port: number}).port;
  const body = { clientName: 'Fixture', propertyOrProject: 'Test Office', visitDateIst: '2026-12-20', visitTimeIst: '14:30', meetingLocation: 'Lobby', contactPerson: 'Fixture Contact' };
  const post = (data: Record<string, unknown>) => fetch(base + '/visits', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
  try {
    assert.equal((await post({...body, assignedTo:'broker_b'})).status, 403);
    assert.equal((await post({...body, visitDateIst:'2026-02-30'})).status, 400);
    assert.equal((await post({...body, visitTimeIst:'99:99'})).status, 400);
    const created = await post({...body, createdBy:'broker_b'});
    assert.equal(created.status, 201);
    const {visit} = await created.json() as {visit: SiteVisitRecord};
    assert.equal(visit.createdBy, 'broker_a');
    assert.equal(visit.assignedTo, 'broker_a');
    assert.equal((await (await fetch(base + '/visits')).json()).visits.length, 1);
    principal = {userId:'broker_b', role:UserRole.BROKER, status:'Active', tokenVerified:true};
    assert.deepEqual((await (await fetch(base + '/visits')).json()).visits, []);
    const edit = await fetch(base + '/visits/' + visit.id, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status:'Cancelled'})});
    assert.equal(edit.status, 404);
    assert.equal((await store.get(visit.id))?.status, 'Scheduled');
    principal = {userId:'broker_a', role:UserRole.BROKER, status:'Active'};
    assert.equal((await fetch(base + '/visits')).status, 403);
    principal = {userId:'broker_a', role:UserRole.BROKER, tokenVerified:true};
    assert.equal((await fetch(base + '/visits')).status, 403);
    principal = {role:UserRole.BROKER, status:'Active', tokenVerified:true};
    assert.equal((await fetch(base + '/visits')).status, 403);
    principal = {userId:'admin', role:UserRole.SUPER_ADMIN, status:'Active', tokenVerified:true};
    assert.equal((await (await fetch(base + '/visits')).json()).visits.length, 1);
    assert.equal((await fetch(base + '/unavailable')).status, 503);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
