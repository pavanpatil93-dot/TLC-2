import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { AccountStatus, UserRole } from '../src/types/tlc.js';
import type { AuthService, AuthServiceResult, ProfileLookupFn, SessionPayload } from './auth.js';
import type { ServerRuntimeConfig } from './config.js';
import {
  AuthenticatedPrincipal,
  isAllowedPublicRegistrationRole,
  isAllowedTeamEmail,
  isStaffRole,
  normalizeAccountStatus,
  normalizeRole,
  resolveAuthoritativeRole,
} from './roles.js';

export const LOCAL_AUTH_SESSION_COOKIE = 'tlc_session';

const ACCESS_TOKEN_TTL_SEC = 60 * 60 * 24; // 24 hours
const REFRESH_TOKEN_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function resolveJwtSecret(): string {
  const secret = (
    process.env.SESSION_SECRET ||
    process.env.TLC_SESSION_SECRET ||
    process.env.JWT_SECRET ||
    ''
  ).trim();
  if (secret.length >= 16) return secret;
  return crypto.createHash('sha256').update(process.env.DATABASE_URL || 'tlc-local-auth').digest('hex');
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const [, salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}

export function signLocalJwt(payload: {
  sub: string;
  email: string;
  role: string;
  sid: string;
  ttlSeconds?: number;
}): { token: string; expiresAt: number } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (payload.ttlSeconds ?? ACCESS_TOKEN_TTL_SEC);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      sid: payload.sid,
      iat: now,
      exp,
    })
  );
  const signingInput = `${header}.${body}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', resolveJwtSecret()).update(signingInput).digest()
  );
  return { token: `${signingInput}.${sig}`, expiresAt: exp };
}

export function verifyLocalJwt(token: string): {
  sub: string;
  email: string;
  role: string;
  sid: string;
  exp: number;
} | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', resolveJwtSecret()).update(`${header}.${body}`).digest()
  );
  const a = Buffer.from(expectedSig);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as {
      sub?: string;
      email?: string;
      role?: string;
      sid?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      sub: parsed.sub,
      email: parsed.email,
      role: parsed.role || UserRole.CLIENT,
      sid: parsed.sid || '',
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export const LOCAL_AUTH_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.tlc_local_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  company TEXT,
  rera_number TEXT,
  role TEXT NOT NULL DEFAULT 'Registered Client',
  status TEXT NOT NULL DEFAULT 'Active',
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tlc_local_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.tlc_local_users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_local_sessions_user ON public.tlc_local_sessions(user_id);
`;

interface LocalUserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  company: string | null;
  rera_number: string | null;
  role: string;
  status: string;
  email_verified: boolean;
}

export interface LocalAuthServiceOptions {
  pool?: Pool | null;
  getUserOverride?: (token: string) => Promise<{
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    app_metadata?: Record<string, unknown>;
  } | null>;
}

