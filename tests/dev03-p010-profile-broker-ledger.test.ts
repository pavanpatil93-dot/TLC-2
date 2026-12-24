import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type BrokerageLedgerPrincipal,
  type PersistentDealRecord,
} from '../server/brokerageLedgerRoute.js';
import { canAccessRoute } from '../src/utils/permissions.js';
import { UserRole, type AccountStatus } from '../src/types/tlc.js';
import type { UserProfileRecord } from '../server/db.js';

function startAuthFixtureServer() {
  const profiles = new Map<string, UserProfileRecord>([
    [
      'broker-1',
      {
        userId: 'broker-1',
        email: 'broker@example.invalid',
        name: 'Aarav Broker',
        phone: '9822012345',
        role: UserRole.BROKER,
        status: 'Active',
        company: 'Pune Commercial Advisors',
      },
    ],
    [
      'super-1',
      {
        userId: 'super-1',
        email: 'admin@theleasingcompany.in',
        name: 'TLC Super Admin',
        phone: '9766880099',
        role: UserRole.SUPER_ADMIN,
        status: 'Active',
        company: 'The Leasing Company',
      },
    ],
    [
      'susp-1',
      {
        userId: 'susp-1',
        email: 'susp@example.invalid',
        name: 'Suspended User',
        phone: '9822099999',
        role: UserRole.OWNER,
        status: 'Suspended',
      },
    ],
  ]);
  const audits: Array<Record<string, unknown>> = [];

  const principals: Record<string, { id: string; email: string; name: string; phone?: string; role: UserRole; status: AccountStatus; company?: string; division: 'All Businesses' | 'External Portal'; authProvider: 'email'; tokenVerified: true }> = {
    'broker-tok': {
      id: 'broker-1',
      email: 'broker@example.invalid',
      name: 'Aarav Broker',
      phone: '9822012345',
      role: UserRole.BROKER,
      status: 'Active',
      company: 'Pune Commercial Advisors',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'super-tok': {
      id: 'super-1',
      email: 'admin@theleasingcompany.in',
      name: 'TLC Super Admin',
      phone: '9766880099',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      company: 'The Leasing Company',
      division: 'All Businesses',
      authProvider: 'email',
      tokenVerified: true,
    },
    'susp-tok': {
      id: 'susp-1',
      email: 'susp@example.invalid',
      name: 'Suspended User',
      phone: '9822099999',
      role: UserRole.OWNER,
      status: 'Suspended',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
  };

  const app = createTlcApiApp({
    config: {
      isProduction: false,
      isVercel: false,
      resolvedAllowedOrigins: ['http://127.0.0.1'],
    } as any,
    authService: {
      isConfigured: () => true,
      verifyAccessToken: async (tok: string) => principals[tok] ?? null,
    } as any,
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    } as any,
    db: {
      isConfigured: () => true,
      getPool: () => null,
      listProperties: async () => [],
      listProjects: async () => [],
      listCentralMedia: async () => [],
      listBrokerProfiles: async () => [],
      listBrokerRequirements: async () => [],
      listEnquiries: async () => [],
      listReverificationRequests: async () => [],
      getUserProfileById: async (id: string) => profiles.get(id) ?? null,
      upsertUserProfile: async (p: UserProfileRecord) => {
        const prev = profiles.get(p.userId);
        const next: UserProfileRecord = prev
          ? {
              ...prev,
              name: p.name,
              phone: p.phone,
              company: p.company,
              reraNumber: p.reraNumber,
            }
          : { ...p };
        profiles.set(p.userId, next);
        return next;
      },
      recordAuditLog: async (entry: Record<string, unknown>) => {
        audits.push(entry);
      },
    } as unknown as TlcServerDeps['db'],
  });

  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    profiles: typeof profiles;
    audits: typeof audits;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        profiles,
        audits,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

test('TLC-DEV03-P010: settings and pipeline RBAC route access matches Blueprint portal rules', () => {
  // Settings (Profile & Settings / Users & Access): all authenticated roles allowed, Guest blocked
  assert.equal(canAccessRoute(UserRole.GUEST, 'settings'), false);
  assert.equal(canAccessRoute(UserRole.CLIENT, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.OWNER, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.BROKER, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.SUPER_ADMIN, 'settings'), true);

  // Pipeline (My Deals & Brokerage / Deal Pipeline): Staff + Broker allowed, Guest/Client/Owner/Developer blocked
  assert.equal(canAccessRoute(UserRole.GUEST, 'pipeline'), false);
  assert.equal(canAccessRoute(UserRole.CLIENT, 'pipeline'), false);
  assert.equal(canAccessRoute(UserRole.OWNER, 'pipeline'), false);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'pipeline'), false);
  assert.equal(canAccessRoute(UserRole.BROKER, 'pipeline'), true);
  assert.equal(canAccessRoute(UserRole.ADMIN, 'pipeline'), true);
});

