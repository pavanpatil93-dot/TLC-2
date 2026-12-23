import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createTlcApiApp } from '../server/app.js';
import { buildPrincipalFromSupabaseUser, type AuthService } from '../server/auth.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { TlcDataRepository, UserProfileRecord } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import { UserRole } from '../src/types/tlc.js';
import type { User } from '@supabase/supabase-js';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'usr-new-1',
    app_metadata: { provider: 'email' },
    user_metadata: { full_name: 'newuser', phone: '', role: UserRole.CLIENT, needs_onboarding: true },
    aud: 'authenticated',
    created_at: '2026-12-23T00:00:00Z',
    email: 'newuser@example.invalid',
    email_confirmed_at: '2026-12-23T00:01:00Z',
    ...overrides,
  } as User;
}

function makeConfig(): ServerRuntimeConfig {
  return {
    port: 0,
    isProduction: false,
    publicHostname: 'http://127.0.0.1:4173',
    resolvedAllowedOrigins: ['http://127.0.0.1:4173', 'http://localhost:4173'],
    supabaseUrl: 'https://cphnghmxnylcmpusmnvl.supabase.co',
    supabaseAnonKey: 'test-anon',
    supabaseProjectRef: 'cphnghmxnylcmpusmnvl',
    expectedSupabaseProjectRef: 'cphnghmxnylcmpusmnvl',
    supabaseProjectMatchesExpected: true,
    supabaseUrlSource: 'test',
    supabaseKeySource: 'test',
    staffSignInEnabled: true,
    masterSheetId: 'test',
    masterApprovalWritesEnabled: false,
  } as unknown as ServerRuntimeConfig;
}

