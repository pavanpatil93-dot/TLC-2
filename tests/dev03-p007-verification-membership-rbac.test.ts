import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { UserRole, type BrokerProfile } from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  RESIDENTIAL_EXCHANGE_ROBOTS_HEADER,
  createResidentialExchangeMiddleware,
  type AuthenticatedPrincipal,
} from '../server/roles.js';
import { projectBrokerProfile } from '../server/projections.js';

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

async function startBrokerTestApp(initialBrokers: BrokerProfile[]) {
  const brokers = new Map<string, BrokerProfile>(
    initialBrokers.map((b) => [b.id, structuredClone(b)]),
  );
  const audits: Array<Record<string, unknown>> = [];

  const principals: Record<string, AuthenticatedPrincipal> = {
    'broker-match': {
      id: 'acct-broker-match',
      email: 'match@broker.example',
      name: 'Matched Broker',
      phone: '9822011111',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'broker-new': {
      id: 'acct-broker-new',
      email: 'newbroker@broker.example',
      name: 'New Registered Broker',
      phone: '9822077777',
      company: 'New Wave Commercial',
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
    'super-admin-user': {
      id: 'acct-super-admin-1',
      email: 'superadmin@theleasingcompany.in',
      name: 'TLC Super Admin',
      phone: '9766880099',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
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
    'sales-staff': {
      id: 'acct-sales-1',
      email: 'sales@theleasingcompany.in',
      name: 'TLC Sales',
      phone: '9766880099',
      role: UserRole.COMMERCIAL_MANAGER,
      status: 'Active',
      division: 'Commercial',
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
      listProperties: async () => [],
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
    principals,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('P0-07: Broker verification evidence lifecycle, fail-closed validation, admin approval/rejection, and projection isolation', async () => {
  const srv = await startBrokerTestApp([
    makeBrokerProfile({ id: 'BRK-MATCH-1', phone: '9822011111', whatsappPhone: '9822011111' }),
    makeBrokerProfile({ id: 'BRK-REJECT-1', phone: '9822088888', whatsappPhone: '9822088888' }),
  ]);

  try {
    // 1. Unsafe or malformed verification evidence fails closed with 400
    const badEvidence = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-match',
      },
      body: JSON.stringify({
        verificationEvidence: {
          evidenceType: 'MahaRERA Certificate',
          evidenceReference: 'A52100028491',
          documentUrl: 'javascript:alert(1)',
        },
      }),
    });
    assert.equal(badEvidence.status, 400);
    assert.equal(((await badEvidence.json()) as { code: string }).code, 'INVALID_VERIFICATION_EVIDENCE');

    // 2. Valid claim-self with evidence stages inside claimRequest without pre-approving
    const goodClaim = await fetch(`${srv.base}/api/brokers/claim-self`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-match',
      },
      body: JSON.stringify({
        company: 'Kharadi Commercial Desk',
        reraNumber: 'A52100028491',
        gstNumber: '27aabcu9603r1zm',
        verificationEvidence: {
          evidenceType: 'MahaRERA Certificate',
          evidenceReference: 'A52100028491',
          gstNumber: '27aabcu9603r1zm',
          documentName: 'rera-cert.pdf',
          documentUrl: 'https://example.com/certs/rera-cert.pdf',
        },
      }),
    });
    assert.equal(goodClaim.status, 200);
    const pendingStored = srv.brokers.get('BRK-MATCH-1')!;
    assert.equal(pendingStored.verificationStatus, 'Pending Verification');
    assert.equal(pendingStored.claimRequest?.verificationEvidence?.evidenceType, 'MahaRERA Certificate');
    assert.equal(pendingStored.claimRequest?.gstNumber, '27AABCU9603R1ZM');

    // 3. GET /api/brokers/me exposes pendingClaim to the claimant only
    const meRes = await fetch(`${srv.base}/api/brokers/me`, {
      headers: { authorization: 'Bearer broker-match' },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as {
      ok: boolean;
      profile: BrokerProfile | null;
      pendingClaim: { id: string; claimStatus: string } | null;
      membership: { tier: string; activeListingLimit: number; paidActivationEnabled: boolean };
    };
    assert.equal(meBody.ok, true);
    assert.equal(meBody.profile, null);
    assert.equal(meBody.pendingClaim?.id, 'BRK-MATCH-1');
    assert.equal(meBody.membership.tier, 'Free');
    assert.equal(meBody.membership.activeListingLimit, 50);
    assert.equal(meBody.membership.paidActivationEnabled, false);

    // 4. Other broker cannot see BRK-MATCH-1 via /api/brokers/me
    const otherMe = await fetch(`${srv.base}/api/brokers/me`, {
      headers: { authorization: 'Bearer broker-other' },
    });
    const otherMeBody = (await otherMe.json()) as { pendingClaim: unknown; profile: unknown };
    assert.equal(otherMeBody.pendingClaim, null);
    assert.equal(otherMeBody.profile, null);

    // 5. Newly registered broker without directory row can submit verification evidence via POST /api/brokers/me/verification
    const newVerif = await fetch(`${srv.base}/api/brokers/me/verification`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-new',
      },
      body: JSON.stringify({
        verificationEvidence: {
          evidenceType: 'Visiting Card',
          evidenceReference: 'New Wave Commercial · Partner Card',
          documentName: 'card.png',
          documentUrl: 'data:image/png;base64,iVBORw0KGgo=',
        },
      }),
    });
    assert.equal(newVerif.status, 200);
    const newVerifBody = (await newVerif.json()) as {
      ok: boolean;
      profile: { id: string; claimStatus: string; verificationStatus: string };
    };
    assert.equal(newVerifBody.ok, true);
    assert.equal(newVerifBody.profile.claimStatus, 'Pending Review');
    assert.equal(newVerifBody.profile.verificationStatus, 'Pending Verification');

    // 6. Admin approves BRK-MATCH-1 -> promotes verificationEvidence and GST
    const approveRes = await fetch(`${srv.base}/api/admin/brokers/BRK-MATCH-1/claim`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer admin-user',
      },
      body: JSON.stringify({ decision: 'Approved' }),
    });
    assert.equal(approveRes.status, 200);
    const approved = srv.brokers.get('BRK-MATCH-1')!;
    assert.equal(approved.verificationStatus, 'Verified');
    assert.equal(approved.gstNumber, '27AABCU9603R1ZM');
    assert.equal(approved.verificationEvidence?.evidenceType, 'MahaRERA Certificate');

    // 7. Admin rejects BRK-REJECT-1 with reason -> records claimRejectionReason
    const rejectRes = await fetch(`${srv.base}/api/admin/brokers/BRK-REJECT-1/claim`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer admin-user',
      },
      body: JSON.stringify({ decision: 'Rejected', reason: 'MahaRERA certificate blurred' }),
    });
    assert.equal(rejectRes.status, 200);
    const rejected = srv.brokers.get('BRK-REJECT-1')!;
    assert.equal(rejected.claimStatus, 'Rejected');
    assert.equal(rejected.claimRejectionReason, 'MahaRERA certificate blurred');

    // 8. Projection strips private billing/evidence fields from unrelated brokers
    const projectedOther = projectBrokerProfile(approved, srv.principals['broker-other']);
    assert.equal(projectedOther.verificationEvidence, undefined);
    assert.equal(projectedOther.membershipTier, undefined);
    assert.equal(projectedOther.contactCreditsBalance, undefined);
    assert.equal(projectedOther.creditLedger, undefined);
  } finally {
    await srv.close();
  }
});

