import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { UserRole, type BrokerProfile } from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  RESIDENTIAL_EXCHANGE_ROBOTS_HEADER,
  canAccessResidentialExchange,
  type AuthenticatedPrincipal,
} from '../server/roles.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type PersistentDealRecord,
} from '../server/brokerageLedgerRoute.js';
import { createPostgresBrokerageLedgerStore } from '../server/brokerageLedgerPostgres.js';

function makeBrokerProfile(overrides: Partial<BrokerProfile> = {}): BrokerProfile {
  return {
    id: 'BRK-SEED-1',
    name: 'Master Sheet Broker',
    company: 'Original Advisory LLP',
    phone: '9822011111',
    whatsappPhone: '9822011111',
    email: 'original@broker.example',
    reraNumber: 'A52100000001',
    segments: ['Commercial'],
    directorySheet: 'Commercial Brokers',
    workingLocations: ['Kharadi'],
    specializations: ['Office Leasing'],
    associatedProjects: ['WTC Pune'],
    contactSharingEnabled: false,
    verificationStatus: 'Unclaimed',
    accessStatus: 'Active',
    claimStatus: 'None',
    dataSource: 'Master Sheet Snapshot',
    createdAt: '2026-12-20',
    updatedAt: '2026-12-20',
    ...overrides,
  };
}

