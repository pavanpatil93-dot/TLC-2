import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { UserRole } from '../src/types/tlc.js';
import {
  createBrokerCollaborationRouter,
  createInMemoryBrokerCollaborationStore,
  type CollaborationPrincipal,
} from '../server/brokerCollaborationRoute.js';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const store = createInMemoryBrokerCollaborationStore();
  const app = express();
  app.use(express.json());
  app.use(
    '/api/broker-network',
    createBrokerCollaborationRouter({
      store,
      getPrincipal: (req) => {
        const raw = req.header('x-test-principal');
        if (!raw) return null;
        return JSON.parse(raw) as CollaborationPrincipal;
      },
    }),
  );
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

async function apiJson(
  baseUrl: string,
  urlPath: string,
  options: { method?: string; principal?: CollaborationPrincipal; body?: unknown } = {},
) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(options.principal ? { 'x-test-principal': JSON.stringify(options.principal) } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

const brokerA: CollaborationPrincipal = {
  userId: 'broker-a',
  name: 'Aarav Broker',
  company: 'Pune Commercial Advisors',
  role: UserRole.BROKER,
  status: 'Active',
  tokenVerified: true,
};

const brokerB: CollaborationPrincipal = {
  userId: 'broker-b',
  name: 'Meera Partner',
  company: 'Baner Realty',
  role: UserRole.BROKER,
  status: 'Active',
  tokenVerified: true,
};

const brokerC: CollaborationPrincipal = {
  userId: 'broker-c',
  name: 'Third Broker',
  role: UserRole.BROKER,
  status: 'Active',
  tokenVerified: true,
};

const clientUser: CollaborationPrincipal = {
  userId: 'client-1',
  name: 'Client User',
  role: UserRole.CLIENT,
  status: 'Active',
  tokenVerified: true,
};

const adminUser: CollaborationPrincipal = {
  userId: 'admin-1',
  name: 'TLC Admin',
  role: UserRole.ADMIN,
  status: 'Active',
  tokenVerified: true,
};

test('Broker Collaboration & Referral Disputes enforce auth, isolation, duplicate prevention, and admin-only dispute review', async () => {
  await withServer(async (baseUrl) => {
    // 1. Unauthenticated fails 401
    const unauth = await apiJson(baseUrl, '/api/broker-network/collaborations');
    assert.equal(unauth.status, 401);

    // 2. Non-broker client fails 403
    const clientRes = await apiJson(baseUrl, '/api/broker-network/collaborations', {
      principal: clientUser,
    });
    assert.equal(clientRes.status, 403);

    // 3. Self-collaboration rejected 400
    const selfRes = await apiJson(baseUrl, '/api/broker-network/collaborations', {
      method: 'POST',
      principal: brokerA,
      body: {
        targetBrokerId: brokerA.userId,
        targetBrokerName: brokerA.name,
        kind: 'Co-Brokerage',
        title: 'Self test',
      },
    });
    assert.equal(selfRes.status, 400);

    // 4. Broker A creates collaboration with Broker B
    const createRes = await apiJson(baseUrl, '/api/broker-network/collaborations', {
      method: 'POST',
      principal: brokerA,
      body: {
        targetBrokerId: brokerB.userId,
        targetBrokerName: brokerB.name,
        kind: 'Co-Brokerage',
        referenceCode: 'TLC-KHD-101',
        title: 'Kharadi 4,000 sq.ft Office Co-Brokerage',
        proposedSplit: '50:50 agreed net brokerage',
      },
    });
    assert.equal(createRes.status, 201);
    const collabId = createRes.data.collaboration.id as string;
    assert.equal(createRes.data.collaboration.status, 'Pending');
    assert.equal(createRes.data.collaboration.contactShared, false);

    // 5. Duplicate pending collaboration blocked with 409
    const dupRes = await apiJson(baseUrl, '/api/broker-network/collaborations', {
      method: 'POST',
      principal: brokerA,
      body: {
        targetBrokerId: brokerB.userId,
        targetBrokerName: brokerB.name,
        kind: 'Co-Brokerage',
        referenceCode: 'TLC-KHD-101',
        title: 'Duplicate request',
      },
    });
    assert.equal(dupRes.status, 409);

    // 6. Broker C cannot view or modify Broker A/B collaboration
    const cList = await apiJson(baseUrl, '/api/broker-network/collaborations', {
      principal: brokerC,
    });
    assert.equal(cList.status, 200);
    assert.equal(cList.data.count, 0);

    const cPatch = await apiJson(baseUrl, `/api/broker-network/collaborations/${collabId}`, {
      method: 'PATCH',
      principal: brokerC,
      body: { action: 'Accept' },
    });
    assert.equal(cPatch.status, 403);

    // 7. Broker B accepts -> contactShared becomes true
    const bAccept = await apiJson(baseUrl, `/api/broker-network/collaborations/${collabId}`, {
      method: 'PATCH',
      principal: brokerB,
      body: { action: 'Accept' },
    });
    assert.equal(bAccept.status, 200);
    assert.equal(bAccept.data.collaboration.status, 'Accepted');
    assert.equal(bAccept.data.collaboration.contactShared, true);

    // 8. Referral dispute lifecycle: Broker A submits, Broker B cannot review, Admin resolves
    const dispCreate = await apiJson(baseUrl, '/api/broker-network/disputes', {
      method: 'POST',
      principal: brokerA,
      body: {
        respondentId: brokerB.userId,
        leadOrPropertyRef: 'LEAD-9001',
        referralToken: 'ref-broker-a',
        reason: 'Prior client introduction timestamp',
      },
    });
    assert.equal(dispCreate.status, 201);
    const dispId = dispCreate.data.dispute.id as string;

    const brokerReview = await apiJson(baseUrl, `/api/broker-network/disputes/${dispId}/review`, {
      method: 'PATCH',
      principal: brokerB,
      body: { status: 'Dismissed' },
    });
    assert.equal(brokerReview.status, 403);

    const adminReview = await apiJson(baseUrl, `/api/broker-network/disputes/${dispId}/review`, {
      method: 'PATCH',
      principal: adminUser,
      body: { status: 'Resolved - Claimant', resolutionNotes: 'Verified referral token timestamp.' },
    });
    assert.equal(adminReview.status, 200);
    assert.equal(adminReview.data.dispute.status, 'Resolved - Claimant');
  });
});

test('Broker Connect UI preserves TLC Net Retained privacy, Marketing Studio access, and Welcome/Dashboard structure', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const dealPipeline = fs.readFileSync(path.join(root, 'src/screens/DealPipelineScreen.tsx'), 'utf8');
  assert.match(dealPipeline, /canViewTlcNetRevenue\s*&&[\s\S]*TLC Net Retained/);
  assert.match(dealPipeline, /canViewTlcNetRevenue\s*\?\s*` · TLC Net:/);

  const intelScreen = fs.readFileSync(path.join(root, 'src/screens/PuneIntelligenceScreen.tsx'), 'utf8');
  assert.match(
    intelScreen,
    /(?:activeAccount\?\.role === 'Broker'|isAuthenticated && activeAccount\.role === UserRole\.BROKER && activeAccount\.status === 'Active')[\s\S]*<TlcMarketingGeneratorPanel \/>/,
  );

  const roleDashboard = fs.readFileSync(path.join(root, 'src/screens/RoleDashboardScreen.tsx'), 'utf8');
  assert.match(roleDashboard, /Welcome to TLC Broker Connect/);
  assert.match(roleDashboard, /Explore Properties/);
  assert.match(roleDashboard, /Smart Matches/);
  assert.match(roleDashboard, /aria-label="Broker notifications"/);
  assert.match(roleDashboard, /label:\s*'Lead management'/);
  assert.match(roleDashboard, /label:\s*'My listings'/);
  assert.match(roleDashboard, /<span>Post Property<\/span>/);

  const migrationSql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261223150000_broker_collaboration_and_disputes.sql'),
    'utf8',
  );
  assert.match(migrationSql, /ALTER TABLE public\.broker_collaborations ENABLE ROW LEVEL SECURITY;/);
  assert.match(migrationSql, /REVOKE ALL PRIVILEGES ON TABLE public\.broker_collaborations FROM PUBLIC, anon, authenticated;/);
  assert.match(migrationSql, /ALTER TABLE public\.referral_disputes ENABLE ROW LEVEL SECURITY;/);
  assert.match(migrationSql, /REVOKE ALL PRIVILEGES ON TABLE public\.referral_disputes FROM PUBLIC, anon, authenticated;/);
});
