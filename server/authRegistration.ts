import type { AuthServiceResult, SessionPayload } from './auth.js';
import type { UserProfileRecord } from './db.js';
import { normalizeRole, resolveAuthoritativeRole } from './roles.js';

/** Never deliver a new session until its authoritative TLC profile is persisted. */
export async function confirmRegistrationProfile(
  result: AuthServiceResult<Partial<SessionPayload>>,
  persist: (profile: UserProfileRecord) => Promise<UserProfileRecord | null>,
): Promise<AuthServiceResult<Partial<SessionPayload>>> {
  if (!result.ok) return result;
  const principal = result.data?.principal;
  // Supabase's obfuscated duplicate-signup success has no principal or session.
  if (!principal && !result.data?.accessToken && !result.data?.refreshToken) return result;
  const failed = (): AuthServiceResult<Partial<SessionPayload>> => ({
    ok: false, statusCode: 503, code: 'REGISTRATION_PROFILE_NOT_CONFIRMED',
    message: 'Account setup could not be confirmed. Contact TLC support before retrying registration.',
  });
  if (!principal) return failed();
  try {
    const stored = await persist({
      userId: principal.id, email: principal.email, name: principal.name,
      phone: principal.phone, role: principal.role, status: principal.status,
      company: principal.company, reraNumber: principal.reraNumber,
    });
    if (!stored || stored.userId !== principal.id ||
        stored.email.trim().toLowerCase() !== principal.email.trim().toLowerCase() ||
        normalizeRole(stored.role) !== principal.role ||
        resolveAuthoritativeRole(stored.role, stored.email) !== principal.role ||
        stored.status !== principal.status || stored.status === 'Suspended') return failed();
    return result;
  } catch {
    return failed();
  }
}