test('TLC-DEV03-P010: PATCH /api/auth/profile validates inputs & audits; POST /api/auth/deletion-request logs non-destructive request', async () => {
  const srv = await startAuthFixtureServer();
  try {
    // Unauthenticated rejected
    assert.equal((await fetch(`${srv.baseUrl}/api/auth/profile`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/api/auth/deletion-request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);

    // Suspended user blocked
    const suspProf = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer susp-tok' },
      body: JSON.stringify({ name: 'Updated' }),
    });
    assert.equal(suspProf.status, 403);

    // Invalid name / phone fail closed with 400
    const badName = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-tok' },
      body: JSON.stringify({ name: 'A' }),
    });
    assert.equal(badName.status, 400);

    const badPhone = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-tok' },
      body: JSON.stringify({ phone: '12345' }),
    });
    assert.equal(badPhone.status, 400);

    // Valid profile update preserves role/status and writes audit log
    const okProf = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-tok' },
      body: JSON.stringify({
        name: 'Aarav Commercial',
        phone: '+91 98220 55555',
        company: 'Kharadi Desk LLP',
        reraNumber: 'A52100028491',
      }),
    });
    assert.equal(okProf.status, 200);
    const okJson = (await okProf.json()) as any;
    assert.equal(okJson.profile.name, 'Aarav Commercial');
    assert.equal(okJson.profile.phone, '9822055555');
    assert.equal(okJson.profile.role, UserRole.BROKER);
    assert.equal(okJson.profile.status, 'Active');
    assert.ok(srv.audits.some((a) => a.action === 'ACCOUNT_PROFILE_UPDATED'));

    // Super Admin cannot self-delete
    const superDel = await fetch(`${srv.baseUrl}/api/auth/deletion-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer super-tok' },
      body: JSON.stringify({ reason: 'Test' }),
    });
    assert.equal(superDel.status, 400);

    // Broker deletion request succeeds non-destructively (profile retained)
    const delReq = await fetch(`${srv.baseUrl}/api/auth/deletion-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-tok' },
      body: JSON.stringify({ reason: 'Consolidating duplicate account' }),
    });
    assert.equal(delReq.status, 201);
    const delJson = (await delReq.json()) as any;
    assert.equal(delJson.ok, true);
    assert.equal(delJson.data.status, 'Pending Admin Review');
    assert.ok(delJson.data.requestId.startsWith('delreq_'));
    assert.ok(srv.profiles.has('broker-1'));
    assert.ok(srv.audits.some((a) => a.action === 'ACCOUNT_DELETION_REQUESTED'));
  } finally {
    await srv.close();
  }
});

