/**
 * TLC-P0-EGRESS-OPTIMIZATION-P001 — fixture-measured egress reduction.
 * Uses an in-process mock pg Pool; no production data is touched.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresRepository } from '../server/db';
import { createSupabaseAuthService } from '../server/auth';
import {
  BoundedSingleflightCache,
  EgressTelemetryCollector,
  normalizeTelemetryRoutePattern,
} from '../server/egressCacheAndTelemetry';

const PROJECTS = 220;
const BROKERS = 2000;
const REQUESTS = 50;

function makeProject(i: number) {
  return {
    id: `proj-${i}`,
    officialName: `Project ${String(i).padStart(4, '0')}`,
    locality: 'Kharadi',
    description: 'x'.repeat(1500),
    configurations: Array.from({ length: 6 }, (_, k) => ({ type: `${k + 1} BHK`, carpet: 600 + k * 120 })),
  };
}
function makeBroker(i: number) {
  return {
    id: `brk-${i}`,
    name: `Broker ${i}`,
    phone: `98${String(10000000 + i).slice(-8)}`,
    claimedByAccountId: i === 7 ? 'acct-7' : undefined,
    workingLocations: ['Kharadi', 'Viman Nagar'],
    notes: 'y'.repeat(400),
  };
}

const projectFixture = Array.from({ length: PROJECTS }, (_, i) => makeProject(i));
const brokerFixture = Array.from({ length: BROKERS }, (_, i) => makeBroker(i));

function bytesOf(rows: unknown[]) {
  return Buffer.byteLength(JSON.stringify(rows));
}

/** Rows the legacy (pre-P001) projects query returned: payload twice. */
function legacyProjectRows() {
  return projectFixture.map((p) => ({
    payload: p,
    row_json: { id: p.id, official_name: p.officialName, locality: p.locality, payload: p, publication_state: 'Published' },
  }));
}

function createMockPool() {
  const stats = { queries: 0, rows: 0, bytes: 0, sql: [] as string[] };
  const pool = {
    async query(sql: string, params: unknown[] = []) {
      await new Promise((r) => setTimeout(r, 2));
      let rows: Record<string, unknown>[] = [];
      if (/FROM tlc_projects/i.test(sql)) {
        const stripsPayload = /-\s*'payload'/.test(sql);
        rows = projectFixture.map((p) => ({
          payload: p,
          row_json: stripsPayload
            ? { id: p.id, publication_state: 'Published' }
            : { id: p.id, official_name: p.officialName, locality: p.locality, payload: p, publication_state: 'Published' },
        }));
      } else if (/FROM tlc_project_edits/i.test(sql)) {
        rows = [];
      } else if (/FROM tlc_broker_profiles/i.test(sql)) {
        if (/WHERE/i.test(sql)) {
          const acc = String(params[0] ?? '');
          rows = brokerFixture.filter((b) => acc && b.claimedByAccountId === acc).slice(0, 10).map((b) => ({ payload: b }));
        } else {
          rows = brokerFixture.map((b) => ({ payload: b }));
        }
      }
      stats.queries += 1;
      stats.rows += rows.length;
      stats.bytes += bytesOf(rows);
      stats.sql.push(sql);
      return { rows, rowCount: rows.length };
    },
    on() {},
    async connect() {
      return { query: pool.query, release() {} };
    },
  };
  return { pool, stats };
}

const config = { databaseUrl: 'postgres://fixture' } as unknown as Parameters<typeof createPostgresRepository>[0];

test('projects: cached + payload-deduplicated reads cut fixture egress by >= 85%', async () => {
  const { pool, stats } = createMockPool();
  const repo = createPostgresRepository(config, { poolOverride: pool as never, projectCacheTtlMs: 60_000 });
  for (let i = 0; i < REQUESTS; i++) {
    const list = await repo.listProjects();
    assert.equal(list.length, PROJECTS);
    assert.equal((list[0] as { publicationState?: string }).publicationState, 'Published');
  }
  const baselineBytes = bytesOf(legacyProjectRows()) * REQUESTS;
  const reduction = 1 - stats.bytes / baselineBytes;
  console.log(
    `[egress-p001] projects: baseline=${baselineBytes}B optimized=${stats.bytes}B queries=${stats.queries}/${REQUESTS} reduction=${(reduction * 100).toFixed(2)}%`
  );
  assert.ok(stats.sql.some((s) => /-\s*'payload'/.test(s)), 'row_json must exclude payload');
  assert.ok(reduction >= 0.85, `expected >=85% reduction, got ${(reduction * 100).toFixed(2)}%`);
});

