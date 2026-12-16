import type { AuthServiceResult } from './auth.js';

export interface LogoutProvider {
  refresh(refreshToken: string): Promise<{ accessToken?: string; error?: unknown }>;
  revoke(accessToken: string, scope: 'local'): Promise<{ error?: unknown }>;
}

export function logoutUnconfirmed(): AuthServiceResult {
  return { ok: false, statusCode: 503, code: 'LOGOUT_UNCONFIRMED',
    message: 'Local session cleared, but server sign-out could not be confirmed.' };
}

/** Cookie takes precedence: a stale in-memory bearer may belong to another session.
 * Never issue or return a refreshed token during logout. Revoke only this session.
 */
export async function revokeCurrentSession(
  provider: LogoutProvider | null,
  accessToken?: string,
  refreshToken?: string,
): Promise<AuthServiceResult> {
  const bearer = accessToken?.trim();
  const cookie = refreshToken?.trim();
  if (!bearer && !cookie) return { ok: true, statusCode: 200, code: 'NO_LOCAL_SESSION', message: 'No local session credentials supplied.' };
  if (!provider) return logoutUnconfirmed();
  try {
    let token = bearer;
    if (cookie) {
      const refreshed = await provider.refresh(cookie);
      if (refreshed.error || !refreshed.accessToken?.trim()) return logoutUnconfirmed();
      token = refreshed.accessToken.trim();
    }
    if (!token) return logoutUnconfirmed();
    const result = await provider.revoke(token, 'local');
    if (result.error) return logoutUnconfirmed();
    return { ok: true, statusCode: 200, code: 'SESSION_REVOKED', message: 'Current refresh session revoked.' };
  } catch {
    return logoutUnconfirmed();
  }
}
