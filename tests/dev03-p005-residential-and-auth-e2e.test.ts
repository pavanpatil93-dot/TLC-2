import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import {
  createInMemoryResidentialExchangeStore,
  createResidentialExchangeRouter,
} from '../server/residentialExchangeRoute.js';

async function withResidentialServer(fn: (baseUrl: string) => Promise<void>) {
  const store = createInMemoryResidentialExchangeStore([
    {
      id: 'resi-agg-1',
      exchangeSegment: 'Residential Rental Exchange',
      projectId: 'prj-resi-1',
      projectName: 'EON Waterfront Residences (Observation)',
      location: 'Kharadi',
      configuration: '3 BHK',
      furnishing: 'Semi-Furnished',
      observationCount: 14,
      activeBrokerCount: 5,
      avgAreaSqFt: 1650,
      minAskingInr: 55000,
      medianAskingInr: 62000,
      maxAskingInr: 72000,
      lastObservedDate: '2026-12-20',
      status: 'Historical Asking Aggregate (Unverified - No Individual Listing)',
      isHistoricalObservation: true,
      confirmedAvailable: false,
    },
  ]);
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const raw = req.header('x-test-principal');
    if (raw) {
      (req as express.Request & { principal?: AuthenticatedPrincipal }).principal = JSON.parse(
        raw,
      ) as AuthenticatedPrincipal;
    }
    next();
  });
  app.use(
    '/api/residential-exchange',
    createResidentialExchangeRouter({
      store,
      resolveProfile: async (principal) => {
        if (principal.id === 'broker-verified' || principal.id === 'dev-verified') {
          return { verificationStatus: 'Verified', accessStatus: 'Active' };
        }
        if (principal.id === 'broker-unverified') {
          return { verificationStatus: 'Pending Verification', accessStatus: 'Registered' };
        }
        return null;
      },
    }),
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('Private Residential Exchange enforces RBAC, X-Robots-Tag noindex, historical aggregate labeling & requirements', async () => {
  await withResidentialServer(async (baseUrl) => {
    // 1. Anonymous blocked 401 with noindex header
    const anon = await fetch(`${baseUrl}/api/residential-exchange/aggregates`);
    assert.equal(anon.status, 401);
    assert.match(anon.headers.get('x-robots-tag') || '', /noindex/i);

    // 2. Client and Unverified Broker blocked 403
    const clientRes = await fetch(`${baseUrl}/api/residential-exchange/aggregates`, {
      headers: {
        'x-test-principal': JSON.stringify({
          id: 'client-1',
          name: 'Client',
          role: UserRole.CLIENT,
          status: 'Active',
          tokenVerified: true,
        }),
      },
    });
    assert.equal(clientRes.status, 403);

    const unverifiedBrokerRes = await fetch(`${baseUrl}/api/residential-exchange/aggregates`, {
      headers: {
        'x-test-principal': JSON.stringify({
          id: 'broker-unverified',
          name: 'Unverified Broker',
          role: UserRole.BROKER,
          status: 'Active',
          tokenVerified: true,
        }),
      },
    });
    assert.equal(unverifiedBrokerRes.status, 403);

    // 3. Verified Broker succeeds with historical-observation flags & noindex
    const verifiedBroker = {
      id: 'broker-verified',
      name: 'Verified Broker',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    };
    const okAgg = await fetch(`${baseUrl}/api/residential-exchange/aggregates?location=Kharadi`, {
      headers: { 'x-test-principal': JSON.stringify(verifiedBroker) },
    });
    assert.equal(okAgg.status, 200);
    assert.match(okAgg.headers.get('x-robots-tag') || '', /noindex/i);
    const aggData = (await okAgg.json()) as {
      ok: boolean;
      noindex: boolean;
      items: Array<{ isHistoricalObservation: boolean; confirmedAvailable: boolean }>;
    };
    assert.equal(aggData.ok, true);
    assert.equal(aggData.noindex, true);
    assert.equal(aggData.items.length, 1);
    assert.equal(aggData.items[0].isHistoricalObservation, true);
    assert.equal(aggData.items[0].confirmedAvailable, false);

    // 4. Verified Developer can post and read private residential requirement
    const verifiedDev = {
      id: 'dev-verified',
      name: 'Verified Developer',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const postReq = await fetch(`${baseUrl}/api/residential-exchange/requirements`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-principal': JSON.stringify(verifiedDev),
      },
      body: JSON.stringify({
        title: '3 BHK Resale Requirement in Kharadi',
        transactionType: 'Sale',
        location: 'Kharadi',
        configuration: '3 BHK',
        budgetMax: 21000000,
      }),
    });
    assert.equal(postReq.status, 201);

    const listReq = await fetch(`${baseUrl}/api/residential-exchange/requirements`, {
      headers: { 'x-test-principal': JSON.stringify(verifiedBroker) },
    });
    assert.equal(listReq.status, 200);
    const reqData = (await listReq.json()) as {
      count: number;
      items: Array<{ id: string; status: string }>;
    };
    assert.equal(reqData.count, 1);

    // 5. R-05: Verified Broker posts matching Lease requirement & triggers automatic aggregate + peer matching
    const leaseReqRes = await fetch(`${baseUrl}/api/residential-exchange/requirements`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-principal': JSON.stringify(verifiedBroker),
      },
      body: JSON.stringify({
        title: '3 BHK Lease for IT Executive in Kharadi',
        transactionType: 'Lease',
        location: 'Kharadi',
        configuration: '3 BHK',
        budgetMax: 70000,
      }),
    });
    assert.equal(leaseReqRes.status, 201);
    const leaseCreated = (await leaseReqRes.json()) as {
      requirement: { id: string };
      matchPreview: {
        totalMatches: number;
        aggregateMatches: Array<{
          matchScore: number;
          aggregate: { projectName: string; isHistoricalObservation: boolean; confirmedAvailable: boolean };
        }>;
      };
    };
    assert.equal(leaseCreated.matchPreview.aggregateMatches.length, 1);
    assert.equal(leaseCreated.matchPreview.aggregateMatches[0].aggregate.isHistoricalObservation, true);
    assert.equal(leaseCreated.matchPreview.aggregateMatches[0].aggregate.confirmedAvailable, false);
    assert.ok(leaseCreated.matchPreview.aggregateMatches[0].matchScore >= 85);

    const matchEndpointRes = await fetch(
      `${baseUrl}/api/residential-exchange/requirements/${leaseCreated.requirement.id}/matches`,
      { headers: { 'x-test-principal': JSON.stringify(verifiedBroker) } },
    );
    assert.equal(matchEndpointRes.status, 200);
    assert.match(matchEndpointRes.headers.get('x-robots-tag') || '', /noindex/i);
    const matchBody = (await matchEndpointRes.json()) as {
      noindex: boolean;
      aggregateMatches: Array<{ matchReasons: string[] }>;
    };
    assert.equal(matchBody.noindex, true);
    assert.equal(matchBody.aggregateMatches.length, 1);

    // 6. Cross-account status update blocked (403); creator can close own requirement
    const crossPatch = await fetch(
      `${baseUrl}/api/residential-exchange/requirements/${leaseCreated.requirement.id}`,
      {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-test-principal': JSON.stringify(verifiedDev),
        },
        body: JSON.stringify({ status: 'Closed' }),
      },
    );
    assert.equal(crossPatch.status, 403);

    const ownPatch = await fetch(
      `${baseUrl}/api/residential-exchange/requirements/${leaseCreated.requirement.id}`,
      {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-test-principal': JSON.stringify(verifiedBroker),
        },
        body: JSON.stringify({ status: 'Closed' }),
      },
    );
    assert.equal(ownPatch.status, 200);
    assert.equal(((await ownPatch.json()) as { requirement: { status: string } }).requirement.status, 'Closed');
  });
});

test('AuthModal omits unsupported mobile OTP login and RoleDashboardScreen preserves all role dashboards', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const authModal = fs.readFileSync(path.join(root, 'src/components/AuthModal.tsx'), 'utf8');
  assert.doesNotMatch(authModal, /Send OTP|Verify OTP|mobile OTP login/i);

  const dashboard = fs.readFileSync(path.join(root, 'src/screens/RoleDashboardScreen.tsx'), 'utf8');
  assert.match(dashboard, /roleCategory === 'broker'/);
  assert.match(dashboard, /roleCategory === 'owner'/);
  assert.match(dashboard, /UserRole\.DEVELOPER/);
  assert.match(dashboard, /roleCategory === 'client'/);
});