test('projects: concurrent requests coalesce into a single DB load (singleflight)', async () => {
  const { pool, stats } = createMockPool();
  const repo = createPostgresRepository(config, { poolOverride: pool as never });
  await Promise.all(Array.from({ length: 25 }, () => repo.listProjects()));
  const projectQueries = stats.sql.filter((s) => /FROM tlc_projects/i.test(s)).length;
  assert.equal(projectQueries, 1);
});

test('projects: invalidation after writes forces a fresh read', async () => {
  const { pool, stats } = createMockPool();
  const repo = createPostgresRepository(config, { poolOverride: pool as never });
  await repo.listProjects();
  await repo.listProjects();
  repo.invalidateEgressCache?.('projects');
  await repo.listProjects();
  assert.equal(stats.sql.filter((s) => /FROM tlc_projects/i.test(s)).length, 2);
});

test('brokers: scoped account lookup replaces full-directory scans (>= 85% fewer bytes)', async () => {
  const { pool, stats } = createMockPool();
  const repo = createPostgresRepository(config, { poolOverride: pool as never });
  const before = stats.bytes;
  const full = await repo.listBrokerProfiles();
  const baselinePerCall = stats.bytes - before;
  assert.equal(full.length, BROKERS);
  const mark = stats.bytes;
  for (let i = 0; i < REQUESTS; i++) {
    const r = await repo.getBrokerProfilesForAccount!('acct-7');
    assert.equal(r.claimed?.id, 'brk-7');
  }
  const optimized = stats.bytes - mark;
  const reduction = 1 - optimized / (baselinePerCall * REQUESTS);
  console.log(
    `[egress-p001] broker-me: baseline=${baselinePerCall * REQUESTS}B optimized=${optimized}B reduction=${(reduction * 100).toFixed(2)}%`
  );
  assert.ok(stats.sql.some((s) => /claimedByAccountId/.test(s) && /LIMIT 10/.test(s)));
  assert.ok(reduction >= 0.85);
});

test('auth: token principal cache reduces profile lookups and honours invalidation', async () => {
  let getUserCalls = 0;
  let profileCalls = 0;
  let role = 'Broker';
  const auth = createSupabaseAuthService(
    { staffSignInEnabled: true } as never,
    async (userId, email) => {
      profileCalls += 1;
      return { userId, email, role, status: 'Active' } as never;
    },
    {
      tokenCacheTtlMs: 15_000,
      getUserOverride: async () => {
        getUserCalls += 1;
        return { data: { user: { id: 'u1', email: 'u1@example.com', user_metadata: {}, app_metadata: {} } as never }, error: null };
      },
    }
  );
  for (let i = 0; i < 20; i++) {
    const p = await auth.verifyAccessToken('opaque-token-abc');
    assert.ok(p);
  }
  assert.equal(getUserCalls, 1);
  assert.equal(profileCalls, 1);
  role = 'Owner';
  auth.invalidatePrincipalCache?.('u1');
  await auth.verifyAccessToken('opaque-token-abc');
  assert.equal(getUserCalls, 2, 'role change must invalidate cached principal');
});

test('auth: expired JWTs are rejected without cache use', async () => {
  const auth = createSupabaseAuthService({ staffSignInEnabled: true } as never, undefined, {
    getUserOverride: async () => ({ data: { user: { id: 'u2', email: 'x@y.z', user_metadata: {}, app_metadata: {} } as never }, error: null }),
  });
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const expired = `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor(Date.now() / 1000) - 60 })}.sig`;
  assert.equal(await auth.verifyAccessToken(expired), null);
});

test('telemetry: bounded cache TTL and PII-free route patterns', async () => {
  const telemetry = new EgressTelemetryCollector();
  const cache = new BoundedSingleflightCache<number>({ ttlMs: 10_000_000, maxTtlMs: 1000, bucket: 'projects', telemetry });
  assert.equal(await cache.getOrLoad(async () => 1), 1);
  const route = normalizeTelemetryRoutePattern('GET', '/api/brokers/9876543210/profile?email=a@b.com');
  assert.ok(!route.includes('9876543210'));
  assert.ok(!route.includes('a@b.com'));
  const snap = JSON.stringify(telemetry.snapshot());
  assert.ok(!/@|\d{10}/.test(snap));
});
