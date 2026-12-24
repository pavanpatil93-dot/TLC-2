import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';
import { authCallbackUrl } from './authRedirect.js';
import { revokeCurrentSession } from './authLogout.js';
import {
  BoundedKeyedSingleflightCache,
  type EgressTelemetryCollector,
  extractJwtExpiryMs,
  hashBearerTokenForCacheKey,
} from './egressCacheAndTelemetry.js';
import { AccountStatus, UserRole } from '../src/types/tlc.js';
import { ServerRuntimeConfig, STAFF_EMAIL_DOMAIN } from './config.js';
import {
  AuthenticatedPrincipal,
  isAllowedPublicRegistrationRole,
  isAllowedTeamEmail,
  isStaffRole,
  normalizeAccountStatus,
  normalizeRole,
  resolveAuthoritativeRole,
} from './roles.js';

export interface AuthServiceResult<T = unknown> {
  ok: boolean;
  statusCode: number;
  message: string;
  code?: string;
  data?: T;
}

export interface SessionPayload {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  principal: AuthenticatedPrincipal;
}

export interface ProfileLookupFn {
  (userId: string, email: string): Promise<{
    userId?: string;
    email?: string;
    role?: string;
    status?: AccountStatus;
    name?: string;
    phone?: string;
    company?: string;
    reraNumber?: string;
  } | null>;
}

export interface AuthService {
  isConfigured(): boolean;
  verifyAccessToken(token: string): Promise<AuthenticatedPrincipal | null>;
  invalidatePrincipalCache?(userId?: string, email?: string, rawToken?: string): void;
  refreshSession(refreshToken: string): Promise<AuthServiceResult<SessionPayload>>;
  signInWithPassword(
    email: string,
    password: string,
    requireStaff: boolean
  ): Promise<AuthServiceResult<SessionPayload>>;
  registerUser(payload: {
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    password: string;
    company?: string;
    reraNumber?: string;
    deferredOnboarding?: boolean;
    redirectOrigin?: string;
  }): Promise<AuthServiceResult<Partial<SessionPayload>>>;
  resendVerificationEmail?(email: string, redirectOrigin?: string): Promise<AuthServiceResult>;
  sendPhoneOtp(phone: string): Promise<AuthServiceResult>;
  verifyPhoneOtp(phone: string, token: string): Promise<AuthServiceResult<SessionPayload>>;
  requestPasswordReset(email: string, redirectOrigin?: string): Promise<AuthServiceResult>;
  completePasswordReset(payload: {
    accessToken?: string;
    refreshToken?: string;
    tokenHash?: string;
    type?: string;
    newPassword: string;
  }): Promise<AuthServiceResult<{ email?: string }>>;
  signOut(token?: string, refreshToken?: string): Promise<AuthServiceResult>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      principal?: AuthenticatedPrincipal | null;
      accessToken?: string;
    }
  }
}

function normalizeIndianPhoneE164(phone: string): { digits: string; e164: string } | null {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return { digits, e164: `+91${digits}` };
}