test('P1-01: Broker memberships & approve-only contact-credit ledger enforce Finance/Admin RBAC and non-negative balances', async () => {
  const srv = await startBrokerTestApp([
    makeBrokerProfile({
      id: 'BRK-UNVERIFIED',
      claimedByAccountId: 'acct-broker-new',
      verificationStatus: 'Pending Verification',
      accessStatus: 'Active',
    }),
    makeBrokerProfile({
      id: 'BRK-VERIFIED',
      claimedByAccountId: 'acct-broker-match',
      verificationStatus: 'Verified',
      accessStatus: 'Active',
      claimStatus: 'Approved',
    }),
  ]);

  try {
    // 1. Unverified broker cannot request paid membership tier
    const unverifiedReq = await fetch(`${srv.base}/api/brokers/membership/request`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-new',
      },
      body: JSON.stringify({ tier: 'Basic' }),
    });
    assert.equal(unverifiedReq.status, 400);
    assert.equal(((await unverifiedReq.json()) as { code: string }).code, 'VERIFICATION_REQUIRED');

    // 2. Verified broker submits upgrade request -> Pending Admin Approval, zero auto-activation
    const reqBasic = await fetch(`${srv.base}/api/brokers/membership/request`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer broker-match',
      },
      body: JSON.stringify({ tier: 'Basic', note: 'Need 20 contact credits' }),
    });
    assert.equal(reqBasic.status, 201);
    const reqBody = (await reqBasic.json()) as {
      ok: boolean;
      paidActivationEnabled: boolean;
      membershipRequest: { status: string; requestedTier: string };
    };
    assert.equal(reqBody.paidActivationEnabled, false);
    assert.equal(reqBody.membershipRequest.status, 'Pending Admin Approval');
    assert.equal(reqBody.membershipRequest.requestedTier, 'Basic');
    assert.equal(srv.brokers.get('BRK-VERIFIED')?.membershipTier, undefined);
    assert.equal(srv.brokers.get('BRK-VERIFIED')?.contactCreditsBalance, undefined);

    // 3. Broker & non-Finance sales staff cannot self-approve or grant credits
    for (const token of ['broker-match', 'sales-staff']) {
      const denied = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/membership`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision: 'Approved', tier: 'Basic', reason: 'Attempt' }),
      });
      assert.equal(denied.status, 403);
    }

    // 4. Super Admin approves Basic tier -> allocates 20 credits and writes ledger entry
    const superAdminApprove = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/membership`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer super-admin-user',
      },
      body: JSON.stringify({
        decision: 'Approved',
        tier: 'Basic',
        reason: 'Offline NEFT verified for Basic plan',
      }),
    });
    assert.equal(superAdminApprove.status, 200);
    const updated = srv.brokers.get('BRK-VERIFIED')!;
    assert.equal(updated.membershipTier, 'Basic');
    assert.equal(updated.contactCreditsBalance, 20);
    assert.equal(updated.creditLedger?.length, 1);
    assert.equal(updated.creditLedger?.[0].entryType, 'Tier Allocation');

    // 5. Over-debiting credits fails closed with 400 INSUFFICIENT_CONTACT_CREDITS
    const overDebit = await fetch(`${srv.base}/api/admin/brokers/BRK-VERIFIED/membership`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer admin-user',
      },
      body: JSON.stringify({
        deltaCredits: -25,
        reason: 'Excess debit test',
      }),
    });
    assert.equal(overDebit.status, 400);
    assert.equal(((await overDebit.json()) as { code: string }).code, 'INSUFFICIENT_CONTACT_CREDITS');
    assert.equal(srv.brokers.get('BRK-VERIFIED')?.contactCreditsBalance, 20);
  } finally {
    await srv.close();
  }
});