function startFixtureServer() {
  const profiles = new Map<string, UserProfileRecord>();
  const audits: Array<{ action: string; actorRole: string; metadata?: Record<string, unknown> }> = [];
  let resendCalls = 0;

  const principals = new Map<string, Awaited<ReturnType<typeof buildPrincipalFromSupabaseUser>>>();

  const db = {
    async isDatabaseConnected() { return true; },
    async getUserProfile(userId: string) { return profiles.get(userId) ?? null; },
    async getUserProfileById(userId: string) { return profiles.get(userId) ?? null; },
    async listUserProfiles() { return Array.from(profiles.values()); },
    async upsertUserProfile(profile: UserProfileRecord) {
      const existing = profiles.get(profile.userId);
      if (!existing) {
        profiles.set(profile.userId, { ...profile });
      } else {
        // Mirror Postgres upsertUserProfile: never mutate role/status on conflict.
        profiles.set(profile.userId, {
          ...existing,
          email: profile.email,
          name: profile.name,
          phone: profile.phone,
          company: profile.company || existing.company,
          reraNumber: profile.reraNumber || existing.reraNumber,
        });
      }
      return profiles.get(profile.userId) ?? null;
    },
    async completeUserOnboarding(profile: UserProfileRecord) {
      const existing = profiles.get(profile.userId);
      if (!existing) return null;
      if (
        existing.role !== UserRole.CLIENT ||
        existing.status !== 'Active' ||
        (existing.phone || '').replace(/\D/g, '') !== ''
      ) {
        return null;
      }
      const next: UserProfileRecord = {
        ...existing,
        name: profile.name,
        phone: profile.phone,
        role: profile.role,
        status: profile.status,
        company: profile.company || undefined,
        reraNumber: profile.reraNumber || undefined,
      };
      profiles.set(profile.userId, next);
      return next;
    },
    async recordAuditLog(entry: { action: string; actorRole: string; metadata?: Record<string, unknown> }) {
      audits.push(entry);
    },
    async listProperties() { return []; },
    async listProjects() { return []; },
    async listCentralMedia() { return []; },
    async listBrokerProfiles() { return []; },
    async listBrokerRequirements() { return []; },
    async listEnquiries() { return []; },
    async listReverificationRequests() { return []; },
  } as unknown as TlcDataRepository;

  const authService: AuthService = {
    isConfigured: () => true,
    async verifyAccessToken(token: string) {
      return principals.get(token) ?? null;
    },
    async refreshSession() { return { ok: false, statusCode: 401, message: 'No session' }; },
    async signInWithPassword() { return { ok: false, statusCode: 401, message: 'Invalid' }; },
    async registerUser(payload) {
      if (!payload.deferredOnboarding) {
        return { ok: false, statusCode: 400, message: 'Expected deferred onboarding' };
      }
      if (!payload.email.includes('@') || payload.password.length < 8) {
        return { ok: false, statusCode: 400, message: 'Invalid email or password' };
      }
      const user = makeUser({ id: 'usr-deferred-1', email: payload.email.trim().toLowerCase() });
      const principal = await buildPrincipalFromSupabaseUser(user, async (id) => profiles.get(id) ?? null);
      principals.set('tok-deferred-1', principal);
      return {
        ok: true,
        statusCode: 201,
        message: 'Check your email to confirm your account.',
        data: { principal },
      };
    },
    async resendVerificationEmail() {
      resendCalls += 1;
      return {
        ok: true,
        statusCode: 200,
        message: 'If an unverified account exists for that email, a verification link has been sent.',
      };
    },
    async sendPhoneOtp() { return { ok: false, statusCode: 503, message: 'Disabled' }; },
    async verifyPhoneOtp() { return { ok: false, statusCode: 503, message: 'Disabled' }; },
    async requestPasswordReset() { return { ok: true, statusCode: 200, message: 'Sent' }; },
    async completePasswordReset() { return { ok: false, statusCode: 400, message: 'Unused' }; },
    async signOut() { return { ok: true, statusCode: 200, message: 'Signed out' }; },
  };

  const masterSheet = {
    isConfigured: () => false,
    isAuthorizedSheet: () => false,
  } as unknown as MasterSheetService;

  const app = createTlcApiApp({
    config: makeConfig(),
    authService,
    db,
    masterSheet,
  });

  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    profiles: typeof profiles;
    principals: typeof principals;
    audits: typeof audits;
    getResendCalls: () => number;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        profiles,
        principals,
        audits,
        getResendCalls: () => resendCalls,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

test('buildPrincipalFromSupabaseUser sets needsOnboarding only for deferred-onboarding Clients without phone', async () => {
  const newUser = await buildPrincipalFromSupabaseUser(makeUser());
  assert.equal(newUser.needsOnboarding, true);
  assert.equal(newUser.role, UserRole.CLIENT);

  const existingClientNoPhone = await buildPrincipalFromSupabaseUser(
    makeUser({ user_metadata: { full_name: 'Legacy Client', phone: '' } })
  );
  assert.equal(existingClientNoPhone.needsOnboarding, undefined);

  const completedClient = await buildPrincipalFromSupabaseUser(
    makeUser(),
    async () => ({
      userId: 'usr-new-1',
      email: 'newuser@example.invalid',
      name: 'Completed User',
      phone: '9876543210',
      role: UserRole.CLIENT,
      status: 'Active',
    })
  );
  assert.equal(completedClient.needsOnboarding, undefined);

  const staffUser = await buildPrincipalFromSupabaseUser(
    makeUser({
      email: 'admin@theleasingcompany.in',
      app_metadata: { provider: 'email', role: UserRole.ADMIN },
      user_metadata: { needs_onboarding: true, phone: '' },
    })
  );
  assert.equal(staffUser.needsOnboarding, undefined);
});

test('deferred registration, resend cooldown, and one-time onboarding enforce security invariants', async () => {
  const fixture = await startFixtureServer();
  try {
    // 1. Deferred registration requires only email + 8-char password
    const badReg = await fetch(`${fixture.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'new@example.invalid', password: 'short', deferredOnboarding: true }),
    });
    assert.equal(badReg.status, 400);

    const okReg = await fetch(`${fixture.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'NewUser@Example.Invalid',
        password: 'valid-password-123',
        role: UserRole.SUPER_ADMIN, // ignored when deferredOnboarding is true
        deferredOnboarding: true,
      }),
    });
    assert.equal(okReg.status, 201);
    const regJson = await okReg.json();
    assert.equal(regJson.ok, true);
    assert.equal(regJson.data.principal.role, UserRole.CLIENT);
    assert.equal(regJson.data.principal.needsOnboarding, true);
    assert.equal(fixture.profiles.get('usr-deferred-1')?.phone, '');
    assert.equal(fixture.profiles.get('usr-deferred-1')?.role, UserRole.CLIENT);

    // 2. Resend verification rate limit (60s cooldown) + non-enumeration
    const badEmailResend = await fetch(`${fixture.baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badEmailResend.status, 400);

    const resend1 = await fetch(`${fixture.baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.invalid' }),
    });
    assert.equal(resend1.status, 200);
    assert.equal(fixture.getResendCalls(), 1);

    const resend2 = await fetch(`${fixture.baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'NEWUSER@example.invalid' }),
    });
    assert.equal(resend2.status, 429);
    const resend2Json = await resend2.json();
    assert.equal(resend2Json.code, 'RATE_LIMITED');
    assert.ok(resend2Json.retryAfterSeconds > 0);
    assert.equal(fixture.getResendCalls(), 1);

    // 3. Unauthenticated onboarding rejected
    const unauth = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: UserRole.CLIENT, name: 'Test User', phone: '9876543210' }),
    });
    assert.equal(unauth.status, 401);

    // 4. Privilege escalation blocked on onboarding
    const escalate = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-deferred-1',
      },
      body: JSON.stringify({ role: UserRole.SUPER_ADMIN, name: 'Test Escalate', phone: '9876543210' }),
    });
    assert.equal(escalate.status, 403);
    assert.equal((await escalate.json()).code, 'PRIVILEGE_ESCALATION_BLOCKED');

    // 5. Missing company rejected for Developer / Broker
    const missingCo = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-deferred-1',
      },
      body: JSON.stringify({ role: UserRole.DEVELOPER, name: 'Dev User', phone: '9876543210' }),
    });
    assert.equal(missingCo.status, 400);
    assert.equal((await missingCo.json()).code, 'COMPANY_REQUIRED');

    // 6. Valid Developer onboarding persists Pending Approval (never auto-grants privileges)
    const onbOk = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-deferred-1',
      },
      body: JSON.stringify({
        role: UserRole.DEVELOPER,
        name: 'Synthetic Developer',
        phone: '+91 9876543210',
        company: 'Synthetic Buildcon Pvt Ltd',
        reraNumber: 'P52100099999',
      }),
    });
    assert.equal(onbOk.status, 200);
    const onbJson = await onbOk.json();
    assert.equal(onbJson.ok, true);
    assert.equal(onbJson.data.principal.role, UserRole.DEVELOPER);
    assert.equal(onbJson.data.principal.status, 'Pending Approval');
    assert.equal(onbJson.data.principal.needsOnboarding, false);
    assert.equal(onbJson.data.principal.company, 'Synthetic Buildcon Pvt Ltd');
    assert.equal(fixture.profiles.get('usr-deferred-1')?.status, 'Pending Approval');
    assert.ok(fixture.audits.some((a) => a.action === 'ONBOARDING_COMPLETED'));

    // 7. Re-running onboarding fails closed (409) even with stale token
    const replay = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-deferred-1',
      },
      body: JSON.stringify({
        role: UserRole.CLIENT,
        name: 'Replay User',
        phone: '9876543210',
      }),
    });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).code, 'ONBOARDING_ALREADY_COMPLETED');
    assert.equal(fixture.profiles.get('usr-deferred-1')?.role, UserRole.DEVELOPER);

    // 8. Existing user (needsOnboarding absent) bypasses onboarding endpoint (409)
    fixture.principals.set('tok-existing', {
      id: 'usr-existing',
      email: 'existing@example.invalid',
      name: 'Existing Client',
      phone: '9999999999',
      role: UserRole.CLIENT,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    });
    const existingTry = await fetch(`${fixture.baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-existing',
      },
      body: JSON.stringify({ role: UserRole.BROKER, name: 'Existing Client', phone: '9999999999', company: 'X' }),
    });
    assert.equal(existingTry.status, 409);
  } finally {
    await fixture.close();
  }
});
