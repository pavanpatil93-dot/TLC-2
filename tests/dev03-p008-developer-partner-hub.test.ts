import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { UserRole } from '../src/types/tlc.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
  type DeveloperPortalPrincipal,
  type DeveloperProjectSummary,
} from '../server/developerPortalRoute.js';
import { evaluateDeveloperReadiness } from '../server/developerPartnerHub.js';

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

test('P1-03 evaluateDeveloperReadiness enforces >90% completeness threshold and 30-day reconfirmation cycle', () => {
  const staleIso = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000).toISOString();
  const baseProject: DeveloperProjectSummary = {
    id: 'prj-dev-1',
    officialName: 'Gera Imperium Alpha',
    division: 'Commercial',
    locality: 'Kharadi',
    developerName: 'Gera Developments',
    reraNumber: 'P52100015242',
    areaRange: '229 - 2,040 sq.ft',
    priceRange: '₹95 - ₹115 / sq.ft',
    configurationsSummary: 'Grade A IT & Retail',
    developerStockStatus: 'Available',
    publicationState: 'Published',
    submittedById: 'dev-1',
    updatedAt: staleIso,
  };

  // Below 90% when profile lacks RERA and project lacks POC
  const gated = evaluateDeveloperReadiness({
    profile: { name: 'Dev Admin', company: 'Gera', phone: '9822000011', email: 'dev@gera.test' },
    projects: [baseProject],
    pocCountByProjectId: { 'prj-dev-1': 0 },
    reconfirmationsByProjectId: {},
  });
  assert.equal(gated.unlimitedEligibleDiscovery, false);
  assert.equal(gated.contactAccessTier, 'PROGRESSIVE_GATED');
  assert.equal(gated.paidServicesEnabled, false);
  assert.equal(gated.dueReconfirmationCount, 1);
  assert.equal(gated.reconfirmations[0].reconfirmationDue, true);

  // Above 90% when profile and project + POC are complete
  const unlocked = evaluateDeveloperReadiness({
    profile: {
      name: 'Dev Admin',
      company: 'Gera',
      phone: '9822000011',
      email: 'dev@gera.test',
      reraNumber: 'P52100015242',
    },
    projects: [baseProject],
    pocCountByProjectId: { 'prj-dev-1': 1 },
    reconfirmationsByProjectId: {
      'prj-dev-1': {
        projectId: 'prj-dev-1',
        stockStatus: 'Active',
        reconfirmedBy: 'dev-1',
        reconfirmedAt: new Date().toISOString(),
        nextDueAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  });
  assert.equal(unlocked.overallCompletenessPct, 100);
  assert.equal(unlocked.unlimitedEligibleDiscovery, true);
  assert.equal(unlocked.contactAccessTier, 'UNLIMITED_ELIGIBLE');
  assert.equal(unlocked.dueReconfirmationCount, 0);

  // Sold-out only projects never unlock unlimited developer discovery
  const soldOutOnly = evaluateDeveloperReadiness({
    profile: {
      name: 'Dev Admin',
      company: 'Gera',
      phone: '9822000011',
      email: 'dev@gera.test',
      reraNumber: 'P52100015242',
    },
    projects: [{ ...baseProject, developerStockStatus: 'Sold Out' }],
    pocCountByProjectId: { 'prj-dev-1': 1 },
    reconfirmationsByProjectId: {},
  });
  assert.equal(soldOutOnly.unlimitedEligibleDiscovery, false);
});

test('P1-03 & P1-04 Developer Partner Hub HTTP routes enforce isolation, verified-broker gating, and Sold-Out TLC routing', async () => {
  const store = createInMemoryDeveloperPortalStore();
  let principal: DeveloperPortalPrincipal | null = null;
  const verifiedBrokers = new Set<string>(['broker-verified']);

  const projects: DeveloperProjectSummary[] = [
    {
      id: 'prj-active',
      officialName: 'Panchshil Business Park',
      division: 'Commercial',
      locality: 'Kharadi',
      developerName: 'Panchshil',
      reraNumber: 'P52100011111',
      areaRange: '3,000 - 15,000 sq.ft',
      priceRange: '₹100 - ₹120 / sq.ft',
      configurationsSummary: 'Grade A Offices',
      developerStockStatus: 'Available',
      publicationState: 'Published',
      submittedById: 'dev-owner',
      updatedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'prj-soldout',
      officialName: 'Legacy Sold Out Plaza',
      division: 'Commercial',
      locality: 'Baner',
      developerName: 'Panchshil',
      reraNumber: 'P52100022222',
      developerStockStatus: 'Sold Out',
      publicationState: 'Published',
      submittedById: 'dev-owner',
    },
    {
      id: 'prj-archived',
      officialName: 'Archived Park',
      division: 'Commercial',
      locality: 'Hinjewadi',
      developerStockStatus: 'Available',
      publicationState: 'Archived',
      submittedById: 'dev-owner',
    },
  ];

  // Seed Sourcing Manager on prj-active
  await store.saveProjectContacts({
    projectId: 'prj-active',
    actorId: 'dev-owner',
    expectedRevision: 0,
    soldOutTlcRouting: false,
    contacts: [{ id: 'sm-1', name: 'Aarav Sourcing', role: 'Sourcing manager', phone: '9822011223' }],
  });

  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: () => principal,
      listProjects: async () => projects,
      getProjectById: async (id) => projects.find((p) => p.id === id) ?? null,
      isVerifiedBroker: async (userId) =>
        verifiedBrokers.has(userId)
          ? {
              verified: true,
              brokerProfileId: 'brk-1',
              name: 'Verified Partner',
              company: 'Pune Prime Realty',
              reraNumber: 'A52100009999',
            }
          : { verified: false },
    }),
  );

  await withServer(app, async (base) => {
    // 1. Anonymous blocked
    const anonRes = await fetch(`${base}/api/developer/readiness`);
    assert.equal(anonRes.status, 401);

    // 2. Developer readiness starts due for reconfirmation (>30d), then reconfirms
    principal = {
      userId: 'dev-owner',
      name: 'Dev Lead',
      company: 'Panchshil',
      phone: '9822000099',
      email: 'lead@panchshil.test',
      reraNumber: 'P52100011111',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };

    const r1 = await fetch(`${base}/api/developer/readiness`);
    assert.equal(r1.status, 200);
    const r1Body = (await r1.json()) as { data: { readiness: { unlimitedEligibleDiscovery: boolean; dueReconfirmationCount: number } } };
    assert.equal(r1Body.data.readiness.unlimitedEligibleDiscovery, true);
    assert.equal(r1Body.data.readiness.dueReconfirmationCount, 2);

    const reconfirmRes = await fetch(`${base}/api/developer/projects/prj-active/reconfirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stockStatus: 'Active', availableUnitsCount: 12, note: 'Q4 stock verified' }),
    });
    assert.equal(reconfirmRes.status, 200);

    const r2 = await fetch(`${base}/api/developer/readiness`);
    const r2Body = (await r2.json()) as { data: { readiness: { dueReconfirmationCount: number } } };
    assert.equal(r2Body.data.readiness.dueReconfirmationCount, 1);

    // 3. Developer creates CP offer & client registration terms; Sold Out & Archived reject
    const offerRes = await fetch(`${base}/api/developer/cp-offers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'prj-active',
        commissionType: 'SALE_PERCENT',
        commissionValue: 2,
        paymentTerms: 'Within 15 working days of agreement execution',
        notes: 'Kicker 0.5% on 3+ closures',
        status: 'Active',
      }),
    });
    assert.equal(offerRes.status, 201);

    const soldOutOfferRes = await fetch(`${base}/api/developer/cp-offers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'prj-soldout',
        commissionType: 'SALE_PERCENT',
        commissionValue: 2,
        paymentTerms: '15 working days',
      }),
    });
    assert.equal(soldOutOfferRes.status, 400);

    const termsRes = await fetch(`${base}/api/developer/projects/prj-active/registration-terms`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        protectionWindowDays: 45,
        registrationLeadNoticeHours: 24,
        requireJointSiteVisit: true,
        clientPhoneMode: 'MASKED_LAST4',
        termsSummary: 'Register client name + last 4 digits 24h before visit.',
      }),
    });
    assert.equal(termsRes.status, 200);

    // 4. Cross-developer blocked
    principal = {
      userId: 'dev-intruder',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const crossReconfirm = await fetch(`${base}/api/developer/projects/prj-active/reconfirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stockStatus: 'Active' }),
    });
    assert.equal(crossReconfirm.status, 403);

    // 5. Unverified broker CANNOT see CP offers, empanelment, or sourcing managers (403 VERIFIED_BROKER_REQUIRED)
    principal = {
      userId: 'broker-unverified',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    };
    const unverifiedOffers = await fetch(`${base}/api/developer/broker-hub/offers`);
    assert.equal(unverifiedOffers.status, 403);
    const unverifiedBody = (await unverifiedOffers.json()) as { code?: string };
    assert.equal(unverifiedBody.code, 'VERIFIED_BROKER_REQUIRED');

    const unverifiedSourcing = await fetch(`${base}/api/developer/broker-hub/sourcing-managers`);
    assert.equal(unverifiedSourcing.status, 403);

    // 6. Verified broker CAN see active CP offer + registration terms + sourcing managers (Sold Out routed to TLC)
    principal = {
      userId: 'broker-verified',
      name: 'Verified Partner',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    };
    const verifiedOffers = await fetch(`${base}/api/developer/broker-hub/offers`);
    assert.equal(verifiedOffers.status, 200);
    const offersJson = (await verifiedOffers.json()) as {
      data: { offers: Array<{ projectId: string; commissionValue: number; registrationTerms: { protectionWindowDays: number } }> };
    };
    assert.equal(offersJson.data.offers.length, 1);
    assert.equal(offersJson.data.offers[0].commissionValue, 2);
    assert.equal(offersJson.data.offers[0].registrationTerms.protectionWindowDays, 45);

    const sourcingRes = await fetch(`${base}/api/developer/broker-hub/sourcing-managers`);
    assert.equal(sourcingRes.status, 200);
    const sourcingJson = (await sourcingRes.json()) as {
      data: {
        projects: Array<{
          projectId: string;
          soldOutTlcRouting: boolean;
          routedTo: string | null;
          sourcingManagers: Array<{ name: string }>;
        }>;
      };
    };
    const activeSm = sourcingJson.data.projects.find((p) => p.projectId === 'prj-active');
    const soldOutSm = sourcingJson.data.projects.find((p) => p.projectId === 'prj-soldout');
    assert.equal(activeSm?.sourcingManagers[0]?.name, 'Aarav Sourcing');
    assert.equal(soldOutSm?.soldOutTlcRouting, true);
    assert.match(soldOutSm?.routedTo || '', /91 9766880099/);
    assert.equal(soldOutSm?.sourcingManagers.length, 0);

    // 7. Verified broker applies for CP empanelment; duplicate rejected; owning developer approves
    const empRes = await fetch(`${base}/api/developer/projects/prj-active/empanelment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Team of 6 commercial advisors in Kharadi', proposedTeamSize: 6 }),
    });
    assert.equal(empRes.status, 201);
    const empCreated = (await empRes.json()) as { data: { empanelment: { id: string; status: string } } };
    assert.equal(empCreated.data.empanelment.status, 'Pending');

    const dupEmp = await fetch(`${base}/api/developer/projects/prj-active/empanelment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Duplicate apply' }),
    });
    assert.equal(dupEmp.status, 409);

    principal = {
      userId: 'dev-intruder',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const crossApprove = await fetch(`${base}/api/developer/empanelments/${empCreated.data.empanelment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved' }),
    });
    assert.equal(crossApprove.status, 403);

    principal = {
      userId: 'dev-owner',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const approveRes = await fetch(`${base}/api/developer/empanelments/${empCreated.data.empanelment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved', decisionReason: 'RERA verified' }),
    });
    assert.equal(approveRes.status, 200);
    const approveJson = (await approveRes.json()) as { data: { empanelment: { status: string } } };
    assert.equal(approveJson.data.empanelment.status, 'Approved');
  });
});

