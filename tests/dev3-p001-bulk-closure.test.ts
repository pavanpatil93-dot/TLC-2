import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import {
  createInMemoryWhatsAppCommStore,
  createWhatsAppCommRouter,
} from '../server/whatsappCommRoute.js';
import { WHATSAPP_COMM_SCHEMA_SQL } from '../server/whatsappCommPostgres.js';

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

test('TLC-DEV03-P001: WhatsApp & Communication Hub persists Share Initiated events with broker isolation', async () => {
  assert.match(WHATSAPP_COMM_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS tlc_crm_communications/i);
  assert.match(WHATSAPP_COMM_SCHEMA_SQL, /delivery_state = 'Share Initiated'/);

  const store = createInMemoryWhatsAppCommStore();
  let principal: { userId: string; role: UserRole; status: string; tokenVerified: boolean } | null = null;

  const app = express();
  app.use(express.json());
  app.use('/api/crm/communications', createWhatsAppCommRouter({ store, getPrincipal: () => principal }));

  await withServer(app, async (base) => {
    // 1. Unauthenticated denied
    const unauth = await fetch(`${base}/api/crm/communications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType: 'Shortlist', summary: 'Share Initiated: 2 offices' }),
    });
    assert.equal(unauth.status, 401);

    // 2. Client role denied
    principal = { userId: 'cli-1', role: UserRole.CLIENT, status: 'Active', tokenVerified: true };
    const clientRes = await fetch(`${base}/api/crm/communications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType: 'Shortlist', summary: 'Share Initiated: 2 offices' }),
    });
    assert.equal(clientRes.status, 403);

    // 3. Broker 1 logs Share Initiated
    principal = { userId: 'brk-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const postRes = await fetch(`${base}/api/crm/communications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead-99',
        targetType: 'Site Visit',
        templateKey: 'site_visit_confirmation',
        summary: 'Share Initiated: Site Visit confirmation template',
      }),
    });
    assert.equal(postRes.status, 201);
    const postJson = (await postRes.json()) as { data: { event: { actorId: string; deliveryState: string } } };
    assert.equal(postJson.data.event.actorId, 'brk-1');
    assert.equal(postJson.data.event.deliveryState, 'Share Initiated');

    // 4. Broker 2 cannot see Broker 1's communication log
    principal = { userId: 'brk-2', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const listBrk2 = await fetch(`${base}/api/crm/communications?leadId=lead-99`);
    const brk2Json = (await listBrk2.json()) as { data: { items: unknown[] } };
    assert.equal(brk2Json.data.items.length, 0);

    // 5. Active Sales Executive sees all
    principal = { userId: 'sales-1', role: UserRole.SALES_EXECUTIVE, status: 'Active', tokenVerified: true };
    const listStaff = await fetch(`${base}/api/crm/communications?leadId=lead-99`);
    const staffJson = (await listStaff.json()) as { data: { items: unknown[] } };
    assert.equal(staffJson.data.items.length, 1);
  });
});
