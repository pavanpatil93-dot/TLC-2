import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { canAccessRoute, canAccessTlcConnect } from '../src/utils/permissions.js';
import { UserRole } from '../src/types/tlc.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
  type DeveloperPortalPrincipal,
  type DeveloperProjectSummary,
} from '../server/developerPortalRoute.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type BrokerageLedgerPrincipal,
} from '../server/brokerageLedgerRoute.js';
import { createPortalGovernanceStore } from '../server/portalNotifications.js';

async function withServer(app: express.Express, fn: (base: string) => Promise<void>) {
  const server = await new Promise<ReturnType<express.Express['listen']>>((resolveServer) => {
    const s = app.listen(0, '127.0.0.1', () => resolveServer(s));
  });
  try {
    const { port } = server.address() as AddressInfo;
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
}

test('TLC-BROKER-DEVELOPER-FINAL-P001: route permissions allow Developer TLC Connect & Settings and Broker Deals & Settings', () => {
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'tlc-connect'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'project-admin'), true);
  assert.equal(canAccessTlcConnect(UserRole.DEVELOPER, 'Active'), true);

  assert.equal(canAccessRoute(UserRole.BROKER, 'pipeline'), true);
  assert.equal(canAccessRoute(UserRole.BROKER, 'settings'), true);
  assert.equal(canAccessRoute(UserRole.BROKER, 'tlc-connect'), true);

  assert.equal(canAccessRoute(UserRole.GUEST, 'settings'), false);
  assert.equal(canAccessRoute(UserRole.GUEST, 'pipeline'), false);
  assert.equal(canAccessRoute(UserRole.GUEST, 'tlc-connect'), false);
});

test('TLC-BROKER-DEVELOPER-FINAL-P001: existing Gagan Grant Bay claim reaches Super Admin without auto-approval, supports Request Documents/Reject/Approve & auto-associates project', async () => {
  const store = createInMemoryDeveloperPortalStore();
  const governance = createPortalGovernanceStore(null);
  const projects: DeveloperProjectSummary[] = [
    {
      id: 'prj-gagan-grant-bay',
      officialName: 'Gagan Grant Bay',
      division: 'Commercial',
      locality: 'Kharadi',
      developerName: 'Gagan Developers',
      developerStockStatus: 'Available',
      authorizedAccountIds: [],
    },
  ];

  // Pre-existing submitted Gagan Grant Bay claim
  await store.createClaim({
    id: 'claim_gagan_existing_001',
    projectId: 'prj-gagan-grant-bay',
    projectName: 'Gagan Grant Bay',
    developerId: 'dev-gagan-1',
    type: 'Claim',
    status: 'Submitted',
    note: 'Authorised Gagan Developers commercial representative claiming Gagan Grant Bay.',
    createdAt: '2026-12-23T10:00:00.000Z',
    updatedAt: '2026-12-23T10:00:00.000Z',
  });

  let principal: DeveloperPortalPrincipal | null = null;
  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: () => principal,
      listProjects: async () => projects,
      getProjectById: async (id) => projects.find((p) => p.id === id) ?? null,
      listVerifiedBrokers: async () => [
        {
          id: 'brk-1',
          name: 'Aarav Kulkarni',
          company: 'Pune Prime Realty',
          locality: 'Kharadi',
          specializations: ['Office', 'Retail'],
          reraNumber: 'A52100011223',
          verified: true,
        },
      ],
      onClaimReviewed: async ({ claim, decision, reason, requestedDocuments, actor }) => {
        let associatedProject = false;
        if (decision === 'Approved') {
          const target = projects.find((p) => p.id === claim.projectId);
          if (target) {
            target.authorizedAccountIds = Array.from(new Set([...(target.authorizedAccountIds || []), claim.developerId]));
            associatedProject = true;
          }
        }
        await governance.createNotification({
          recipientUserId: claim.developerId,
          recipientRole: UserRole.DEVELOPER,
          category: 'developer_claim',
          title: `Project Claim ${decision}: ${claim.projectName}`,
          message: reason || 'Reviewed by Super Admin',
          status: decision,
          actionRoute: 'project-admin',
          entityType: 'developer_claim',
          entityId: claim.id,
          actorId: actor.userId,
        });
        return { associatedProject };
      },
    }),
  );

  await withServer(app, async (base) => {
    // 1. Super Admin sees Gagan Grant Bay claim intact as 'Submitted' (NOT auto-approved)
    principal = {
      userId: 'sa-1',
      name: 'TLC Super Admin',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      tokenVerified: true,
    };
    const listRes = await fetch(`${base}/api/developer/admin/claims`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { data: { claims: Array<{ id: string; projectName: string; status: string }> } };
    assert.equal(listJson.data.claims.length, 1);
    assert.equal(listJson.data.claims[0].projectName, 'Gagan Grant Bay');
    assert.equal(listJson.data.claims[0].status, 'Submitted');

    // 2. Super Admin requests documents first
    const docRes = await fetch(`${base}/api/developer/admin/claims/claim_gagan_existing_001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'Documents Requested',
        reason: 'Please share MahaRERA certificate and authorization letter.',
        requestedDocuments: ['MahaRERA Certificate', 'Authorization Letter'],
      }),
    });
    assert.equal(docRes.status, 200);
    const docJson = (await docRes.json()) as { data: { claim: { reviewDecision: string }; associatedProject: boolean } };
    assert.equal(docJson.data.claim.reviewDecision, 'Documents Requested');
    assert.equal(docJson.data.associatedProject, false);
    assert.deepEqual(projects[0].authorizedAccountIds, []);

    // 3. Super Admin approves -> automatically associates Gagan Grant Bay + notifies developer
    const appRes = await fetch(`${base}/api/developer/admin/claims/claim_gagan_existing_001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Approved', reason: 'Verified via MahaRERA.' }),
    });
    assert.equal(appRes.status, 200);
    const appJson = (await appRes.json()) as { data: { associatedProject: boolean } };
    assert.equal(appJson.data.associatedProject, true);
    assert.deepEqual(projects[0].authorizedAccountIds, ['dev-gagan-1']);

    const devNotifs = await governance.listNotificationsForUser('dev-gagan-1');
    assert.equal(devNotifs.length, 2);
    assert.equal(devNotifs[0].status, 'Approved');

    // 4. Active Developer accesses verified broker network
    principal = {
      userId: 'dev-gagan-1',
      name: 'Gagan Rep',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const brokersRes = await fetch(`${base}/api/developer/verified-brokers`);
    assert.equal(brokersRes.status, 200);
    const brokersJson = (await brokersRes.json()) as { data: { brokers: Array<{ name: string }> } };
    assert.equal(brokersJson.data.brokers.length, 1);
    assert.equal(brokersJson.data.brokers[0].name, 'Aarav Kulkarni');
  });
});