export async function buildPrincipalFromSupabaseUser(
  user: User,
  profileLookup?: ProfileLookupFn
): Promise<AuthenticatedPrincipal> {
  const email = (user.email || '').trim().toLowerCase();
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const userMeta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const dbProfile = profileLookup ? await profileLookup(user.id, email) : null;

  // Role precedence: DB authoritative profile > Supabase app_metadata (server-managed) > restricted user_metadata
  // Personal-email staff require an allowlisted exact address AND an authoritative, matching profile.
  const rawRoleCandidate = dbProfile?.role ?? appMeta.role ?? (isStaffRole(normalizeRole(userMeta.role)) ? UserRole.CLIENT : userMeta.role) ?? UserRole.CLIENT;
  const resolvedRole = resolveAuthoritativeRole(rawRoleCandidate, email);
  const personalStaff = isStaffRole(resolvedRole) && !email.endsWith(STAFF_EMAIL_DOMAIN);
  const matchingProfile = dbProfile?.userId === user.id && dbProfile.email?.trim().toLowerCase() === email &&
    dbProfile.status === 'Active' && dbProfile.role === rawRoleCandidate;
  const authoritativeRole = isStaffRole(resolvedRole) &&
    (!user.email_confirmed_at || (!dbProfile && !appMeta.role) || (personalStaff && !matchingProfile))
      ? UserRole.CLIENT : resolvedRole;

  const statusCandidate = dbProfile?.status ?? appMeta.status ?? userMeta.account_status ?? 'Active';
  const status = normalizeAccountStatus(statusCandidate);

  const phoneRaw = dbProfile?.phone || user.phone || String(userMeta.phone || '');
  const phoneDigits = phoneRaw.replace(/\D/g, '').slice(-10);

  const providerRaw = String(appMeta.provider || 'email').toLowerCase();
  const authProvider: AuthenticatedPrincipal['authProvider'] = isStaffRole(authoritativeRole)
    ? 'staff'
    : providerRaw === 'phone'
      ? 'otp'
      : providerRaw === 'google'
        ? 'google'
        : 'email';

  const needsOnboarding =
    !isStaffRole(authoritativeRole) &&
    authoritativeRole === UserRole.CLIENT &&
    status === 'Active' &&
    !phoneDigits &&
    userMeta.needs_onboarding === true;

  return {
    id: user.id,
    email: email || `user.${phoneDigits || user.id.slice(0, 6)}@otp.theleasingcompany.local`,
    name:
      dbProfile?.name ||
      String(userMeta.full_name || userMeta.name || '').trim() ||
      (email ? email.split('@')[0] : 'TLC Member'),
    phone: phoneDigits,
    role: authoritativeRole,
    status,
    company: dbProfile?.company || (typeof userMeta.company === 'string' ? userMeta.company : undefined),
    reraNumber:
      dbProfile?.reraNumber ||
      (typeof userMeta.rera_number === 'string' ? userMeta.rera_number : undefined),
    division: isStaffRole(authoritativeRole) ? 'All Businesses' : 'External Portal',
    authProvider,
    ...(needsOnboarding ? { needsOnboarding: true } : {}),
    tokenVerified: true,
  };
}

export interface SupabaseAuthServiceOptions {
  tokenCacheTtlMs?: number;
  telemetry?: EgressTelemetryCollector;
  getUserOverride?: (token: string) => Promise<{
    data: { user: User | null };
    error: { message?: string; status?: number } | null;
  }>;
}

