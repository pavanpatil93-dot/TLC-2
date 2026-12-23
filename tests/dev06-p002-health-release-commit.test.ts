import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolveSafeReleaseCommit } from '../server/config.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

test('resolveSafeReleaseCommit accepts valid 7..40 hex commit SHAs and rejects malformed or secret values', () => {
  assert.equal(resolveSafeReleaseCommit({}), null);
  assert.equal(
    resolveSafeReleaseCommit({ RENDER_GIT_COMMIT: '  F59B5780A1B8EF2194A879B970409B644190837F  ' }),
    'f59b5780a1b8ef2194a879b970409b644190837f'
  );
  assert.equal(resolveSafeReleaseCommit({ VERCEL_GIT_COMMIT_SHA: '527f3ed' }), '527f3ed');
  assert.equal(
    resolveSafeReleaseCommit({
      TLC_RELEASE_COMMIT: 'abcdef1',
      RENDER_GIT_COMMIT: '1234567890abcdef1234567890abcdef12345678',
    }),
    'abcdef1'
  );

  // Rejects non-hex, secret-like, too-short, or too-long strings and falls through safely
  assert.equal(
    resolveSafeReleaseCommit({
      TLC_RELEASE_COMMIT: 'ghp_superSecretTokenValue1234567890',
      RENDER_GIT_COMMIT: 'postgres://user:pass@host:5432/db',
      VERCEL_GIT_COMMIT_SHA: '123456', // 6 chars < 7
      GIT_COMMIT_SHA: 'a'.repeat(41), // 41 chars > 40
    }),
    null
  );
  assert.equal(
    resolveSafeReleaseCommit({
      TLC_RELEASE_COMMIT: 'not-a-valid-sha',
      RENDER_GIT_COMMIT: '527f3ed',
    }),
    '527f3ed'
  );
});

test('GET /api/health exposes sanitized releaseCommit at top level and under integrations', async () => {
  const savedEnv: Record<string, string | undefined> = {};
  const keys = ['TLC_RELEASE_COMMIT', 'RENDER_GIT_COMMIT', 'VERCEL_GIT_COMMIT_SHA', 'GIT_COMMIT_SHA', 'COMMIT_SHA'];
  for (const k of keys) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }

  const deps = {
    config: {
      port: 0,
      nodeEnv: 'production',
      isProduction: true,
      isVercel: false,
      databaseUrl: '',
      supabaseUrl: 'https://cphnghmxnylcmpusmnvl.supabase.co',
      supabaseAnonKey: 'anon-placeholder',
      supabaseProjectRef: 'cphnghmxnylcmpusmnvl',
      supabaseProjectMatchesExpected: true,
      supabaseUrlSource: 'TLC_SUPABASE_URL',
      supabaseKeySource: 'TLC_SUPABASE_ANON_KEY',
      masterSheetId: '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
      googleServiceAccountEmail: '',
      googlePrivateKey: '',
      masterApprovalWritesEnabled: false,
      resolvedAllowedOrigins: ['https://www.theleasingcompany.in'],
    },
    authService: {
      verifyAccessToken: async () => null,
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => true,
    },
    db: {
      isConfigured: () => true,
      ping: async () => ({ ok: true, latencyMs: 4 }),
    },
  } as unknown as TlcServerDeps;

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const healthUrl = `http://127.0.0.1:${addr.port}/api/health`;

    // 1. Unset commit env -> null
    const resNull = await fetch(healthUrl);
    assert.equal(resNull.status, 200);
    const bodyNull = await resNull.json();
    assert.equal(bodyNull.ok, true);
    assert.equal(bodyNull.releaseCommit, null);
    assert.equal(bodyNull.integrations.releaseCommit, null);

    // 2. Valid RENDER_GIT_COMMIT -> normalized hex SHA
    process.env.RENDER_GIT_COMMIT = '527F3ED0123456789ABCDEF0123456789ABCDEF0';
    const resSha = await fetch(healthUrl);
    assert.equal(resSha.status, 200);
    const bodySha = await resSha.json();
    assert.equal(bodySha.releaseCommit, '527f3ed0123456789abcdef0123456789abcdef0');
    assert.equal(bodySha.integrations.releaseCommit, '527f3ed0123456789abcdef0123456789abcdef0');

    // 3. Invalid secret-like string -> sanitized to null (zero leak)
    process.env.RENDER_GIT_COMMIT = 'secret_value_that_must_never_appear';
    const resInvalid = await fetch(healthUrl);
    const textInvalid = await resInvalid.text();
    assert.doesNotMatch(textInvalid, /secret_value_that_must_never_appear/);
    const bodyInvalid = JSON.parse(textInvalid);
    assert.equal(bodyInvalid.releaseCommit, null);
    assert.equal(bodyInvalid.integrations.releaseCommit, null);
  } finally {
    for (const k of keys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    server.close();
    server.closeAllConnections();
  }
});