test('P1-03 & P1-04 migration enables RLS and UI components wire developer partner hub', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261224010000_developer_partner_hub.sql', import.meta.url),
    'utf8',
  );
  for (const tbl of [
    'tlc_developer_reconfirmations',
    'tlc_developer_cp_offers',
    'tlc_developer_cp_empanelments',
    'tlc_developer_registration_terms',
  ]) {
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`));
    assert.match(migration, new RegExp(`REVOKE ALL PRIVILEGES ON TABLE public\\.${tbl} FROM PUBLIC, anon, authenticated`));
  }

  const [roleDash, connectScreen, devPanel, brokerTab] = await Promise.all([
    readFile(new URL('../src/screens/RoleDashboardScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/screens/TlcConnectScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/DeveloperPartnerPortalPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BrokerDeveloperHubTab.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(roleDash, /DeveloperPartnerPortalPanel/);
  assert.match(connectScreen, /BrokerDeveloperHubTab/);
  assert.match(devPanel, /getDeveloperReadiness/);
  assert.match(devPanel, /reconfirmDeveloperProjectInventory/);
  assert.match(devPanel, /saveDeveloperCpOffer/);
  assert.match(devPanel, /saveDeveloperRegistrationTerms/);
  assert.match(devPanel, /reviewDeveloperEmpanelment/);
  assert.match(brokerTab, /listBrokerHubCpOffers/);
  assert.match(brokerTab, /applyDeveloperCpEmpanelment/);
  assert.match(brokerTab, /listBrokerHubSourcingManagers/);
});