test('TLC-BROKER-DEVELOPER-FINAL-P001: Broker-scoped brokerage ledger isolates deals and hides TLC net retained margin', async () => {
  const store = createInMemoryBrokerageLedgerStore();
  let principal: BrokerageLedgerPrincipal | null = null;
  const app = express();
  app.use(express.json());
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store,
      getPrincipal: () => principal,
    }),
  );

  await withServer(app, async (base) => {
    principal = { userId: 'broker-a', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const createRes = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Acme Tech Pvt Ltd',
        propertyCode: 'TLC-OFF-101',
        projectName: 'World Trade Center',
        location: 'Kharadi',
        transaction: 'Lease',
        dealValue: 350000,
        brokerageAmount: 350000,
        brokerageSide: 'Split',
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { deal: { id: string; brokerId: string; commissionSplit?: { tlcNetAfterReferralInr: number } } };
    assert.equal(created.deal.brokerId, 'broker-a');
    assert.equal(created.deal.commissionSplit?.tlcNetAfterReferralInr, 0);

    // Staff-only /api/crm/deals rejects brokers with 403; /api/crm/deals/mine isolates Broker B from Broker A's deal
    principal = { userId: 'broker-b', role: UserRole.BROKER, status: 'Active', tokenVerified: true };
    const staffListB = await fetch(`${base}/api/crm/deals`);
    assert.equal(staffListB.status, 403);
    const listB = await fetch(`${base}/api/crm/deals/mine`);
    assert.equal(listB.status, 200);
    const listBJson = (await listB.json()) as { ok: boolean; data: { deals: unknown[] } };
    assert.equal(listBJson.ok, true);
    assert.equal(listBJson.data.deals.length, 0);

    const patchB = await fetch(`${base}/api/crm/deals/${created.deal.id}/stage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'Closed Won' }),
    });
    assert.equal(patchB.status, 403);
  });
});

test('TLC-BROKER-DEVELOPER-FINAL-P001: UI wiring preserves zero-dropdown compact portals & Super Admin approvals center', () => {
  const root = process.cwd();
  const appShell = readFileSync(resolve(root, 'src/components/AppShell.tsx'), 'utf8');
  const devPanel = readFileSync(resolve(root, 'src/components/DeveloperPartnerPortalPanel.tsx'), 'utf8');
  const devProjects = readFileSync(resolve(root, 'src/components/DeveloperProjectsWorkspace.tsx'), 'utf8');
  const myListings = readFileSync(resolve(root, 'src/screens/MyListingsScreen.tsx'), 'utf8');
  const roleDash = readFileSync(resolve(root, 'src/screens/RoleDashboardScreen.tsx'), 'utf8');
  const approvals = readFileSync(resolve(root, 'src/components/SuperAdminApprovalsCenter.tsx'), 'utf8');

  assert.doesNotMatch(devPanel, /<select\b/);
  assert.doesNotMatch(myListings, /<select\b/);
  assert.match(appShell, /Deals & Brokerage/);
  assert.match(devProjects, /Sales Team, Sourcing Manager &amp; POCs/);
  assert.match(devProjects, /Reconfirmation &amp; Completeness Settings/);
  assert.match(roleDash, /SuperAdminApprovalsCenter/);
  assert.match(approvals, /Gagan Grant Bay/);
  assert.match(approvals, /Request Documents/);
  assert.match(approvals, /Approve &amp; Associate/);
});
