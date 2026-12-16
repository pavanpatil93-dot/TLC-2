import type { AuthServiceResult } from './auth.js';
import { verifyLiveSession, type SessionLookup } from './sessionLiveness.js';

export interface EmailVerificationUser { id: string; email?: string; email_confirmed_at?: string | null }
export interface EmailVerificationProvider {
  exchange(tokenHash: string, type: 'email' | 'signup'): Promise<{ user?: EmailVerificationUser | null; accessToken?: string; error?: unknown }>;
  verifyUser(token: string): Promise<EmailVerificationUser | null>;
  revoke(token: string): Promise<{ error?: unknown }>;
}
export function parseEmailVerificationCommand(input: unknown): { tokenHash: string; type: 'email' | 'signup' } | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (Object.keys(record).length !== 2 || !Object.prototype.hasOwnProperty.call(record,'tokenHash') || !Object.prototype.hasOwnProperty.call(record,'type')) return null;
  if (typeof record.tokenHash !== 'string' || !/^[A-Za-z0-9_-]{16,512}$/.test(record.tokenHash)) return null;
  if (record.type !== 'email' && record.type !== 'signup') return null;
  return { tokenHash: record.tokenHash, type: record.type };
}
const rejected = (): AuthServiceResult => ({ok:false,statusCode:400,code:'EMAIL_VERIFICATION_INVALID',message:'This email verification link could not be confirmed. Please request a new link or sign in.'});
const unavailable = (): AuthServiceResult => ({ok:false,statusCode:503,code:'EMAIL_VERIFICATION_UNCONFIRMED',message:'Email verification could not be confirmed. Please sign in or contact TLC support.'});

/** Confirmation-only: no session, identity, role or profile data leaves this boundary. */
export async function confirmEmailTokenHash(input: unknown, provider: EmailVerificationProvider, lookup?: SessionLookup): Promise<AuthServiceResult> {
  const command = parseEmailVerificationCommand(input);
  if (!command) return rejected();
  if (!lookup) return unavailable();
  try {
    const exchanged = await provider.exchange(command.tokenHash, command.type);
    const token = exchanged.accessToken;
    if (!token) return rejected();
    const expected = exchanged.user;
    let confirmed = false;
    let revoked = false;
    try {
      // If an exchange produced a credential, revoke it even when its user
      // payload is absent or the provider also reported an error.
      if (!exchanged.error && expected) confirmed = await verifyLiveSession(token, async candidate => {
        const user = await provider.verifyUser(candidate);
        return user && user.id === expected.id && !!user.email_confirmed_at && !!user.email &&
          user.email.trim().toLowerCase() === expected.email?.trim().toLowerCase() ? user : null;
      }, lookup);
    } finally {
      // The isolated exchange session is never adopted by a browser.
      // Even on failed confirmation, attempt local revocation of that provider-issued token.
      const result = await provider.revoke(token);
      revoked = !result.error;
    }
    if (!revoked) return unavailable();
    if (exchanged.error || !expected) return rejected();
    return confirmed ? {ok:true,statusCode:200,code:'EMAIL_CONFIRMED',message:'Email confirmed. Please sign in.'} : unavailable();
  } catch {
    return unavailable();
  }
}