test('TLC-DEV03-P010: GET /api/crm/deals/mine isolates broker deals and redacts TLC Net Retained while keeping /deals staff-only', async () => {
  const sampleDeals: PersistentDealRecord[] = [
    {
      id: 'deal-broker-a',
      brokerId: 'broker-a',
      clientName: 'Alpha Tech',
      propertyCode: 'CLI-001',
      projectName: 'EON IT Park',
      location: 'Kharadi',
      transaction: 'Lease',
      dealValue: 200000,
      brokerageAmount: 200000,
      gstIncluded: true,
      brokerageSide: 'Split',
      isJointDeal: true,
      hasExternalReferral: true,
      payments: [],
      stage: 'Closed Won',
      expectedCloseDate: '2026-12-28',
      ownerName: 'Owner A',
      assignedTo: 'TLC Staff',
      notes: 'Internal note',
      updatedAt: '2026-12-24T00:00:00Z',
      auditHistory: [
        {
          id: 'aud-1',
          dealId: 'deal-broker-a',
          action: 'deal.created',
          actorId: 'admin-1',
          actorRole: UserRole.ADMIN,
          timestamp: '2026-12-24T00:00:00Z',
          details: {},
        },
      ],
    },
    {
      id: 'deal-broker-b',
      brokerId: 'broker-other',
      coBrokerId: 'broker-a',
      clientName: 'Beta Logistics',
      propertyCode: 'CLI-002',
      projectName: 'World Trade Center',
      location: 'Kharadi',
      transaction: 'Sale',
      dealValue: 10000000,
      brokerageAmount: 200000,
      gstIncluded: false,
      payments: [],
      stage: 'LOI / Token',
      expectedCloseDate: '2026-12-30',
      ownerName: 'Owner B',
      assignedTo: 'TLC Staff',
      notes: '',
      updatedAt: '2026-12-24T00:00:00Z',
      auditHistory: [],
    },
    {
      id: 'deal-foreign',
      brokerId: 'broker-other',
      clientName: 'Foreign Client',
      propertyCode: 'CLI-003',
      projectName: 'Baner Tower',
      location: 'Baner',
      transaction: 'Lease',
      dealValue: 100000,
      brokerageAmount: 100000,
      gstIncluded: false,
      payments: [],
      stage: 'LOI / Token',
      expectedCloseDate: '2026-12-30',
      ownerName: 'Owner C',
      assignedTo: 'TLC Staff',
      notes: '',
      updatedAt: '2026-12-24T00:00:00Z',
      auditHistory: [],
    },
  ];

  let principal: BrokerageLedgerPrincipal | null = null;
  const app = express();
  app.use(express.json());
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store: createInMemoryBrokerageLedgerStore(sampleDeals),
      getPrincipal: () => principal,
    }),
  );
  const server = http.createServer(app);
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    // 1. Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/api/crm/deals/mine`)).status, 401);

    // 2. Non-broker Owner/Client -> 403
    principal = { userId: 'owner-1', role: UserRole.OWNER, status: 'Active', tokenVerified: true };
    assert.equal((await fetch(`${baseUrl}/api/crm/deals/mine`)).status, 403);

    // 3. Broker A sees strictly own/co-brokered deals on both /api/crm/deals (with tlcNetAfterReferralInr redacted) and /api/crm/deals/mine
    principal = { userId: 'broker-a', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const scopedDealsRes = await fetch(`${baseUrl}/api/crm/deals`);
    assert.equal(scopedDealsRes.status, 200);
    const scopedDealsJson = (await scopedDealsRes.json()) as { deals: Array<{ id: string; commissionSplit?: { tlcNetAfterReferralInr: number } }> };
    assert.deepEqual(
      scopedDealsJson.deals.map((d) => d.id).sort(),
      ['deal-broker-a', 'deal-broker-b'],
    );
    assert.equal(scopedDealsJson.deals.find((d) => d.id === 'deal-broker-a')?.commissionSplit?.tlcNetAfterReferralInr, 0);

    const res = await fetch(`${baseUrl}/api/crm/deals/mine`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    const json = (await res.json()) as any;
    assert.equal(json.ok, true);
    assert.equal(json.data.deals.length, 2);
    assert.deepEqual(
      json.data.deals.map((d: any) => d.id).sort(),
      ['deal-broker-a', 'deal-broker-b'],
    );
    const jointDeal = json.data.deals.find((d: any) => d.id === 'deal-broker-a');
    assert.equal(jointDeal.commissionSplit.partnerBrokerShareInr, 100000);
    assert.equal(jointDeal.commissionSplit.tlcNetAfterReferralInr, 0);
    assert.equal(jointDeal.commissionSplit.externalReferralInr, 0);
    assert.deepEqual(jointDeal.auditHistory, []);
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
});

test('TLC-DEV03-P010: SettingsScreen & DealPipelineScreen wire self-service profile, deletion request, and broker read-only ledger', () => {
  const root = process.cwd();
  const settingsSrc = readFileSync(path.join(root, 'src/screens/SettingsScreen.tsx'), 'utf8');
  const pipelineSrc = readFileSync(path.join(root, 'src/screens/DealPipelineScreen.tsx'), 'utf8');
  const appShellSrc = readFileSync(path.join(root, 'src/components/AppShell.tsx'), 'utf8');

  assert.match(settingsSrc, /My Profile &amp; Account/);
  assert.match(settingsSrc, /updateOwnProfile/);
  assert.match(settingsSrc, /requestAccountDeletion/);
  assert.match(settingsSrc, /showStaffControls/);

  assert.match(pipelineSrc, /listMyBrokerDeals/);
  assert.match(pipelineSrc, /canManageDeals/);

  assert.match(appShellSrc, /label:\s*'Profile & Settings'/);
  assert.match(appShellSrc, /label:\s*'My Deals & Brokerage'/);
});
