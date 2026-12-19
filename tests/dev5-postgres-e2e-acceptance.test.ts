import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { Pool } from 'pg';
import { loadServerConfig } from '../server/config.js';
import { createPostgresRepository } from '../server/db.js';
import { createTlcApiApp } from '../server/app.js';
import { createPostgresProjectCleanupRepository } from '../server/projectCleanupPostgres.js';
import type { AuthService } from '../server/auth.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import {
  AreaRateBasis,
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import { formatProjectForWhatsApp, formatPropertyForWhatsApp } from '../src/utils/whatsapp.js';

const PG_ADMIN_URL =
  process.env.TLC_DISPOSABLE_PG_ADMIN_URL ||
  'postgresql://postgres:tlc_disposable_pg@127.0.0.1:5432/postgres';
const TEST_DB_NAME = 'tlc_dev5_acceptance';
const TEST_APP_USER = 'tlc_app_pool';
const TEST_APP_PASS = 'tlc_app_pool_fixture';
const PG_APP_URL = `postgresql://${TEST_APP_USER}:${TEST_APP_PASS}@127.0.0.1:5432/${TEST_DB_NAME}`;
const PG_DB_SUPER_URL = `postgresql://postgres:tlc_disposable_pg@127.0.0.1:5432/${TEST_DB_NAME}`;

const ROOT = process.cwd();
const readSql = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