export function createLocalAuthService(
  config: ServerRuntimeConfig,
  profileLookup?: ProfileLookupFn,
  options: LocalAuthServiceOptions = {}
): AuthService {
  const pool = options.pool ?? null;
  const memUsers = new Map<string, LocalUserRow>();
  const memSessions = new Map<string, { id: string; userId: string; expiresAtMs: number; revoked: boolean }>();

  async function buildPrincipal(user: {
    id: string;
    email: string;
    name?: string;
    phone?: string;
    company?: string;
    reraNumber?: string;
    role?: string;
    status?: string;
  }): Promise<AuthenticatedPrincipal> {
    const profile = profileLookup ? await profileLookup(user.id, user.email).catch(() => null) : null;
    const rawRole = profile?.role || user.role || UserRole.CLIENT;
    const role = resolveAuthoritativeRole(rawRole, user.email);
    const status = normalizeAccountStatus(profile?.status || user.status || 'Active');
    const resolvedId = profile?.userId || user.id;
    return {
      id: resolvedId,
      userId: resolvedId,
      email: user.email.toLowerCase(),
      name: profile?.name || user.name || user.email.split('@')[0],
      role,
      division: 'Commercial',
      status,
      phone: profile?.phone || user.phone || undefined,
      company: profile?.company || user.company || undefined,
      reraNumber: profile?.reraNumber || user.reraNumber || undefined,
      emailVerified: true,
      authProvider: isStaffRole(role) ? 'staff' : 'email',
      tokenVerified: true,
    } as AuthenticatedPrincipal;
  }

  async function createSessionForUser(user: LocalUserRow): Promise<SessionPayload> {
    const sessionId = crypto.randomUUID();
    const refreshRaw = crypto.randomBytes(32).toString('hex');
    const refreshHash = crypto.createHash('sha256').update(refreshRaw).digest('hex');
    const refreshExpIso = new Date(Date.now() + REFRESH_TOKEN_TTL_SEC * 1000).toISOString();

    if (pool) {
      await pool.query(
        `INSERT INTO public.tlc_local_sessions (id, user_id, refresh_token_hash, expires_at)
         VALUES ($1, $2, $3, $4::timestamptz)`,
        [sessionId, user.id, refreshHash, refreshExpIso]
      ).catch(() => {});
    } else {
      memSessions.set(refreshHash, {
        id: sessionId,
        userId: user.id,
        expiresAtMs: Date.now() + REFRESH_TOKEN_TTL_SEC * 1000,
        revoked: false,
      });
    }

    const { token, expiresAt } = signLocalJwt({
      sub: user.id,
      email: user.email,
      role: user.role,
      sid: sessionId,
    });

    const principal = await buildPrincipal({
      id: user.id,
      email: user.email,
      name: user.full_name,
      phone: user.phone || undefined,
      company: user.company || undefined,
      reraNumber: user.rera_number || undefined,
      role: user.role,
      status: user.status,
    });

    return {
      accessToken: token,
      refreshToken: refreshRaw,
      expiresAt,
      principal,
    };
  }

  return {
    isConfigured() {
      return Boolean(pool || options.getUserOverride || true);
    },

    async verifyAccessToken(token: string) {
      const clean = String(token || '').trim();
      if (!clean) return null;
      if (options.getUserOverride) {
        const overridden = await options.getUserOverride(clean).catch(() => null);
        if (!overridden?.id || !overridden.email) return null;
        return buildPrincipal({
          id: overridden.id,
          email: overridden.email,
          name: String(overridden.user_metadata?.name || ''),
          role: String(overridden.app_metadata?.role || overridden.user_metadata?.role || UserRole.CLIENT),
        });
      }

      const decoded = verifyLocalJwt(clean);
      if (!decoded) return null;

      if (pool) {
        if (decoded.sid) {
          const sCheck = await pool
            .query<{ id: string }>(
              `SELECT id::text FROM public.tlc_local_sessions
               WHERE id::text = $1 AND revoked_at IS NULL AND expires_at > NOW()
               LIMIT 1`,
              [decoded.sid]
            )
            .catch((err) => {
              console.error('[local-auth] session check failed:', err instanceof Error ? err.message : err);
              return null;
            });
          if (sCheck && sCheck.rows.length === 0) {
            return null;
          }
        }
        const r = await pool
          .query<LocalUserRow>(
            `SELECT * FROM public.tlc_local_users WHERE id::text = $1 LIMIT 1`,
            [decoded.sub]
          )
          .catch((err) => {
            console.error('[local-auth] user lookup failed:', err instanceof Error ? err.message : err);
            return { rows: [] as LocalUserRow[] };
          });
        if (r.rows[0]) {
          const u = r.rows[0];
          return buildPrincipal({
            id: u.id,
            email: u.email,
            name: u.full_name,
            phone: u.phone || undefined,
            company: u.company || undefined,
            reraNumber: u.rera_number || undefined,
            role: u.role,
            status: u.status,
          });
        }
      }

      return buildPrincipal({
        id: decoded.sub,
        email: decoded.email,
        role: decoded.role,
      });
    },

    invalidatePrincipalCache() {
      // Local JWTs read fresh state directly from PostgreSQL on verification
    },

    async refreshSession(refreshToken: string): Promise<AuthServiceResult<SessionPayload>> {
      const clean = String(refreshToken || '').trim();
      if (!clean) {
        return { ok: false, statusCode: 401, message: 'Refresh token missing.' };
      }
      const refreshHash = crypto.createHash('sha256').update(clean).digest('hex');

      if (pool) {
        const sRes = await pool
          .query<{ id: string; user_id: string }>(
            `SELECT id::text, user_id::text FROM public.tlc_local_sessions
             WHERE refresh_token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()
             LIMIT 1`,
            [refreshHash]
          )
          .catch(() => ({ rows: [] as Array<{ id: string; user_id: string }> }));
        const row = sRes.rows[0];
        if (!row) return { ok: false, statusCode: 401, message: 'Session expired. Please sign in again.' };

        const uRes = await pool
          .query<LocalUserRow>(`SELECT * FROM public.tlc_local_users WHERE id::text = $1 LIMIT 1`, [row.user_id])
          .catch(() => ({ rows: [] as LocalUserRow[] }));
        if (!uRes.rows[0]) return { ok: false, statusCode: 401, message: 'Account not found.' };

        const session = await createSessionForUser(uRes.rows[0]);
        return { ok: true, statusCode: 200, message: 'Session refreshed.', data: session };
      }

      const mem = memSessions.get(refreshHash);
      if (!mem || mem.revoked || mem.expiresAtMs < Date.now()) {
        return { ok: false, statusCode: 401, message: 'Session expired.' };
      }
      const user = Array.from(memUsers.values()).find((u) => u.id === mem.userId);
      if (!user) return { ok: false, statusCode: 401, message: 'Account not found.' };
      const session = await createSessionForUser(user);
      return { ok: true, statusCode: 200, message: 'Session refreshed.', data: session };
    },

    async signInWithPassword(
      email: string,
      password: string,
      requireStaff: boolean
    ): Promise<AuthServiceResult<SessionPayload>> {
      const normEmail = String(email || '').trim().toLowerCase();
      if (!normEmail || !password) {
        return { ok: false, statusCode: 400, message: 'Email and password are required.' };
      }
      if (requireStaff && !config.staffSignInEnabled) {
        return { ok: false, statusCode: 403, message: 'Staff sign-in is disabled.' };
      }
      if (requireStaff && !isAllowedTeamEmail(normEmail)) {
        return {
          ok: false,
          statusCode: 403,
          message: 'Use your authorized @theleasingcompany.in team email.',
        };
      }

      let user: LocalUserRow | null = null;
      if (pool) {
        const res = await pool
          .query<LocalUserRow>(
            `SELECT * FROM public.tlc_local_users WHERE LOWER(email) = $1 LIMIT 1`,
            [normEmail]
          )
          .catch((err) => {
            console.error('[local-auth] login user query failed:', err instanceof Error ? err.message : err);
            return null;
          });
        if (!res) {
          return {
            ok: false,
            statusCode: 503,
            message: 'Authentication database error. Ensure 001_hostinger_auth_and_core.sql has been applied.',
          };
        }
        user = res.rows[0] || null;
      } else {
        user = memUsers.get(normEmail) || null;
      }

      if (!user || !verifyPassword(password, user.password_hash)) {
        return { ok: false, statusCode: 401, message: 'Invalid email or password.' };
      }
      if (user.status && user.status.toLowerCase() === 'suspended') {
        return { ok: false, statusCode: 403, message: 'Your account is suspended. Contact TLC Administration.' };
      }
      if (requireStaff && !isStaffRole(normalizeRole(user.role))) {
        return { ok: false, statusCode: 403, message: 'Staff role required.' };
      }

      if (pool) {
        await pool
          .query(`UPDATE public.tlc_local_users SET last_login_at = NOW() WHERE id::text = $1`, [user.id])
          .catch(() => {});
      }

      const session = await createSessionForUser(user);
      return { ok: true, statusCode: 200, message: 'Signed in.', data: session };
    },

    async registerUser(payload: {
      name: string;
      email: string;
      phone: string;
      role: UserRole;
      password: string;
      company?: string;
      reraNumber?: string;
      deferredOnboarding?: boolean;
      redirectOrigin?: string;
    }): Promise<AuthServiceResult<Partial<SessionPayload>>> {
      const normEmail = String(payload.email || '').trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) {
        return { ok: false, statusCode: 400, message: 'Enter a valid email address.' };
      }
      if (!payload.password || payload.password.length < 8) {
        return { ok: false, statusCode: 400, message: 'Password must be at least 8 characters.' };
      }
      if (!isAllowedPublicRegistrationRole(payload.role)) {
        return { ok: false, statusCode: 403, message: 'Selected role cannot self-register.' };
      }

      const passwordHash = hashPassword(payload.password);
      let user: LocalUserRow = {
        id: crypto.randomUUID(),
        email: normEmail,
        password_hash: passwordHash,
        full_name: payload.name.trim(),
        phone: payload.phone?.trim() || null,
        company: payload.company?.trim() || null,
        rera_number: payload.reraNumber?.trim() || null,
        role: payload.role,
        status: 'Active',
        email_verified: true,
      };

      if (pool) {
        try {
          const ins = await pool.query<LocalUserRow>(
            `INSERT INTO public.tlc_local_users
               (email, password_hash, full_name, phone, company, rera_number, role, status, email_verified)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'Active',TRUE)
             RETURNING *`,
            [user.email, user.password_hash, user.full_name, user.phone, user.company, user.rera_number, user.role]
          );
          if (ins.rows[0]) user = ins.rows[0];
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === '23505') {
            return { ok: false, statusCode: 409, message: 'An account with this email already exists.' };
          }
          console.error('[local-auth] registerUser failed:', err instanceof Error ? err.message : err);
          return { ok: false, statusCode: 500, message: 'Could not create account.' };
        }
      } else {
        if (memUsers.has(normEmail)) {
          return { ok: false, statusCode: 409, message: 'An account with this email already exists.' };
        }
        memUsers.set(normEmail, user);
      }

      const session = await createSessionForUser(user);
      return { ok: true, statusCode: 201, message: 'Account created.', data: session };
    },

    async resendVerificationEmail() {
      return { ok: true, statusCode: 200, message: 'Local accounts are verified immediately.' };
    },

    async sendPhoneOtp() {
      return {
        ok: false,
        statusCode: 501,
        message: 'SMS OTP is not enabled on Hostinger local auth. Please sign in with email and password.',
      };
    },

    async verifyPhoneOtp() {
      return {
        ok: false,
        statusCode: 501,
        message: 'SMS OTP is not enabled on Hostinger local auth. Please sign in with email and password.',
      };
    },

    async requestPasswordReset() {
      return {
        ok: true,
        statusCode: 200,
        message: 'If this account exists, contact The Leasing Company admin desk to reset your password.',
      };
    },

    async completePasswordReset() {
      return {
        ok: false,
        statusCode: 400,
        message: 'Use the TLC admin password reset tool on Hostinger VPS (scripts/seed-admin.ts).',
      };
    },

    async signOut(token?: string, refreshToken?: string) {
      if (pool) {
        if (token) {
          const decoded = verifyLocalJwt(token);
          if (decoded?.sid) {
            await pool
              .query(`UPDATE public.tlc_local_sessions SET revoked_at = NOW() WHERE id::text = $1`, [decoded.sid])
              .catch(() => {});
          }
        }
        if (refreshToken) {
          const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
          await pool
            .query(`UPDATE public.tlc_local_sessions SET revoked_at = NOW() WHERE refresh_token_hash = $1`, [hash])
            .catch(() => {});
        }
      } else if (refreshToken) {
        const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
        const mem = memSessions.get(hash);
        if (mem) mem.revoked = true;
      }
      return { ok: true, statusCode: 200, message: 'Signed out.' };
    },
  };
}