async function startClaimSelfApp(initialBrokers: BrokerProfile[]) {
  const brokers = new Map<string, BrokerProfile>(
    initialBrokers.map((b) => [b.id, structuredClone(b)]),
  );
  const audits: Array<Record<string, unknown>> = [];

  const principals: Record<string, AuthenticatedPrincipal> = {
    'broker-valid-email': {
      id: 'acct-broker-1',
      email: 'claimed@broker.example',
      name: 'Broker Claimant',
      phone: '9822011111',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'broker-valid-otp': {
      id: 'acct-broker-otp',
      email: 'otp@broker.example',
      name: 'OTP Broker',
      phone: '9822022222',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'otp',
      tokenVerified: true,
    },
    'broker-no-phone': {
      id: 'acct-broker-nophone',
      email: 'nophone@broker.example',
      name: 'No Phone Broker',
      phone: '',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'broker-other': {
      id: 'acct-broker-other',
      email: 'other@broker.example',
      name: 'Other Broker',
      phone: '9822099999',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'otp',
      tokenVerified: true,
    },
    'client-user': {
      id: 'acct-client-1',
      email: 'client@example.invalid',
      name: 'Client User',
      phone: '9822011111',
      role: UserRole.CLIENT,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'admin-user': {
      id: 'acct-admin-1',
      email: 'admin@theleasingcompany.in',
      name: 'TLC Admin',
      phone: '9766880099',
      role: UserRole.ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: true,
    },
  };

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => principals[token] ?? null,
    },
    db: {
      isConfigured: () => true,
      listBrokerProfiles: async () => [...brokers.values()].map((b) => structuredClone(b)),
      getBrokerProfile: async (id: string) => {
        const found = brokers.get(id);
        return found ? structuredClone(found) : null;
      },
      upsertBrokerProfile: async (profile: BrokerProfile) => {
        const copy = structuredClone(profile);
        brokers.set(copy.id, copy);
        return structuredClone(copy);
      },
      recordAuditLog: async (entry: Record<string, unknown>) => {
        audits.push(entry);
      },
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address() as { port: number };
  return {
    base: `http://127.0.0.1:${addr.port}`,
    brokers,
    audits,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('B-07: POST /api/brokers/claim-self locks to verified principal.phone, blocks enumeration/takeover, and preserves fields before Admin approval', async () => {
  const srv = await startClaimSelfApp([
    makeBrokerProfile({ id: 'BRK-UNCLAIMED-1', phone: '9822011111' }),
    makeBrokerProfile({
      id: 'BRK-VERIFIED-OTP',
      name: 'Verified Partner',
      company: 'Existing Verified Firm',
      phone: '9822022222',
      whatsappPhone: '9822022222',
      verificationStatus: 'Verified',
    }),
    makeBrokerProfile({
      id: 'BRK-CLAIMED-2',
      phone: '9822033333',
      whatsappPhone: '9822033333',
      claimedByAccountId: 'acct-owner-existing',
      verificationStatus: 'Verified',
      claimStatus: 'Approved',
    }),
  ]);

  try {
    // 1. Unauthenticated -> 401
    const unauth = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '9822011111' }),
    });
    assert.equal(unauth.status, 401);

    // 2. Client role -> 403
    const clientRes = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer client-user',
      },
      body: JSON.stringify({}),
    });
    assert.equal(clientRes.status, 403);

    // 3. Broker with no account phone cannot supply body.phone to probe directory
    const noPhone = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-no-phone',
      },
      body: JSON.stringify({ phone: '9822011111' }),
    });
    assert.equal(noPhone.status, 400);
    assert.equal(((await noPhone.json()) as { code: string }).code, 'VERIFIED_PHONE_REQUIRED');

    // 4. Broker with own phone cannot pass a different body.phone to enumerate/hijack another broker
    const mismatch = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-other',
      },
      body: JSON.stringify({ phone: '9822011111' }),
    });
    assert.equal(mismatch.status, 403);
    assert.equal(((await mismatch.json()) as { code: string }).code, 'PHONE_MISMATCH');

    // 5. Email-authenticated broker claiming own phone does not mutate live fields or mark otpVerified=true
    const selfClaim = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-valid-email',
      },
      body: JSON.stringify({
        company: 'Proposed New Firm',
        reraNumber: 'A52100999999',
        email: 'new@broker.example',
        contactSharingEnabled: true,
        note: 'Please link my account',
      }),
    });
    assert.equal(selfClaim.status, 200);
    const selfBody = (await selfClaim.json()) as {
      ok: boolean;
      profile: { id: string; claimStatus: string; verificationStatus: string; name?: string; company?: string };
    };
    assert.equal(selfBody.ok, true);
    assert.equal(selfBody.profile.id, 'BRK-UNCLAIMED-1');
    assert.equal(selfBody.profile.claimStatus, 'Pending Review');
    assert.equal(selfBody.profile.verificationStatus, 'Pending Verification');
    assert.equal(selfBody.profile.name, undefined);
    assert.equal(selfBody.profile.company, undefined);

    const storedAfterClaim = srv.brokers.get('BRK-UNCLAIMED-1')!;
    assert.equal(storedAfterClaim.company, 'Original Advisory LLP');
    assert.equal(storedAfterClaim.email, 'original@broker.example');
    assert.equal(storedAfterClaim.reraNumber, 'A52100000001');
    assert.equal(storedAfterClaim.contactSharingEnabled, false);
    assert.equal(storedAfterClaim.claimRequest?.otpVerified, false);
    assert.equal(storedAfterClaim.claimRequest?.company, 'Proposed New Firm');
    assert.equal(storedAfterClaim.claimRequest?.contactSharingEnabled, true);

    // 6. OTP-authenticated broker claiming already-Verified profile preserves Verified status and sets otpVerified=true
    const otpClaim = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-valid-otp',
      },
      body: JSON.stringify({ company: 'OTP Proposed Firm' }),
    });
    assert.equal(otpClaim.status, 200);
    const storedOtp = srv.brokers.get('BRK-VERIFIED-OTP')!;
    assert.equal(storedOtp.verificationStatus, 'Verified');
    assert.equal(storedOtp.claimRequest?.otpVerified, true);

    // 7. Admin approval applies staged claimRequest updates cleanly
    const approveRes = await fetch(`${srv.base}/api/admin/brokers/BRK-UNCLAIMED-1/claim`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer admin-user',
      },
      body: JSON.stringify({ decision: 'Approved' }),
    });
    assert.equal(approveRes.status, 200);
    const approved = srv.brokers.get('BRK-UNCLAIMED-1')!;
    assert.equal(approved.claimedByAccountId, 'acct-broker-1');
    assert.equal(approved.verificationStatus, 'Verified');
    assert.equal(approved.company, 'Proposed New Firm');
    assert.equal(approved.reraNumber, 'A52100999999');
    assert.equal(approved.contactSharingEnabled, true);
  } finally {
    await srv.close();
  }
});