test('R-01: createResidentialExchangeMiddleware enforces auth, verified broker/developer gating, and X-Robots-Tag', async () => {
  let activePrincipal: AuthenticatedPrincipal | null = null;
  let profile: { verificationStatus?: string; accessStatus?: string } | null = null;

  const app = express();
  app.use((req, _res, next) => {
    req.principal = activePrincipal ?? undefined;
    next();
  });
  app.get(
    '/api/residential/exchange',
    createResidentialExchangeMiddleware(async () => profile),
    (_req, res) => {
      res.json({ ok: true, items: [] });
    },
  );

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const anon = await fetch(`${base}/api/residential/exchange`);
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get('x-robots-tag'), RESIDENTIAL_EXCHANGE_ROBOTS_HEADER);

    activePrincipal = {
      id: 'acct-b1',
      email: 'b1@example.com',
      name: 'Unverified Broker',
      phone: '9822011111',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    };
    profile = { verificationStatus: 'Pending Verification', accessStatus: 'Active' };
    const unverified = await fetch(`${base}/api/residential/exchange`);
    assert.equal(unverified.status, 403);
    assert.equal(unverified.headers.get('x-robots-tag'), RESIDENTIAL_EXCHANGE_ROBOTS_HEADER);

    profile = { verificationStatus: 'Verified', accessStatus: 'Active' };
    const verified = await fetch(`${base}/api/residential/exchange`);
    assert.equal(verified.status, 200);
    assert.equal(verified.headers.get('x-robots-tag'), RESIDENTIAL_EXCHANGE_ROBOTS_HEADER);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('DEV03-P007 UI & Store wiring contracts connect Broker self-claim, verification evidence, and memberships', () => {
  const root = process.cwd();
  const storeSrc = fs.readFileSync(path.join(root, 'src/store/useTlcStore.ts'), 'utf8');
  const modalsSrc = fs.readFileSync(path.join(root, 'src/components/BrokerNetworkModals.tsx'), 'utf8');
  const roleDashSrc = fs.readFileSync(path.join(root, 'src/screens/RoleDashboardScreen.tsx'), 'utf8');
  const connectSrc = fs.readFileSync(path.join(root, 'src/screens/TlcConnectScreen.tsx'), 'utf8');

  assert.match(storeSrc, /tlcApi\.claimSelfBroker\(/);
  assert.match(modalsSrc, /verificationEvidence/);
  assert.match(modalsSrc, /MahaRERA Certificate/);
  assert.match(roleDashSrc, /getMyBrokerProfile/);
  assert.match(roleDashSrc, /submitMyBrokerVerification/);
  assert.match(roleDashSrc, /requestBrokerMembershipUpgrade/);
  assert.match(connectSrc, /adminUpdateBrokerMembership/);
  assert.match(connectSrc, /verificationEvidence/);
});