export function createSupabaseAuthService(
  config: ServerRuntimeConfig,
  profileLookup?: ProfileLookupFn,
  options: SupabaseAuthServiceOptions = {}
): AuthService {
  const configured = Boolean(
    options.getUserOverride ||
      (config.supabaseUrl && config.supabaseAnonKey && config.supabaseProjectMatchesExpected)
  );
  const tokenCacheTtlMs =
    options.tokenCacheTtlMs ??
    Math.max(0, Number(process.env.TLC_AUTH_TOKEN_CACHE_TTL_MS ?? 15_000) || 15_000);
  const principalCache = new BoundedKeyedSingleflightCache<AuthenticatedPrincipal | null>({
    ttlMs: Math.min(60_000, tokenCacheTtlMs),
    maxEntries: 500,
    bucket: 'user_profiles',
    telemetry: options.telemetry,
  });

  function createStatelessClient(): SupabaseClient | null {
    if (!config.supabaseUrl || !config.supabaseAnonKey || !config.supabaseProjectMatchesExpected) {
      return null;
    }
    return createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  function invalidateCachedPrincipal(userId?: string, email?: string, rawToken?: string): void {
    if (rawToken && rawToken.trim()) {
      principalCache.invalidateKey(hashBearerTokenForCacheKey(rawToken.trim()));
    }
    if (userId && userId.trim()) {
      principalCache.invalidateByTag(`uid:${userId.trim()}`);
    }
    if (email && email.trim()) {
      principalCache.invalidateByTag(`email:${email.trim().toLowerCase()}`);
    }
  }

  function notConfiguredResult(): AuthServiceResult<never> {
    if (config.supabaseUrl && !config.supabaseProjectMatchesExpected) {
      return {
        ok: false,
        statusCode: 503,
        code: 'SUPABASE_PROJECT_MISMATCH',
        message:
          'Configured Supabase URL does not match authorized TLC2-Staging project cphnghmxnylcmpusmnvl. Verify NEXT_PUBLIC_TLC_SUPABASE_URL and TLC_SUPABASE_URL.',
      };
    }
    return {
      ok: false,
      statusCode: 503,
      code: 'SUPABASE_AUTH_NOT_CONFIGURED',
      message:
        'Production Supabase Auth (cphnghmxnylcmpusmnvl) is not yet configured on this server. Set NEXT_PUBLIC_TLC_SUPABASE_URL and NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY on the server.',
    };
  }

  return {
    isConfigured() {
      return configured;
    },

    invalidatePrincipalCache(userId?: string, email?: string, rawToken?: string) {
      invalidateCachedPrincipal(userId, email, rawToken);
    },

    async verifyAccessToken(token: string): Promise<AuthenticatedPrincipal | null> {
      const cleanToken = token.trim();
      if (!cleanToken) return null;
      const client = options.getUserOverride ? null : createStatelessClient();
      if (!options.getUserOverride && !client) return null;

      const jwtExpMs = extractJwtExpiryMs(cleanToken);
      if (jwtExpMs !== undefined && jwtExpMs <= Date.now()) {
        return null;
      }

      const tokenKey = hashBearerTokenForCacheKey(cleanToken);
      return principalCache.getOrLoad(tokenKey, async () => {
        const { data, error } = options.getUserOverride
          ? await options.getUserOverride(cleanToken)
          : await client!.auth.getUser(cleanToken);
        if (error || !data.user) {
          return { value: null, cacheable: false };
        }
        const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);
        if (isStaffRole(principal.role) && !config.staffSignInEnabled) {
          return { value: null, cacheable: false };
        }
        const normEmail = (principal.email || '').trim().toLowerCase();
        return {
          value: principal,
          cacheable: principal.status === 'Active',
          maxExpiresAtMs: jwtExpMs,
          tags: [`uid:${principal.id}`, ...(normEmail ? [`email:${normEmail}`] : [])],
        };
      });
    },

    async refreshSession(refreshToken: string) {
      const client = createStatelessClient();
      if (!client) return notConfiguredResult();
      const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.user || !data.session) {
        const status = error?.status;
        const invalid = status === 400 || status === 401 || status === 403;
        return { ok: false, statusCode: invalid ? 401 : status === 429 ? 429 : 503, message: invalid ? 'Session expired. Please sign in again.' : 'Session renewal temporarily unavailable.' };
      }
      const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);
      if (principal.status === 'Suspended' || (isStaffRole(principal.role) && !config.staffSignInEnabled)) {
        return { ok: false, statusCode: 403, message: 'Account access is restricted.' };
      }
      return { ok: true, statusCode: 200, message: 'Session restored.', data: { accessToken: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at, principal } };
    },

    async signInWithPassword(email: string, password: string, requireStaff: boolean) {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return {
          ok: false,
          statusCode: 400,
          message: 'Email address and password are required.',
        };
      }
      if (requireStaff && (!config.staffSignInEnabled || !isAllowedTeamEmail(cleanEmail))) {
        return {
          ok: false,
          statusCode: 403,
          message: 'TLC Team & Admin sign-in requires a verified work email or explicitly approved personal account.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error || !data.user || !data.session) {
        return {
          ok: false,
          statusCode: 401,
          message: error?.message || 'Invalid email or password.',
        };
      }

      const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);

      if (principal.status === 'Suspended') {
        return {
          ok: false,
          statusCode: 403,
          message: 'This account is suspended. Please contact TLC Administration.',
        };
      }

      if (requireStaff && (!isStaffRole(principal.role) || principal.status !== 'Active')) {
        return {
          ok: false,
          statusCode: 403,
          message: 'This portal is restricted to authorized TLC team & admins.',
        };
      }

      return {
        ok: true,
        statusCode: 200,
        message: `Signed in as ${principal.name} (${principal.role})`,
        data: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
          principal,
        },
      };
    },

    async registerUser(payload) {
      const cleanEmail = payload.email.trim().toLowerCase();
      const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
      const client = createStatelessClient();

      if (payload.deferredOnboarding) {
        if (!emailValid || payload.password.length < 8 || payload.password.length > 128) {
          return {
            ok: false,
            statusCode: 400,
            message: 'Enter a valid email address and a password between 8 and 128 characters.',
          };
        }
        if (!client) return notConfiguredResult();

        const placeholderName = (cleanEmail.split('@')[0] || 'TLC Member').slice(0, 80);
        const emailRedirectTo = authCallbackUrl(config, 'verify', payload.redirectOrigin) || undefined;
        const { data, error } = await client.auth.signUp({
          email: cleanEmail,
          password: payload.password,
          options: {
            ...(emailRedirectTo ? { emailRedirectTo } : {}),
            data: {
              full_name: placeholderName,
              phone: '',
              role: UserRole.CLIENT,
              account_status: 'Active',
              needs_onboarding: true,
            },
          },
        });

        if (error || !data.user) {
          const isRateLimited = error?.status === 429;
          return {
            ok: false,
            statusCode: isRateLimited ? 429 : 400,
            ...(isRateLimited ? { code: 'RATE_LIMITED' } : {}),
            message: isRateLimited
              ? 'Too many requests. Please wait a moment before trying again.'
              : error?.message || 'Unable to create account with Supabase Auth.',
          };
        }

        // Supabase returns an empty identities array for obfuscated duplicate signups.
        // Do not overwrite an existing profile or reveal whether the email exists.
        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          return {
            ok: true,
            statusCode: 201,
            message: 'Check your email to confirm your account.',
          };
        }

        const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);
        if (!data.session) {
          return {
            ok: true,
            statusCode: 201,
            message: 'Check your email to confirm your account.',
            data: { principal },
          };
        }

        return {
          ok: true,
          statusCode: 201,
          message: 'Account created. Complete your profile to get started.',
          data: {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
            expiresAt: data.session.expires_at,
            principal,
          },
        };
      }

      const phoneInfo = normalizeIndianPhoneE164(payload.phone);

      if (!payload.name.trim() || !emailValid || !phoneInfo || payload.password.length < 8) {
        return {
          ok: false,
          statusCode: 400,
          message: 'Full name, valid email, 10-digit Indian mobile number, and an 8+ character password are required.',
        };
      }

      // Block privilege escalation on self-registration
      if (!isAllowedPublicRegistrationRole(payload.role)) {
        return {
          ok: false,
          statusCode: 403,
          code: 'PRIVILEGE_ESCALATION_BLOCKED',
          message: 'Internal Admin and Staff roles cannot be self-registered.',
        };
      }

      if (!client) return notConfiguredResult();

      const needsApproval =
        payload.role === UserRole.BROKER ||
        payload.role === UserRole.OWNER ||
        payload.role === UserRole.DEVELOPER;
      const emailRedirectTo = authCallbackUrl(config, 'verify', payload.redirectOrigin) || undefined;

      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password: payload.password,
        options: {
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
          data: {
            full_name: payload.name.trim(),
            phone: phoneInfo.digits,
            role: payload.role,
            company: payload.company?.trim() || '',
            rera_number: payload.reraNumber?.trim() || '',
            account_status: needsApproval ? 'Pending Approval' : 'Active',
          },
        },
      });

      if (error || !data.user) {
        return {
          ok: false,
          statusCode: 400,
          message: error?.message || 'Unable to create account with Supabase Auth.',
        };
      }

      const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);

      if (!data.session) {
        return {
          ok: true,
          statusCode: 201,
          message:
            'Account registered. Please verify your email address via the link sent by Supabase before signing in.',
          data: { principal },
        };
      }

      return {
        ok: true,
        statusCode: 201,
        message: needsApproval
          ? `Registered as ${payload.role}. Your account is pending TLC Admin verification.`
          : `Welcome ${principal.name}! Account created.`,
        data: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
          principal,
        },
      };
    },

    async resendVerificationEmail(email: string, redirectOrigin?: string) {
      const cleanEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return {
          ok: false,
          statusCode: 400,
          code: 'INVALID_EMAIL',
          message: 'Enter a valid email address.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      const emailRedirectTo = authCallbackUrl(config, 'verify', redirectOrigin) || undefined;
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
      });

      if (error?.status === 429) {
        return {
          ok: false,
          statusCode: 429,
          code: 'RATE_LIMITED',
          message: 'Please wait a moment before requesting another verification email.',
        };
      }

      // Always return a generic message to avoid account enumeration.
      return {
        ok: true,
        statusCode: 200,
        message: 'If an unverified account exists for that email, a verification link has been sent.',
      };
    },

    async sendPhoneOtp(phone: string) {
      const phoneInfo = normalizeIndianPhoneE164(phone);
      if (!phoneInfo) {
        return {
          ok: false,
          statusCode: 400,
          message: 'Enter a valid 10-digit Indian mobile number.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      const { error } = await client.auth.signInWithOtp({
        phone: phoneInfo.e164,
      });

      if (error) {
        return {
          ok: false,
          statusCode: 400,
          message: error.message || 'Unable to send SMS OTP via Supabase Auth.',
        };
      }

      // Strictly never generate or return a simulated OTP code
      return {
        ok: true,
        statusCode: 200,
        message: `Verification OTP sent via SMS to +91 ${phoneInfo.digits}.`,
      };
    },

    async verifyPhoneOtp(phone: string, token: string) {
      const phoneInfo = normalizeIndianPhoneE164(phone);
      const cleanOtp = token.trim();
      if (!phoneInfo || !/^\d{6}$/.test(cleanOtp)) {
        return {
          ok: false,
          statusCode: 400,
          message: 'Valid 10-digit mobile number and 6-digit SMS OTP are required.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      const { data, error } = await client.auth.verifyOtp({
        phone: phoneInfo.e164,
        token: cleanOtp,
        type: 'sms',
      });

      if (error || !data.user || !data.session) {
        return {
          ok: false,
          statusCode: 401,
          message: error?.message || 'Invalid or expired 6-digit OTP.',
        };
      }

      const principal = await buildPrincipalFromSupabaseUser(data.user, profileLookup);
      if (principal.status === 'Suspended') {
        return {
          ok: false,
          statusCode: 403,
          message: 'This account is suspended. Contact TLC Admin.',
        };
      }

      return {
        ok: true,
        statusCode: 200,
        message: `Signed in via verified SMS OTP as ${principal.name}`,
        data: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
          principal,
        },
      };
    },

    async requestPasswordReset(email: string, redirectOrigin?: string) {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return {
          ok: false,
          statusCode: 400,
          message: 'Enter your registered email address to receive a verified password reset link.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      const redirectTo = authCallbackUrl(config, 'recovery', redirectOrigin);
      if (!redirectTo) return { ok: false, statusCode: 503, code: 'AUTH_REDIRECT_UNAVAILABLE', message: 'Password recovery is temporarily unavailable.' };
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, { redirectTo });

      if (error) {
        const isRateLimited = error.status === 429;
        return {
          ok: false,
          statusCode: isRateLimited ? 429 : 400,
          ...(isRateLimited ? { code: 'RATE_LIMITED' } : {}),
          message: isRateLimited
            ? 'Please wait a moment before requesting another password reset link.'
            : error.message || 'Unable to dispatch password reset email.',
        };
      }

      return {
        ok: true,
        statusCode: 200,
        message: 'If an account exists for that email, a verified password reset link has been sent.',
      };
    },

    async completePasswordReset(payload) {
      const newPassword = String(payload.newPassword || '');
      if (newPassword.length < 8 || newPassword.length > 128) {
        return {
          ok: false,
          statusCode: 400,
          code: 'WEAK_PASSWORD',
          message: 'New password must be between 8 and 128 characters.',
        };
      }

      const cleanAccessToken = String(payload.accessToken || '').trim();
      const cleanRefreshToken = String(payload.refreshToken || '').trim();
      const cleanTokenHash = String(payload.tokenHash || '').trim();
      const cleanType = String(payload.type || 'recovery').trim().toLowerCase();

      if (cleanType && cleanType !== 'recovery') {
        return {
          ok: false,
          statusCode: 400,
          code: 'INVALID_RECOVERY_TYPE',
          message: 'Invalid recovery link type. Please request a new password reset email.',
        };
      }

      if (!cleanAccessToken && !cleanTokenHash) {
        return {
          ok: false,
          statusCode: 400,
          code: 'MISSING_RECOVERY_TOKEN',
          message: 'Recovery token is missing or expired. Please request a new password reset link.',
        };
      }

      const client = createStatelessClient();
      if (!client) return notConfiguredResult();

      let verifiedEmail: string | undefined;

      if (cleanTokenHash) {
        const { data: verifyData, error: verifyError } = await client.auth.verifyOtp({
          token_hash: cleanTokenHash,
          type: 'recovery',
        });
        if (verifyError || !verifyData.user || !verifyData.session) {
          return {
            ok: false,
            statusCode: 401,
            code: 'INVALID_RECOVERY_TOKEN',
            message: 'This password reset link is invalid or has expired. Please request a new reset link.',
          };
        }
        verifiedEmail = verifyData.user.email || undefined;
        const { error: updateErr } = await client.auth.updateUser({ password: newPassword });
        if (updateErr) {
          return {
            ok: false,
            statusCode: 400,
            code: 'PASSWORD_UPDATE_FAILED',
            message: updateErr.message || 'Unable to update password. Please choose a different strong password.',
          };
        }
      } else {
        const { data: userData, error: userErr } = await client.auth.getUser(cleanAccessToken);
        if (userErr || !userData.user) {
          return {
            ok: false,
            statusCode: 401,
            code: 'INVALID_RECOVERY_TOKEN',
            message: 'This password reset link is invalid or has expired. Please request a new reset link.',
          };
        }
        verifiedEmail = userData.user.email || undefined;

        if (cleanRefreshToken) {
          const { error: sessionErr } = await client.auth.setSession({
            access_token: cleanAccessToken,
            refresh_token: cleanRefreshToken,
          });
          if (sessionErr) {
            return {
              ok: false,
              statusCode: 401,
              code: 'INVALID_RECOVERY_SESSION',
              message: 'Recovery session could not be verified. Please request a new reset link.',
            };
          }
          const { error: updateErr } = await client.auth.updateUser({ password: newPassword });
          if (updateErr) {
            return {
              ok: false,
              statusCode: 400,
              code: 'PASSWORD_UPDATE_FAILED',
              message: updateErr.message || 'Unable to update password. Please choose a different strong password.',
            };
          }
        } else {
          // Fallback when Supabase delivers only an access_token without a refresh_token
          const goTrueRes = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              apikey: config.supabaseAnonKey,
              Authorization: `Bearer ${cleanAccessToken}`,
            },
            body: JSON.stringify({ password: newPassword }),
          });
          if (!goTrueRes.ok) {
            const body = (await goTrueRes.json().catch(() => ({}))) as {
              msg?: string;
              message?: string;
              error_description?: string;
            };
            return {
              ok: false,
              statusCode: goTrueRes.status === 401 ? 401 : 400,
              code: 'PASSWORD_UPDATE_FAILED',
              message:
                body.msg ||
                body.message ||
                body.error_description ||
                'Unable to update password with this recovery link.',
            };
          }
        }
      }

      invalidateCachedPrincipal(undefined, verifiedEmail, payload.accessToken);
      return {
        ok: true,
        statusCode: 200,
        message: 'Password updated successfully. You can now sign in with your new password.',
        data: { email: verifiedEmail },
      };
    },

    async signOut(token?: string, refreshToken?: string) {
      if (token) invalidateCachedPrincipal(undefined, undefined, token);
      const client = createStatelessClient();
      return revokeCurrentSession(client ? {
        async refresh(cookie) {
          const {data,error}=await client.auth.refreshSession({refresh_token:cookie});
          if (data.session?.access_token) {
            invalidateCachedPrincipal(data.user?.id, data.user?.email, data.session.access_token);
          }
          return {accessToken:data.session?.access_token,error};
        },
        async revoke(accessToken,scope) {
          invalidateCachedPrincipal(undefined, undefined, accessToken);
          return client.auth.admin.signOut(accessToken,scope);
        },
      } : null,token,refreshToken);
    },
  };
}

export function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    return '';
  }
  return header.slice(7).trim();
}

export function createAuthMiddlewares(authService: AuthService) {
  const attachPrincipal = async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    req.accessToken = token || undefined;
    if (!token) {
      req.principal = null;
      next();
      return;
    }
    try {
      req.principal = await authService.verifyAccessToken(token);
    } catch {
      req.principal = null;
    }
    next();
  };

  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!req.principal) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Sign in with a valid Supabase session.',
      });
      return;
    }
    if (req.principal.status === 'Suspended') {
      res.status(403).json({
        ok: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account is suspended. Contact TLC Administration.',
      });
      return;
    }
    next();
  };

  const requirePermission = (
    check: (principal: AuthenticatedPrincipal) => boolean,
    deniedMessage = 'You do not have permission to access this resource.'
  ) => {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.principal) {
        res.status(401).json({
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Authentication required.',
        });
        return;
      }
      if (req.principal.status === 'Suspended' || !check(req.principal)) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN',
          message: deniedMessage,
        });
        return;
      }
      next();
    };
  };

  return { attachPrincipal, requireAuth, requirePermission };
}