async function isDisposablePgReachable(): Promise<boolean> {
  if (process.env.TLC_SKIP_DISPOSABLE_PG === '1') return false;
  const probe = new Pool({ connectionString: PG_ADMIN_URL, connectionTimeoutMillis: 2500, ssl: false });
  try {
    const res = await probe.query('SELECT 1 AS ok');
    return res.rows[0]?.ok === 1;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

test('DEV 5 unified PostgreSQL 16 schema validation and Priorities 1-4 full HTTP acceptance', async (t) => {
  if (!(await isDisposablePgReachable())) {
    t.skip('Disposable PostgreSQL 16 not running on 127.0.0.1:5432');
    return;
  }

  // 1. Provision isolated disposable database with Supabase-equivalent roles (anon, authenticated, service_role, auth.uid())
  const adminPool = new Pool({ connectionString: PG_ADMIN_URL, ssl: false });
  try {
    await adminPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${TEST_APP_USER}') THEN
          CREATE ROLE ${TEST_APP_USER} LOGIN PASSWORD '${TEST_APP_PASS}';
        END IF;
      END $$;
    `);
    await adminPool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB_NAME}' AND pid <> pg_backend_pid()`
    );
    await adminPool.query(`DROP DATABASE IF EXISTS ${TEST_DB_NAME}`);
    await adminPool.query(`CREATE DATABASE ${TEST_DB_NAME} OWNER ${TEST_APP_USER}`);
  } finally {
    await adminPool.end();
  }

  const superPool = new Pool({ connectionString: PG_DB_SUPER_URL, ssl: false });
  const appPool = new Pool({ connectionString: PG_APP_URL, ssl: false });

  try {
    await superPool.query(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT '00000000-0000-0000-0000-000000000000'::uuid;
      $$;
      CREATE SCHEMA IF NOT EXISTS tlc_metrics AUTHORIZATION ${TEST_APP_USER};
      GRANT ALL ON SCHEMA public TO ${TEST_APP_USER};
      GRANT ALL ON SCHEMA tlc_metrics TO ${TEST_APP_USER};
      GRANT USAGE ON SCHEMA auth TO ${TEST_APP_USER};
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO ${TEST_APP_USER};
    `);

    // Apply baseline SUPABASE_SCHEMA_REFERENCE.sql BEFORE new migrations to test fail-closed behavior!
    await appPool.query(readSql('docs/SUPABASE_SCHEMA_REFERENCE.sql'));

    // Seed active principals in tlc_user_profiles
    const seedUsers = [
      ['super-1', 'pawan@theleasingcompany.in', 'Pawan Super Admin', '9822000001', UserRole.SUPER_ADMIN, 'Active'],
      ['admin-2', 'admin2@theleasingcompany.in', 'TLC Second Admin', '9822000002', UserRole.ADMIN, 'Active'],
      ['comm-mgr-1', 'manager@theleasingcompany.in', 'Commercial Manager', '9822000003', UserRole.COMMERCIAL_MANAGER, 'Active'],
      ['broker-a', 'brokera@partner.in', 'Broker Alpha', '9822000011', UserRole.BROKER, 'Active'],
      ['broker-b', 'brokerb@partner.in', 'Broker Beta', '9822000012', UserRole.BROKER, 'Active'],
      ['owner-1', 'owner1@landlord.in', 'Owner One', '9822000021', UserRole.OWNER, 'Active'],
      ['client-1', 'client1@corp.in', 'Corporate Client', '9822000031', UserRole.CLIENT, 'Active'],
    ] as const;

    for (const [uid, email, name, phone, role, status] of seedUsers) {
      await appPool.query(
        `INSERT INTO public.tlc_user_profiles (user_id, email, name, phone, role, status)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [uid, email, name, phone, role, status]
      );
    }

    // Seed 3 commercial projects and 1 verified commercial property
    const prjOrphan: DirectoryProject = {
      id: 'prj-cp-orphan',
      officialName: 'Orphan Business Hub',
      developerName: 'Orphan Builders',
      developerId: 'dev-1',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'East',
      locality: 'Viman Nagar',
      reraNumber: 'P52100011111',
      verificationStatus: 'Verified',
      constructionStatus: 'Ready to Move',
    };
    const prjLinked: DirectoryProject = {
      ...prjOrphan,
      id: 'prj-cp-0197',
      officialName: 'Gera Imperium Alpha',
      developerName: 'Gera Developments',
      locality: 'Kharadi',
      reraNumber: 'P52100022222',
    };
    const prjGpt: DirectoryProject & { provenance?: string } = {
      ...prjOrphan,
      id: 'TLC-PRJ-GPT-1',
      officialName: 'AI Enriched Tower',
      locality: 'Baner',
      provenance: 'chatgpt',
    };

    for (const p of [prjOrphan, prjLinked, prjGpt]) {
      await appPool.query(
        `INSERT INTO public.tlc_projects (id, official_name, location, payload)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [p.id, p.officialName, p.locality, JSON.stringify(p)]
      );
    }

    const liveProp: PropertyItem = {
      id: 'prop-live-0043',
      propertyCode: 'CRI-0043',
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectId: prjLinked.id,
      projectName: prjLinked.officialName,
      location: 'Kharadi',
      propertyType: 'Office',
      carpetAreaSqFt: 1200,
      builtUpAreaSqFt: 1600,
      priceOrRent: 144000,
      rent: 144000,
      priceSale: null,
      askingPriceUnit: 'INR',
      priceMode: 'public',
      priceVisibility: 'Public',
      furnishing: 'Furnished',
      floor: '5th Floor',
      unitNumber: 'CONFIDENTIAL-504',
      ownerName: 'CONFIDENTIAL-OWNER-NAME',
      ownerPhone: '9890098900',
      brokerName: 'CONFIDENTIAL-BROKER',
      brokerPhone: '9890011111',
      remarks: 'CONFIDENTIAL-INTERNAL-REMARK',
      source: 'TLC',
      submittedById: 'broker-a',
      submittedByName: 'Broker Alpha',
      submittedByRole: UserRole.BROKER,
      verificationStatus: VerificationStatus.VERIFIED,
      approvalStatus: 'Approved',
      availabilityStatus: AvailabilityStatus.AVAILABLE,
      archiveStatus: ArchiveStatus.ACTIVE,
      verifiedBy: 'Pawan Super Admin',
      lastVerifiedDate: '2026-12-19',
      dateAdded: '2026-12-18',
      lastUpdated: '2026-12-19',
      images: [],
    };

    const confirmedCodes = new Set<string>(['CRI-0043', ' TLC-OWN-101 '.trim()]);

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const config = {
      ...loadServerConfig(),
      isProduction: true,
      databaseUrl: PG_APP_URL,
      resolvedAllowedOrigins: ['https://www.theleasingcompany.in'],
    };
    const db = createPostgresRepository(config);
    await db.upsertProperty(liveProp);
    const seededProps = await db.listProperties();
    assert.equal(seededProps.length, 1, 'Expected 1 seeded property in tlc_properties');

    const fakeAuthService: AuthService = {
      isConfigured: () => true,
      async verifyAccessToken(token: string) {
        const profile = await db.getUserProfileById(token);
        if (!profile) return null;
        return {
          id: profile.userId,
          email: profile.email,
          name: profile.name,
          phone: profile.phone,
          role: profile.role as UserRole,
          status: profile.status,
          company: profile.company,
          reraNumber: profile.reraNumber,
          division: profile.email.endsWith('@theleasingcompany.in') ? 'All Businesses' : 'External Portal',
          authProvider: profile.email.endsWith('@theleasingcompany.in') ? 'staff' : 'email',
          tokenVerified: true,
        };
      },
      async refreshSession() {
        return { ok: false, statusCode: 401, message: 'Not used in fixture' };
      },
      async signInWithPassword() {
        return { ok: false, statusCode: 401, message: 'Not used in fixture' };
      },
      async registerUser(payload) {
        if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER].includes(payload.role)) {
          return {
            ok: false,
            statusCode: 403,
            code: 'PRIVILEGE_ESCALATION_BLOCKED',
            message: 'Internal Admin and Staff roles cannot be self-registered.',
          };
        }
        const id = `reg-${payload.role.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-1`;
        const status =
          payload.role === UserRole.BROKER || payload.role === UserRole.OWNER || payload.role === UserRole.DEVELOPER
            ? 'Pending Approval'
            : 'Active';
        return {
          ok: true,
          statusCode: 201,
          message: 'Registered',
          data: {
            accessToken: id,
            refreshToken: `refresh-${id}`,
            principal: {
              id,
              email: payload.email.trim().toLowerCase(),
              name: payload.name.trim(),
              phone: payload.phone.replace(/\D/g, '').slice(-10),
              role: payload.role,
              status,
              company: payload.company,
              reraNumber: payload.reraNumber,
              division: 'External Portal',
              authProvider: 'email',
              tokenVerified: true,
            },
          },
        };
      },
      async sendPhoneOtp() {
        return { ok: false, statusCode: 503, message: 'SMS disabled' };
      },
      async verifyPhoneOtp() {
        return { ok: false, statusCode: 503, message: 'SMS disabled' };
      },
      async requestPasswordReset() {
        return { ok: true, statusCode: 200, message: 'Sent' };
      },
      async completePasswordReset() {
        return { ok: false, statusCode: 400, message: 'Unused' };
      },
      async signOut() {
        return { ok: true, statusCode: 200, message: 'Signed out' };
      },
    };

    const fakeMasterSheet = {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      confirmedInventoryCodes: async () => new Set(Array.from(confirmedCodes).map((c) => c.toLowerCase())),
      fetchActiveProjects: async () => ({
        sheetId: '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
        fetchedAt: new Date().toISOString(),
        tabsScanned: ['Commercial Projects'],
        stats: { totalActiveProjects: 2, commercialProjects: 2, residentialProjects: 0 },
        projects: [prjOrphan, prjLinked],
      }),
    } as unknown as MasterSheetService;

    const rawPool = db.getRawPool?.() ?? null;
    const projectCleanupRepo = createPostgresProjectCleanupRepository({
      pool: rawPool,
      db,
      masterSheet: fakeMasterSheet,
    });
    const app = createTlcApiApp({
      pgPool: rawPool ?? undefined,
      config,
      authService: fakeAuthService,
      db,
      masterSheet: fakeMasterSheet,
      projectCleanupRepo,
    });

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    const reqJson = async (
      method: string,
      urlPath: string,
      opts: { token?: string; body?: unknown } = {}
    ) => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${base}${urlPath}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      const json = await res.json().catch(() => null);
      return { status: res.status, headers: res.headers, body: json };
    };

    try {
      // =====================================================================
      // A. UNMIGRATED FAIL-CLOSED SAFETY CHECKS (BEFORE APPLYING MIGRATIONS)
      // =====================================================================
      const initialProjectsRes = await reqJson('GET', '/api/projects');
      assert.equal(initialProjectsRes.status, 200, JSON.stringify(initialProjectsRes.body));
      const publicPropsRes = await reqJson('GET', '/api/properties/public');
      assert.equal(publicPropsRes.status, 200, JSON.stringify(publicPropsRes.body));
      assert.deepEqual((await reqJson('GET', '/api/public/shorts/status')).body, {
        ok: true,
        available: false,
      });
      assert.equal((await reqJson('GET', '/api/public/shorts')).status, 503);
      assert.equal((await reqJson('GET', '/api/crm/deals')).status, 401);
      assert.equal((await reqJson('GET', '/api/crm/deals', { token: 'broker-a' })).status, 403);
      assert.equal((await reqJson('GET', '/api/crm/deals', { token: 'super-1' })).status, 503);
      assert.equal((await reqJson('GET', '/api/crm/site-visits', { token: 'super-1' })).status, 503);
      const unmigratedGov = await reqJson('POST', `/api/admin/projects/${prjOrphan.id}/governance`, {
        token: 'super-1',
        body: { action: 'archive', reason: 'Unmigrated check' },
      });
      assert.equal(unmigratedGov.status, 503);
      assert.equal(unmigratedGov.body.code, 'GOVERNANCE_MIGRATION_REQUIRED');

      // =====================================================================
      // B. APPLY ALL 6 SUPABASE MIGRATIONS & VALIDATE SCHEMA / RLS / GRANTS
      // =====================================================================
      const migrationFiles = [
        'supabase/migrations/20261218060000_private_project_contacts.sql',
        'supabase/migrations/20261218063500_sourcing_requests.sql',
        'supabase/migrations/20261218220500_project_governance_audit.sql',
        'supabase/migrations/20261219090000_crm_site_visits.sql',
        'supabase/migrations/20261219093000_crm_brokerage_ledger.sql',
        'supabase/migrations/20261219100000_tlc_shorts_persistence.sql',
      ];
      for (const mf of migrationFiles) {
        await appPool.query(readSql(mf));
      }
      // Verify idempotent re-run of additive IF NOT EXISTS migrations
      for (const mf of migrationFiles.slice(2)) {
        await appPool.query(readSql(mf));
      }

      const schemaStatus = await reqJson('GET', '/api/admin/schema-status', { token: 'super-1' });
      assert.equal(schemaStatus.status, 200);
      assert.equal(schemaStatus.body.schema.select1Ok, true);
      assert.deepEqual(schemaStatus.body.schema.missingRequiredTables, []);

      // Verify RLS enabled and zero anon/authenticated PostgREST privileges on all new tables
      const protectedTables = [
        'project_governance_audit',
        'tlc_crm_site_visits',
        'tlc_crm_deals',
        'tlc_crm_deal_receipts',
        'tlc_crm_deal_audit',
        'tlc_shorts_p1_video',
        'tlc_shorts_p1_evidence',
        'tlc_shorts_p1_audit',
        'tlc_shorts_p3_visit',
        'tlc_shorts_p3_visit_audit',
        'tlc_shorts_p5_library',
      ];
      for (const tbl of protectedTables) {
        const rlsCheck = await superPool.query<{
          rls: boolean;
          anon_sel: boolean;
          auth_sel: boolean;
        }>(
          `SELECT
             c.relrowsecurity AS rls,
             has_table_privilege('anon', $1, 'SELECT') AS anon_sel,
             has_table_privilege('authenticated', $1, 'SELECT') AS auth_sel
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relname = $2`,
          [`public.${tbl}`, tbl]
        );
        assert.equal(rlsCheck.rows[0]?.rls, true, `Expected RLS enabled on ${tbl}`);
        assert.equal(rlsCheck.rows[0]?.anon_sel, false, `Expected anon SELECT revoked on ${tbl}`);
        assert.equal(rlsCheck.rows[0]?.auth_sel, false, `Expected authenticated SELECT revoked on ${tbl}`);
      }

      // =====================================================================
      // C. PRIORITY 1: PROJECT GOVERNANCE PERSISTENCE, AUDIT & VISIBILITY
      // =====================================================================
      assert.equal(
        (
          await reqJson('POST', `/api/admin/projects/${prjLinked.id}/governance`, {
            token: 'super-1',
            body: { action: 'archive', reason: 'Should fail: linked unit CRI-0043' },
          })
        ).status,
        409
      );
      assert.equal(
        (
          await reqJson('POST', `/api/admin/projects/${prjGpt.id}/governance`, {
            token: 'super-1',
            body: { action: 'archive', reason: 'Should fail: chatgpt provenance' },
          })
        ).status,
        409
      );

      const archiveOk = await reqJson('POST', `/api/admin/projects/${prjOrphan.id}/governance`, {
        token: 'super-1',
        body: { action: 'archive', reason: 'Verified zero inventory orphan cleanup' },
      });
      assert.equal(archiveOk.status, 200);
      assert.equal(archiveOk.body.project.publicationState, 'Archived');

      // Public directory & public project page must immediately hide archived project
      const pubProjectsAfterArchive = await reqJson('GET', '/api/projects');
      assert.equal(
        pubProjectsAfterArchive.body.projects.some((p: DirectoryProject) => p.id === prjOrphan.id),
        false
      );
      assert.equal((await reqJson('GET', `/api/public/projects/${prjOrphan.id}`)).status, 404);

      // Authenticated Super Admin still sees archived project in directory response for Restore queue
      const staffProjectsAfterArchive = await reqJson('GET', '/api/projects', { token: 'super-1' });
      const archivedInStaff = staffProjectsAfterArchive.body.projects.find(
        (p: DirectoryProject) => p.id === prjOrphan.id
      );
      assert.equal(archivedInStaff?.publicationState, 'Archived');

      // Restore archived project
      const restoreOk = await reqJson('POST', `/api/admin/projects/${prjOrphan.id}/governance`, {
        token: 'super-1',
        body: { action: 'restore', reason: 'Restored after field audit' },
      });
      assert.equal(restoreOk.status, 200);
      assert.equal(restoreOk.body.project.publicationState, 'Published');
      assert.equal((await reqJson('GET', `/api/public/projects/${prjOrphan.id}`)).status, 200);

      // Audit history check
      const govAudit = await reqJson('GET', `/api/admin/projects/${prjOrphan.id}/governance/audit`, {
        token: 'super-1',
      });
      assert.equal(govAudit.status, 200);
      assert.deepEqual(
        govAudit.body.items.map((a: { action: string }) => a.action),
        ['restore', 'archive']
      );

      // =====================================================================
      // D. PRIORITY 2: SHORTS POSTGRESQL ADAPTER & MODERATION PERSISTENCE
      // =====================================================================
      assert.deepEqual((await reqJson('GET', '/api/public/shorts/status')).body, {
        ok: true,
        available: true,
      });
      assert.deepEqual((await reqJson('GET', '/api/public/shorts')).body, {
        items: [],
        nextCursor: null,
      });

      // Broker submits YouTube Short linked to CRI-0043
      const submitShort = await reqJson('POST', '/api/shorts/submissions', {
        token: 'broker-a',
        body: {
          url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
          associations: [{ type: 'property', id: 'CRI-0043' }],
        },
      });
      assert.equal(submitShort.status, 201);
      const shortId = submitShort.body.record.id as string;
      assert.match(shortId, /^sh-/);

      // Admin submits own Short -> self-approval blocked
      const adminOwnShort = await reqJson('POST', '/api/shorts/submissions', {
        token: 'admin-2',
        body: {
          url: 'https://www.instagram.com/reel/ABCDE12345/',
          associations: [{ type: 'project', id: prjLinked.id }],
        },
      });
      assert.equal(adminOwnShort.status, 201);
      const selfApprove = await reqJson('POST', '/api/admin/shorts/moderate', {
        token: 'admin-2',
        body: { id: adminOwnShort.body.record.id, expectedVersion: 1, action: 'approve' },
      });
      assert.equal(selfApprove.status, 409);
      assert.equal(selfApprove.body.code, 'SELF_REVIEW_FORBIDDEN');

      // Super Admin approves & publishes Broker Alpha's Short
      const approveRes = await reqJson('POST', '/api/admin/shorts/moderate', {
        token: 'super-1',
        body: {
          id: shortId,
          expectedVersion: 1,
          action: 'approve',
          rightsBasis: 'Broker Submitted (Restricted)',
          commercialCategory: 'property-tour',
          embedAllowed: true,
        },
      });
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.body.version, 2);

      const publishRes = await reqJson('POST', '/api/admin/shorts/moderate', {
        token: 'super-1',
        body: { id: shortId, expectedVersion: 2, action: 'publish' },
      });
      assert.equal(publishRes.status, 200);
      assert.equal(publishRes.body.version, 3);

      // Public Shorts feed now serves the published video from PostgreSQL with zero PII
      const liveFeed = await reqJson('GET', '/api/public/shorts?limit=12');
      assert.equal(liveFeed.status, 200);
      assert.equal(liveFeed.body.items.length, 1);
      assert.equal(liveFeed.body.items[0].shortId, shortId);
      assert.equal(liveFeed.body.items[0].category, 'property-tour');
      assert.doesNotMatch(JSON.stringify(liveFeed.body), /CONFIDENTIAL|broker-a|super-1/);

      // Playback & association action routes via tlcShortsPostgresAdapter
      const playback = await reqJson('GET', `/api/public/shorts/${shortId}/playback?consent=1`);
      assert.equal(playback.status, 200);
      assert.equal(playback.body.mode, 'consent-gated-youtube-embed');
      assert.equal(playback.body.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

      const publicRef = liveFeed.body.items[0].associations[0].publicRef;
      const assoc = await reqJson(
        'GET',
        `/api/public/shorts/${shortId}/association?type=property&publicRef=${publicRef}`
      );
      assert.equal(assoc.status, 200);
      assert.equal(assoc.body.path, '/properties/cri-0043');

      // Withdraw removes video from public feed immediately
      const withdrawRes = await reqJson('POST', '/api/admin/shorts/moderate', {
        token: 'super-1',
        body: { id: shortId, expectedVersion: 3, action: 'withdraw' },
      });
      assert.equal(withdrawRes.status, 200);
      assert.equal((await reqJson('GET', '/api/public/shorts')).body.items.length, 0);

      // =====================================================================
      // E. PRIORITY 3: CRM SITE VISITS, FOLLOW-UPS, AND BROKERAGE LEDGER
      // =====================================================================
      // E1. CRM Site Visits (broker isolation + staff transitions)
      const createVisit = await reqJson('POST', '/api/crm/site-visits', {
        token: 'broker-a',
        body: {
          clientName: 'Infosys Expansion Desk',
          propertyOrProject: 'Gera Imperium Alpha',
          visitDateIst: '2026-12-22',
          visitTimeIst: '11:30 AM IST',
          meetingLocation: 'Tower Main Lobby',
          contactPerson: 'Suresh Menon',
          instructions: 'Parking gate pass arranged',
        },
      });
      assert.equal(createVisit.status, 201);
      const visitId = createVisit.body.visit.id as string;
      assert.equal((await reqJson('GET', '/api/crm/site-visits', { token: 'broker-b' })).body.visits.length, 0);
      assert.equal(
        (
          await reqJson('PATCH', `/api/crm/site-visits/${visitId}`, {
            token: 'broker-b',
            body: { status: 'Cancelled' },
          })
        ).status,
        404
      );
      const confirmVisit = await reqJson('PATCH', `/api/crm/site-visits/${visitId}`, {
        token: 'comm-mgr-1',
        body: { status: 'Confirmed' },
      });
      assert.equal(confirmVisit.status, 200);
      assert.equal(confirmVisit.body.visit.status, 'Confirmed');

      // E2. Enquiry + Authenticated Admin Follow-ups (idempotent + stripped from public DTO)
      const enqCreate = await reqJson('POST', '/api/enquiries/public', {
        token: 'client-1',
        body: {
          propertyId: liveProp.id,
          kind: 'Site Visit',
          contactConsent: true,
          preferredDate: '2026-12-23',
          preferredTime: '15:00',
          message: 'Looking for 1600 sq.ft. furnished office in Kharadi',
        },
      });
      assert.equal(enqCreate.status, 201);
      const enquiryId = enqCreate.body.enquiryId as string;

      assert.equal(
        (await reqJson('GET', `/api/admin/enquiries/${enquiryId}/follow-ups`, { token: 'broker-a' })).status,
        403
      );
      const fuReqId = 'fu_dev5_idempotent_request_0001';
      const fuPost1 = await reqJson('POST', `/api/admin/enquiries/${enquiryId}/follow-ups`, {
        token: 'admin-2',
        body: { requestId: fuReqId, note: 'Spoke with client, confirmed 3 PM slot.', dueDate: '2026-12-22' },
      });
      assert.equal(fuPost1.status, 200);
      assert.equal(fuPost1.body.items.length, 1);

      // Idempotent replay with same requestId
      const fuReplay = await reqJson('POST', `/api/admin/enquiries/${enquiryId}/follow-ups`, {
        token: 'admin-2',
        body: { requestId: fuReqId, note: 'Spoke with client, confirmed 3 PM slot.', dueDate: '2026-12-22' },
      });
      assert.equal(fuReplay.status, 200);
      assert.equal(fuReplay.body.items.length, 1);

      // Conflicting note with same requestId returns 409
      const fuConflict = await reqJson('POST', `/api/admin/enquiries/${enquiryId}/follow-ups`, {
        token: 'admin-2',
        body: { requestId: fuReqId, note: 'Mutated note', dueDate: '2026-12-22' },
      });
      assert.equal(fuConflict.status, 409);

      // Client enquiry read never leaks internal tlcFollowUps
      const clientEnqs = await reqJson('GET', '/api/enquiries', { token: 'client-1' });
      assert.equal(clientEnqs.status, 200);
      assert.doesNotMatch(JSON.stringify(clientEnqs.body), /Spoke with client|tlcFollowUps/);

      // E3. Persistent PostgreSQL Brokerage Ledger
      const createDeal = await reqJson('POST', '/api/crm/deals', {
        token: 'comm-mgr-1',
        body: {
          leadId: enquiryId,
          clientName: 'Corporate Client',
          propertyCode: 'CRI-0043',
          projectName: 'Gera Imperium Alpha',
          location: 'Kharadi',
          transaction: 'Lease',
          dealValue: 144000,
          brokerageAmount: 200000,
          gstIncluded: true,
          expectedCloseDate: '2026-12-31',
        },
      });
      assert.equal(createDeal.status, 201);
      const dealId = createDeal.body.deal.id as string;

      const stageDeal = await reqJson('PATCH', `/api/crm/deals/${dealId}/stage`, {
        token: 'comm-mgr-1',
        body: { stage: 'Brokerage Billed' },
      });
      assert.equal(stageDeal.status, 200);

      // Partial receipt against 236,000 (200,000 + 18% GST)
      const rcptOk = await reqJson('POST', `/api/crm/deals/${dealId}/receipts`, {
        token: 'super-1',
        body: { amount: 100000, receivedAt: '2026-12-19', reference: 'NEFT-TLC-9001' },
      });
      assert.equal(rcptOk.status, 201);
      assert.equal(rcptOk.body.summary.totalDue, 236000);
      assert.equal(rcptOk.body.summary.received, 100000);
      assert.equal(rcptOk.body.summary.outstanding, 136000);

      // Case-insensitive duplicate UTR rejected
      assert.equal(
        (
          await reqJson('POST', `/api/crm/deals/${dealId}/receipts`, {
            token: 'super-1',
            body: { amount: 10000, receivedAt: '2026-12-19', reference: 'neft-tlc-9001' },
          })
        ).status,
        400
      );
      // Overpayment rejected
      assert.equal(
        (
          await reqJson('POST', `/api/crm/deals/${dealId}/receipts`, {
            token: 'super-1',
            body: { amount: 150000, receivedAt: '2026-12-19', reference: 'NEFT-TLC-9002' },
          })
        ).status,
        400
      );

      const dealAudit = await reqJson('GET', `/api/crm/deals/${dealId}/audit`, { token: 'super-1' });
      assert.equal(dealAudit.status, 200);
      assert.deepEqual(
        dealAudit.body.auditHistory.map((a: { action: string }) => a.action),
        ['deal.created', 'deal.stage_updated', 'receipt.recorded']
      );

      // =====================================================================
      // F. PRIORITY 4: REGISTRATION, POSTING, PHOTOS, MANDATORY LOGIN, WHATSAPP
      // =====================================================================
      // F1. Privilege escalation blocked; Broker & Owner registration persisted in tlc_user_profiles
      assert.equal(
        (
          await reqJson('POST', '/api/auth/register', {
            body: {
              name: 'Attacker',
              email: 'attacker@evil.invalid',
              phone: '9822999999',
              role: 'Super Administrator',
              password: 'Password123!',
            },
          })
        ).status,
        403
      );

      const regBroker = await reqJson('POST', '/api/auth/register', {
        body: {
          name: 'New Pune Broker',
          email: 'newbroker@realty.in',
          phone: '9822111222',
          role: 'Broker',
          company: 'Pune Commercial Realty',
          reraNumber: 'A52100099999',
          password: 'Password123!',
        },
      });
      assert.equal(regBroker.status, 201);
      assert.equal(regBroker.body.data.principal.role, UserRole.BROKER);

      const regOwner = await reqJson('POST', '/api/auth/register', {
        body: {
          name: 'New Commercial Owner',
          email: 'newowner@estates.in',
          phone: '9822333444',
          role: 'Property Owner',
          password: 'Password123!',
        },
      });
      assert.equal(regOwner.status, 201);
      assert.equal(regOwner.body.data.principal.role, UserRole.OWNER);

      // F2. Property posting + unit photo & central project photo upload + moderation
      const tinyPng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const ownerPost = await reqJson('POST', '/api/properties', {
        token: 'owner-1',
        body: {
          propertyCode: 'TLC-OWN-101',
          portfolio: 'Commercial',
          tab: InventoryTab.OFFICE_LEASE,
          transactionType: 'Lease',
          projectName: 'Gera Imperium Alpha',
          location: 'Kharadi',
          propertyType: 'Office',
          carpetAreaSqFt: 900,
          builtUpAreaSqFt: 1200,
          priceOrRent: 96000,
          furnishing: 'Warm Shell',
          unitNumber: 'OWNER-SECRET-702',
          ownerName: 'Owner One',
          ownerPhone: '9822000021',
          verificationStatus: VerificationStatus.VERIFIED, // attempted self-verify must be stripped!
          approvalStatus: 'Approved',
          mediaItems: [
            {
              id: 'm-unit-1',
              url: tinyPng,
              category: 'Actual Office Interiors',
              scope: 'UNIT',
              isCover: true,
            },
          ],
        },
      });
      assert.equal(ownerPost.status, 201);
      // Non-admin submission is strictly downgraded to Pending Review & sanitized
      assert.equal(ownerPost.body.item.verificationStatus, VerificationStatus.PENDING);
      assert.doesNotMatch(JSON.stringify(ownerPost.body), /OWNER-SECRET-702|9822000021/);

      const myProps = await reqJson('GET', '/api/properties/mine', { token: 'owner-1' });
      assert.equal(myProps.status, 200);
      assert.equal(myProps.body.items.length, 1);
      assert.equal(myProps.body.items[0].isLive, false);

      // Central project photo upload by Owner (Pending Review) -> approved by Super Admin
      const uploadCentral = await reqJson('POST', '/api/admin/central-media', {
        token: 'owner-1',
        body: {
          url: tinyPng,
          projectId: prjLinked.id,
          projectName: prjLinked.officialName,
          category: 'Building Elevation',
          scope: 'PROJECT',
          approvedForPublic: true,
        },
      });
      assert.equal(uploadCentral.status, 201);
      assert.equal(uploadCentral.body.item.approvalStatus, 'Pending Review');
      assert.equal(uploadCentral.body.item.approvedForPublic, false);

      const approveCentral = await reqJson(
        'PATCH',
        `/api/admin/central-media/${uploadCentral.body.item.id}`,
        {
          token: 'super-1',
          body: { approvalStatus: 'Approved', approvedForPublic: true, isProjectCover: true },
        }
      );
      assert.equal(approveCentral.status, 200);
      assert.equal(approveCentral.body.item.approvedForPublic, true);

      // F3. Mandatory Login before full property details
      assert.equal((await reqJson('GET', `/api/public/properties/${liveProp.propertyCode}`)).status, 401);
      const authedDetail = await reqJson('GET', `/api/public/properties/${liveProp.propertyCode}`, {
        token: 'client-1',
      });
      assert.equal(authedDetail.status, 200);
      assert.equal(authedDetail.body.property.propertyCode, 'CRI-0043');
      assert.doesNotMatch(JSON.stringify(authedDetail.body), /CONFIDENTIAL/);

      // F4. WhatsApp Sharing privacy, built-up PSF rate, and canonical links
      const waPropText = formatPropertyForWhatsApp(liveProp, { areaBasis: AreaRateBasis.CARPET });
      assert.match(waPropText, /https:\/\/www\.theleasingcompany\.in\/properties\/cri-0043/);
      assert.match(waPropText, /\+91 9766880099/);
      assert.match(waPropText, /₹90\/sq\.ft\./); // 144,000 / 1,600 built-up sq.ft. = ₹90/sq.ft.
      assert.doesNotMatch(waPropText, /CONFIDENTIAL|9890098900|9890011111/);

      const waProjText = formatProjectForWhatsApp(prjLinked, { verifiedUnitsCount: 1 });
      assert.match(waProjText, /https:\/\/www\.theleasingcompany\.in\/projects\/prj-cp-0197/);
      assert.match(waProjText, /\+91 9766880099/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      server.close();
      server.closeAllConnections();
      await db.close();
    }
  } finally {
    await appPool.end().catch(() => {});
    await superPool.end().catch(() => {});
  }
});
