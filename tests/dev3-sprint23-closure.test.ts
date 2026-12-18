import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { registerOwnerListingsRoute } from '../server/ownerListingsRoute.js';
import { UserRole, type PropertyItem } from '../src/types/tlc.js';

test('Owner listings HTTP route enforces 401/403 and returns only authenticated owner commercial properties', async () => {
  let currentPrincipal: { id: string; role: UserRole; status: 'Active' | 'Suspended'; tokenVerified: boolean } | null = null;
  const app = express();
  app.use((req, _res, next) => {
    (req as express.Request & { principal?: typeof currentPrincipal }).principal = currentPrincipal ?? undefined;
    next();
  });

  const sample: PropertyItem[] = [
    {
      id: 'p_own_1',
      propertyCode: 'TLC-801',
      submittedById: 'owner_1',
      submittedByRole: UserRole.OWNER,
      portfolio: 'Commercial',
      tab: 'Off Lease',
      projectName: 'Solitaire',
      location: 'Baner',
    } as PropertyItem,
    {
      id: 'p_other',
      propertyCode: 'TLC-802',
      submittedById: 'owner_2',
      submittedByRole: UserRole.OWNER,
      portfolio: 'Commercial',
      tab: 'Off Lease',
      projectName: 'Other',
      location: 'Kharadi',
    } as PropertyItem,
  ];

  registerOwnerListingsRoute(app, {
    async listOwnerProperties(ownerId: string) {
      return sample.filter((p) => p.submittedById === ownerId);
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const unauth = await fetch(`${baseUrl}/api/owner/listings`);
    assert.equal(unauth.status, 401);

    currentPrincipal = { id: 'broker_1', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const wrongRole = await fetch(`${baseUrl}/api/owner/listings`);
    assert.equal(wrongRole.status, 403);

    currentPrincipal = { id: 'owner_1', role: UserRole.OWNER, status: 'Active', tokenVerified: true };
    const ok = await fetch(`${baseUrl}/api/owner/listings`);
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { count: number; items: Array<{ id: string }> };
    assert.equal(body.count, 1);
    assert.equal(body.items[0].id, 'p_own_1');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
