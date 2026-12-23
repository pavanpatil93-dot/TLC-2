import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UserRole, type AccountStatus, type AppRoute } from '../src/types/tlc.js';
import { tlcApi } from '../src/lib/apiClient.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
} from '../server/developerPortalRoute.js';
import {
  createBetaFeedbackRouter,
  createInMemoryBetaFeedbackStore,
} from '../server/betaFeedbackRoute.js';
import {
  createSourcingIntakeRouter,
  createInMemorySourcingIntakeStore,
} from '../server/sourcingIntakeRoute.js';
import {
  createWhatsAppCommRouter,
  createInMemoryWhatsAppCommStore,
} from '../server/whatsappCommRoute.js';
import { ErrorBoundary } from '../src/components/ErrorBoundary.js';
import {
  canAccessRoute,
  getDefaultRouteForRole,
  getPrimaryRoleCategory,
} from '../src/utils/permissions.js';

async function withMockedApiServer(
  setup: (app: express.Express, setRole: (role: UserRole, status?: AccountStatus, userId?: string) => void) => void,
  fn: (setRole: (role: UserRole, status?: AccountStatus, userId?: string) => void) => Promise<void>
) {
  let principal = {
    userId: 'dev-user-1',
    role: UserRole.DEVELOPER as UserRole,
    status: 'Active' as AccountStatus,
    tokenVerified: true,
  };
  const setRole = (role: UserRole, status: AccountStatus = 'Active', userId = 'dev-user-1') => {
    principal = { userId, role, status, tokenVerified: true };
  };

  const app = express();
  app.use(express.json());
  setup(app, setRole);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const resolved = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
    return originalFetch(resolved, init);
  }) as typeof fetch;

  try {
    await fn(setRole);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

test('tlcApi unwraps nested {ok, data} envelopes across developer, feedback, intake, and WhatsApp routes', async () => {
  const devStore = createInMemoryDeveloperPortalStore();
  const feedbackStore = createInMemoryBetaFeedbackStore();
  const intakeStore = createInMemorySourcingIntakeStore();
  const commStore = createInMemoryWhatsAppCommStore();

  let currentPrincipal = {
    userId: 'dev-1',
    role: UserRole.DEVELOPER,
    status: 'Active' as AccountStatus,
    tokenVerified: true,
  };

  await withMockedApiServer(
    (app) => {
      app.use((req, _res, next) => {
        const hdr = req.headers['x-test-role'];
        if (typeof hdr === 'string') {
          currentPrincipal = {
            ...currentPrincipal,
            role: hdr as UserRole,
          };
        }
        next();
      });

      app.use(
        '/api/developer',
        createDeveloperPortalRouter({
          store: devStore,
          getPrincipal: () => currentPrincipal,
          getProjectById: async (id) =>
            id === 'prj-dev-1'
              ? {
                  id: 'prj-dev-1',
                  officialName: 'Test Commercial Tower',
                  division: 'Commercial',
                  developerStockStatus: 'Available',
                  submittedById: 'dev-1',
                  authorizedAccountIds: ['dev-1'],
                }
              : null,
        })
      );
      app.use(
        '/api/beta/feedback',
        createBetaFeedbackRouter({
          store: feedbackStore,
          getPrincipal: () => currentPrincipal,
        })
      );
      app.use(
        '/api/intake',
        createSourcingIntakeRouter({
          store: intakeStore,
          getPrincipal: () => currentPrincipal,
        })
      );
      app.use(
        '/api/crm/communications',
        createWhatsAppCommRouter({
          store: commStore,
          getPrincipal: () => ({ ...currentPrincipal, role: UserRole.SUPER_ADMIN }),
        })
      );
    },
    async () => {
      // 1. Developer monetization status (previously crashed RoleDashboardScreen via .freeLeadsRemaining.toLocaleString())
      const mon = await tlcApi.getDeveloperMonetizationStatus();
      assert.equal(mon.ok, true);
      assert.equal(mon.data?.freeLeadThreshold, 10000);
      assert.equal(mon.data?.freeLeadsRemaining, 10000);
      assert.equal(typeof mon.data?.freeLeadsRemaining.toLocaleString('en-IN'), 'string');

      // 2. Developer claims list + create (previously crashed via devClaims.length)
      const emptyClaims = await tlcApi.listDeveloperClaims();
      assert.equal(emptyClaims.ok, true);
      assert.deepEqual(emptyClaims.data?.claims, []);

      const createdClaim = await tlcApi.createDeveloperClaim({
        projectId: 'prj-dev-1',
        projectName: 'Test Commercial Tower',
        type: 'Claim',
        note: 'Official developer authorization attached.',
      });
      assert.equal(createdClaim.ok, true);
      assert.equal(createdClaim.data?.claim.projectId, 'prj-dev-1');
      assert.equal(createdClaim.data?.claim.status, 'Submitted');

      const afterClaims = await tlcApi.listDeveloperClaims();
      assert.equal(afterClaims.ok, true);
      assert.equal(afterClaims.data?.claims.length, 1);

      // 3. Developer project contacts get + save (previously crashed via devPocs.length)
      const contacts0 = await tlcApi.getDeveloperProjectContacts('prj-dev-1');
      assert.equal(contacts0.ok, true);
      assert.deepEqual(contacts0.data?.contacts, []);
      assert.equal(contacts0.data?.revision, 0);

      const savedContacts = await tlcApi.saveDeveloperProjectContacts('prj-dev-1', {
        expectedRevision: 0,
        contacts: [{ id: 'poc-1', name: 'Riya', role: 'Sales', phone: '9876543210' }],
      });
      assert.equal(savedContacts.ok, true);
      assert.equal(savedContacts.data?.revision, 1);
      assert.equal(savedContacts.data?.contacts.length, 1);

      // 4. Beta feedback create + list
      const fb = await tlcApi.submitBetaFeedback({
        category: 'Bug',
        screen: 'Developer Dashboard',
        description: 'Testing envelope unwrap',
      });
      assert.equal(fb.ok, true);
      assert.equal(fb.data?.feedback.category, 'Bug');

      const fbList = await tlcApi.listBetaFeedback();
      assert.equal(fbList.ok, true);
      assert.equal(fbList.data?.items.length, 1);

      // 5. Sourcing intake invitation create + list + validate + submit + revoke
      const inv = await tlcApi.createIntakeInvitation({ intakeScope: 'Commercial Project', label: 'Builder A' });
      assert.equal(inv.ok, true);
      assert.ok(inv.data?.inviteToken.startsWith('tlc_inv_'));

      const val = await tlcApi.validateIntakeToken(inv.data!.inviteToken);
      assert.equal(val.ok, true);
      assert.equal(val.data?.intakeScope, 'Commercial Project');

      const sub = await tlcApi.submitSourcingIntake({
        intakeType: 'Commercial Project',
        title: 'Apex Plaza',
        locality: 'Kharadi',
        payload: { saleOrLeaseStatus: 'Active' },
      });
      assert.equal(sub.ok, true);
      assert.equal(sub.data?.submission.title, 'Apex Plaza');

      const subs = await tlcApi.listSourcingIntake();
      assert.equal(subs.ok, true);
      assert.equal(subs.data?.items.length, 1);

      const invs = await tlcApi.listIntakeInvitations();
      assert.equal(invs.ok, true);
      assert.equal(invs.data?.items.length, 1);

      const rev = await tlcApi.revokeIntakeInvitation(String(invs.data!.items[0].id));
      assert.equal(rev.ok, true);
      assert.ok(rev.data?.revokedAt);

      // 6. WhatsApp communication log create + list
      const waLog = await tlcApi.logWhatsAppCommunication({
        targetType: 'Project',
        targetId: 'prj-dev-1',
        summary: 'Shared brochure link via WhatsApp',
      });
      assert.equal(waLog.ok, true);
      assert.equal(waLog.data?.event.targetType, 'Project');

      const waList = await tlcApi.listWhatsAppCommunications();
      assert.equal(waList.ok, true);
      assert.equal(waList.data?.items.length, 1);
    }
  );
});

test('apiDataRequest fails closed when server omits nested data payload', async () => {
  await withMockedApiServer(
    (app) => {
      app.get('/api/developer/monetization-status', (_req, res) => {
        res.json({ ok: true });
      });
    },
    async () => {
      const bad = await tlcApi.getDeveloperMonetizationStatus();
      assert.equal(bad.ok, false);
      assert.equal(bad.code, 'INVALID_API_ENVELOPE');
      assert.equal(bad.data, undefined);
    }
  );
});

test('all supported user roles map deterministically to default routes and portal permissions', () => {
  const cases: Array<{ role: UserRole; category: string; defaultRoute: AppRoute; canProjectAdmin: boolean; canUpload: boolean }> = [
    { role: UserRole.GUEST, category: 'guest', defaultRoute: 'dashboard', canProjectAdmin: false, canUpload: false },
    { role: UserRole.CLIENT, category: 'client', defaultRoute: 'role-dashboard', canProjectAdmin: false, canUpload: false },
    { role: UserRole.OWNER, category: 'owner', defaultRoute: 'role-dashboard', canProjectAdmin: false, canUpload: true },
    { role: UserRole.BROKER, category: 'broker', defaultRoute: 'role-dashboard', canProjectAdmin: false, canUpload: true },
    { role: UserRole.DEVELOPER, category: 'owner', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.SALES_EXECUTIVE, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.INVENTORY_MANAGER, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.COMMERCIAL_MANAGER, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.RESIDENTIAL_MANAGER, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.ADMIN, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.SUPER_ADMIN, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: true },
    { role: UserRole.READ_ONLY, category: 'admin', defaultRoute: 'role-dashboard', canProjectAdmin: true, canUpload: false },
  ];

  for (const c of cases) {
    assert.equal(getPrimaryRoleCategory(c.role), c.category, `category for ${c.role}`);
    assert.equal(getDefaultRouteForRole(c.role), c.defaultRoute, `defaultRoute for ${c.role}`);
    assert.equal(canAccessRoute(c.role, 'project-admin'), c.canProjectAdmin, `project-admin for ${c.role}`);
    assert.equal(canAccessRoute(c.role, 'upload'), c.canUpload, `upload for ${c.role}`);
  }
});

test('ErrorBoundary renders children when healthy and exposes recovery fallback contract', () => {
  const html = renderToStaticMarkup(
    React.createElement(ErrorBoundary, { resetKey: 'ok' }, React.createElement('div', null, 'TLC Healthy'))
  );
  assert.match(html, /TLC Healthy/);

  const errState = ErrorBoundary.getDerivedStateFromError(new TypeError("Cannot read properties of undefined (reading 'toLocaleString')"));
  assert.equal(errState.hasError, true);
  assert.match(errState.errorMessage, /toLocaleString/);

  const eb = new ErrorBoundary({ children: null });
  eb.state = errState;
  const fallbackHtml = renderToStaticMarkup(eb.render() as React.ReactElement);
  assert.match(fallbackHtml, /We ran into a display issue/);
  assert.match(fallbackHtml, /Retry View/);
  assert.match(fallbackHtml, /Reload Page/);
  assert.doesNotMatch(fallbackHtml, /toLocaleString/); // never leaks internal crash details to end users
});
