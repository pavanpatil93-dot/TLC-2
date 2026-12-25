import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  createDeveloperRepInviteRouter,
  createDeveloperRepSessionSigner,
} from '../server/developerRepInviteRoute.js';
import { createInMemorySourcingIntakeStore, hashIntakeToken } from '../server/sourcingIntakeRoute.js';
import type { TlcDataRepository, UserProfileRecord } from '../server/db.js';
import { buildDeveloperRepInviteWhatsAppMessage } from '../src/utils/developerRepInvite.js';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';

function createMockSetup() {
  const projects = new Map<string, DirectoryProject>([
    [
      'prj-gera-1',
      {
        id: 'prj-gera-1',
        officialName: 'Gera Imperium Alpha',
        developerId: 'dev-gera',
        developerName: 'Gera Developments',
        division: 'Commercial',
        category: 'Commercial',
        subcategory: 'Offices',
        locality: 'Kharadi',
        constructionStatus: 'Ready to Move',
        areaRange: '600 - 15,000 sq.ft',
        priceRange: '₹95/sq.ft',
        summary: 'Grade A commercial hub.',
        source: 'supabase',
        updatedAt: '2026-12-20T10:00:00Z',
        publicationStatus: 'Published',
        verificationStatus: 'Verified',
        authorizedAccountIds: [],
      },
    ],
  ]);
  const profiles = new Map<string, UserProfileRecord>();
  const store = createInMemorySourcingIntakeStore();
  const signer = createDeveloperRepSessionSigner('test-secret-one-click-wa-123');

  const db = {
    isConfigured: () => true,
    listProjects: async () => Array.from(projects.values()),
    applyProjectEdits: async (rows: DirectoryProject[]) =>
      rows.map((r) => projects.get(r.id) ?? r),
    saveProjectEdit: async (proj: DirectoryProject, patch: Partial<DirectoryProject>) => {
      const cur = projects.get(proj.id) ?? proj;
      const next = { ...cur, ...patch };
      projects.set(proj.id, next);
      return next;
    },
    listUserProfiles: async () => Array.from(profiles.values()),
    getUserProfileById: async (userId: string) => profiles.get(userId) ?? null,
    upsertUserProfile: async (p: UserProfileRecord) => {
      profiles.set(p.userId, p);
      return p;
    },
    listBrokerRequirements: async () => [],
    listBrokerProfiles: async () => [],
    listEnquiries: async () => [],
    recordAuditLog: async () => {},
  } as unknown as TlcDataRepository;

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (req.headers['x-test-admin'] === '1') {
      req.principal = {
        id: 'admin-1',
        name: 'Pawan S. Thorat Patil',
        email: 'pawan@theleasingcompany.in',
        role: UserRole.SUPER_ADMIN,
        status: 'Active',
        division: 'All Businesses',
        tokenVerified: true,
      };
    }
    next();
  });

  app.use(
    createDeveloperRepInviteRouter({
      db,
      pool: null,
      sourcingIntakeStore: store,
      sessionSigner: signer,
      isStaffRole: (role) => role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN,
      loadCommercialProjects: async () => Array.from(projects.values()),
      inMemoryLeadTags: new Map(),
    })
  );

  return { app, db, store, signer, projects };
}

test('One-click WA invite: instant claim without OTP, single-use replay rejection, expired token rejection, and revoked rep lock-out', async () => {
  const { app, db, store, signer, projects } = createMockSetup();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    // 1. Admin creates 1-click WA invite with prefilled repName & repPhone
    const createRes = await fetch(`${base}/api/admin/projects/prj-gera-1/developer-invites`, {
      method: 'POST',
      headers: {
        'x-test-admin': '1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        designation: 'Leasing Manager',
        repName: 'Rajesh Kulkarni',
        repPhone: '9822001122',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      ok: boolean;
      token: string;
      whatsappUrl: string;
    };
    assert.equal(created.ok, true);
    assert.ok(created.token.length >= 12);
    assert.ok(decodeURIComponent(created.whatsappUrl).includes('Pawan S. Thorat Patil'));

    // 2. Instant claim without OTP via POST /api/developer-invites/:token/claim (empty body uses prefill!)
    const claimRes = await fetch(
      `${base}/api/developer-invites/${encodeURIComponent(created.token)}/claim`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(claimRes.status, 200);
    const claimed = (await claimRes.json()) as {
      ok: boolean;
      data: { accessToken: string; principal: { id: string; role: string } };
    };
    assert.equal(claimed.ok, true);
    assert.ok(claimed.data.accessToken.startsWith('tlc_devrep.'));
    assert.equal(claimed.data.principal.role, UserRole.DEVELOPER);

    // Verify token is active and user is assigned before revocation
    const verifiedBefore = await signer.verifyToken(claimed.data.accessToken, db);
    assert.ok(verifiedBefore);
    assert.ok((projects.get('prj-gera-1')?.authorizedAccountIds || []).includes(claimed.data.principal.id));

    // 3. Single-use replay rejection -> 410 INVITE_ALREADY_USED
    const replayRes = await fetch(
      `${base}/api/developer-invites/${encodeURIComponent(created.token)}/claim`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(replayRes.status, 410);
    const replayJson = (await replayRes.json()) as { code: string };
    assert.equal(replayJson.code, 'INVITE_ALREADY_USED');

    // 4. Expired token rejection -> 410 INVITE_EXPIRED
    const expiredRawToken = 'exp_tok_1234567890abcdef';
    await store.createInvitation({
      id: 'inv-expired-1',
      tokenHash: hashIntakeToken(expiredRawToken),
      label: 'DEVREP_JSON:{"p":"prj-gera-1","d":"Sales Person","n":"Amit Deshmukh","m":"9822003344"}',
      createdBy: 'admin-1',
      createdByName: 'Pawan S. Thorat Patil',
      createdByRole: UserRole.SUPER_ADMIN,
      createdAt: new Date(Date.now() - 8 * 86_400_000).toISOString(),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      submissionCount: 0,
    });

    const expClaim = await fetch(
      `${base}/api/developer-invites/${encodeURIComponent(expiredRawToken)}/claim`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    assert.equal(expClaim.status, 410);
    const expJson = (await expClaim.json()) as { code: string };
    assert.equal(expJson.code, 'INVITE_EXPIRED');

    // 5. Revoked rep lock-out: revoke rep and confirm project access is immediately removed
    const revokeRes = await fetch(
      `${base}/api/admin/projects/prj-gera-1/developer-reps/${encodeURIComponent(claimed.data.principal.id)}`,
      {
        method: 'DELETE',
        headers: { 'x-test-admin': '1' },
      }
    );
    assert.equal(revokeRes.status, 200);
    assert.equal(
      (projects.get('prj-gera-1')?.authorizedAccountIds || []).includes(claimed.data.principal.id),
      false
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('WA invite signature & instant auto-claim UI wiring are intact', () => {
  const msg = buildDeveloperRepInviteWhatsAppMessage({
    projectName: 'Gera Imperium Alpha',
    inviteUrl: 'https://www.theleasingcompany.in/invite/developer/tok_123',
    repName: 'Rajesh',
  });
  assert.ok(msg.includes('Pawan S. Thorat Patil'));

  const modalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/DeveloperInviteModal.tsx'),
    'utf8'
  );
  assert.ok(modalSrc.includes('cleanPrefillName') && modalSrc.includes('onActivate(token, cleanPrefillName, cleanPrefillMobile)'));
});