test('P1-02: Brokerage ledger API & PG row hydration wire 10%-25% TLC Connector commission and collection status', async () => {
  const store = createInMemoryBrokerageLedgerStore();
  let principal = {
    userId: 'staff-1',
    role: UserRole.COMMERCIAL_MANAGER,
    status: 'Active',
    tokenVerified: true,
  };
  const app = express();
  app.use(express.json());
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store,
      getPrincipal: () => principal,
    }),
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // Reject out-of-range Connector percentage (<10% or >25%)
    const badPct = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Connector Client',
        propertyCode: 'TLC-CONN-1',
        projectName: 'WTC Pune',
        transaction: 'Lease',
        dealValue: 300000,
        brokerageAmount: 35000,
        commissionModel: 'CONNECTOR_FLEX',
        connectorTerms: {
          agreedTlcPercent: 8,
          collectionMode: 'INDIVIDUAL_BROKER',
          listingBrokerBrokerageInr: 200000,
          cooperatingBrokerBrokerageInr: 150000,
        },
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(badPct.status, 400);

    // Valid 15% TLC Connector deal
    const okRes = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Connector Client',
        propertyCode: 'TLC-CONN-1',
        projectName: 'WTC Pune',
        location: 'Kharadi',
        transaction: 'Lease',
        dealValue: 300000,
        brokerageAmount: 52500,
        commissionModel: 'CONNECTOR_FLEX',
        connectorTerms: {
          agreedTlcPercent: 15,
          collectionMode: 'INDIVIDUAL_BROKER',
          listingBrokerBrokerageInr: 200000,
          cooperatingBrokerBrokerageInr: 150000,
        },
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(okRes.status, 201);
    const created = (await okRes.json()) as { deal: PersistentDealRecord };
    assert.equal(created.deal.commissionModel, 'CONNECTOR_FLEX');
    assert.equal(created.deal.connectorSplit?.listingBrokerReceivableInr, 30000);
    assert.equal(created.deal.connectorSplit?.cooperatingBrokerReceivableInr, 22500);
    assert.equal(created.deal.connectorSplit?.totalTlcReceivableInr, 52500);
    assert.equal(created.deal.connectorSplit?.listingBrokerDue, false);
    assert.equal(created.deal.connectorSplit?.cooperatingBrokerDue, false);
    assert.equal(created.deal.connectorSplit?.settlementWindowWorkingDays, 7);

    // Mark listing broker collected -> only listingBrokerDue becomes true
    const collectRes = await fetch(`${base}/api/crm/deals/${created.deal.id}/connector-collection`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ listingBrokerCollected: true }),
    });
    assert.equal(collectRes.status, 200);
    const collected = (await collectRes.json()) as { deal: PersistentDealRecord };
    assert.equal(collected.deal.connectorSplit?.listingBrokerDue, true);
    assert.equal(collected.deal.connectorSplit?.cooperatingBrokerDue, false);
    assert.equal(
      collected.deal.auditHistory.at(-1)?.action,
      'deal.connector_collection_updated',
    );

    // Non-staff Broker cannot mutate connector collection
    principal = {
      userId: 'brk-1',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    };
    const denied = await fetch(`${base}/api/crm/deals/${created.deal.id}/connector-collection`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cooperatingBrokerCollected: true }),
    });
    assert.equal(denied.status, 403);

    // Closed Lost zeroes Connector receivables and blocks collection toggles
    principal = {
      userId: 'staff-1',
      role: UserRole.COMMERCIAL_MANAGER,
      status: 'Active',
      tokenVerified: true,
    };
    const lostRes = await fetch(`${base}/api/crm/deals/${created.deal.id}/stage`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stage: 'Closed Lost' }),
    });
    assert.equal(lostRes.status, 200);
    const lostBody = (await lostRes.json()) as { deal: PersistentDealRecord };
    assert.equal(lostBody.deal.connectorSplit?.totalTlcReceivableInr, 0);
    assert.equal(lostBody.deal.connectorSplit?.listingBrokerDue, false);

    const blockedToggle = await fetch(`${base}/api/crm/deals/${created.deal.id}/connector-collection`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cooperatingBrokerCollected: true }),
    });
    assert.equal(blockedToggle.status, 400);

    // Postgres store row hydration restores connectorTerms + latest collection audit state
    const pgPoolMock = {
      query: async (sql: string) => {
        if (sql.includes('FROM public.tlc_crm_deals WHERE id = $1')) {
          return {
            rows: [
              {
                id: created.deal.id,
                lead_id: null,
                client_id: null,
                property_id: null,
                broker_id: null,
                client_name: created.deal.clientName,
                property_code: created.deal.propertyCode,
                project_name: created.deal.projectName,
                location: created.deal.location,
                transaction: created.deal.transaction,
                deal_value: created.deal.dealValue,
                brokerage_amount: created.deal.brokerageAmount,
                gst_included: false,
                brokerage_side: 'Owner',
                stage: 'Closed Won',
                expected_close_date: created.deal.expectedCloseDate,
                owner_name: '',
                assigned_to: 'staff-1',
                notes: '',
                updated_at: created.deal.updatedAt,
              },
            ],
          };
        }
        if (sql.includes('FROM public.tlc_crm_deal_receipts')) {
          return { rows: [] };
        }
        if (sql.includes('FROM public.tlc_crm_deal_audit')) {
          return {
            rows: collected.deal.auditHistory.map((a) => ({
              id: a.id,
              deal_id: a.dealId,
              action: a.action,
              actor_id: a.actorId,
              actor_role: a.actorRole,
              timestamp: a.timestamp,
              details: a.details,
            })),
          };
        }
        return { rows: [] };
      },
    };
    const pgStore = createPostgresBrokerageLedgerStore(pgPoolMock as never);
    const hydrated = await pgStore.getDeal(created.deal.id);
    assert.ok(hydrated);
    assert.equal(hydrated.commissionModel, 'CONNECTOR_FLEX');
    assert.equal(hydrated.connectorSplit?.agreedTlcPercent, 15);
    assert.equal(hydrated.connectorSplit?.listingBrokerCollected, true);
    assert.equal(hydrated.connectorSplit?.listingBrokerDue, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('R-01: Residential Exchange RBAC restricts access to verified active professionals and authorized staff only', () => {
  assert.equal(RESIDENTIAL_EXCHANGE_ROBOTS_HEADER, 'noindex, nofollow, noarchive');

  assert.equal(canAccessResidentialExchange(null), false);
  assert.equal(
    canAccessResidentialExchange({
      id: 'u1',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      tokenVerified: false as unknown as true,
    }),
    false,
  );

  for (const deniedRole of [
    UserRole.GUEST,
    UserRole.CLIENT,
    UserRole.OWNER,
    UserRole.READ_ONLY,
    UserRole.SALES_EXECUTIVE,
    UserRole.COMMERCIAL_MANAGER,
    UserRole.INVENTORY_MANAGER,
  ]) {
    assert.equal(
      canAccessResidentialExchange(
        { id: 'u-role', role: deniedRole, status: 'Active', tokenVerified: true },
        { verificationStatus: 'Verified', accessStatus: 'Active' },
      ),
      false,
      `Expected Residential Exchange denial for ${deniedRole}`,
    );
  }

  // Pending/unverified/suspended brokers & developers denied
  assert.equal(
    canAccessResidentialExchange(
      { id: 'brk-1', role: UserRole.BROKER, status: 'Pending Approval', tokenVerified: true },
      { verificationStatus: 'Verified', accessStatus: 'Active' },
    ),
    false,
  );
  assert.equal(
    canAccessResidentialExchange(
      { id: 'brk-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true },
      { verificationStatus: 'Pending Verification', accessStatus: 'Active' },
    ),
    false,
  );
  assert.equal(
    canAccessResidentialExchange(
      { id: 'dev-1', role: UserRole.DEVELOPER, status: 'Active', tokenVerified: true },
      { verificationStatus: 'Verified', accessStatus: 'Restricted' },
    ),
    false,
  );

  // Verified active Broker / Developer and authorized Residential / Admin staff allowed
  assert.equal(
    canAccessResidentialExchange(
      { id: 'brk-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true },
      { verificationStatus: 'Verified', accessStatus: 'Active' },
    ),
    true,
  );
  assert.equal(
    canAccessResidentialExchange(
      { id: 'dev-1', role: UserRole.DEVELOPER, status: 'Active', tokenVerified: true },
      { verificationStatus: 'Verified', accessStatus: 'Active' },
    ),
    true,
  );
  for (const allowedStaff of [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.RESIDENTIAL_MANAGER]) {
    assert.equal(
      canAccessResidentialExchange({ id: 'st-1', role: allowedStaff, status: 'Active', tokenVerified: true }),
      true,
    );
  }
});

test('DealPipelineScreen wires TLC Connector 10%-25% controls while keeping TLC Net Retained staff-gated', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const screen = fs.readFileSync(path.join(root, 'src/screens/DealPipelineScreen.tsx'), 'utf8');
  assert.match(screen, /CONNECTOR_FLEX/);
  assert.match(screen, /updateCrmDealConnectorCollection/);
  assert.match(screen, /TLC Connector \(10–25% Flexible\)/);
  assert.match(screen, /canViewTlcNetRevenue\s*&&[\s\S]*TLC Net Retained/);
});
