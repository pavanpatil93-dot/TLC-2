export const VERIFY_CALLBACK_PATH = '/auth/verify-callback';
export const RECOVERY_CALLBACK_PATH = '/auth/reset-callback';

export type AuthCallback =
  | { kind: 'verify'; errorDescription?: string }
  | { kind: 'recovery'; accessToken?: string; refreshToken?: string; tokenHash?: string; type: 'recovery'; errorDescription?: string };

const invalidLink = 'This authentication link is invalid or expired. Please request a new link.';
export function parseAuthCallback(pathname: string, search: string, hash: string): AuthCallback | null {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const values = (key: string) => [...q.getAll(key), ...h.getAll(key)];
  const keys = ['type','token_hash','access_token','refresh_token','error','error_code','error_description','code'];
  const duplicate = keys.some(k => values(k).length > 1);
  const error = ['error','error_code','error_description'].some(k => values(k).length > 0);
  const type = values('type')[0]?.toLowerCase();
  const verify = path === VERIFY_CALLBACK_PATH;
  const recovery = path === RECOVERY_CALLBACK_PATH || (path === '' && type === 'recovery');
  if (!verify && !recovery) return null;
  if (verify) {
    // Confirmation is performed by Supabase. Never infer verified identity or adopt a session from URL parameters.
    return {kind:'verify', errorDescription: duplicate || error || (type && !['signup','email'].includes(type)) || q.has('token_hash') || h.has('token_hash') || values('code').length ? invalidLink : undefined};
  }
  const rejected = (): AuthCallback => ({kind:'recovery', type:'recovery', errorDescription:invalidLink});
  if (duplicate || error || type !== 'recovery' || values('code').length || q.has('access_token') || q.has('refresh_token')) return rejected();
  const tokenHash = values('token_hash')[0]?.trim();
  const accessToken = h.get('access_token')?.trim() || undefined;
  const refreshToken = h.get('refresh_token')?.trim() || undefined;
  if ([tokenHash,accessToken,refreshToken].some(v => v && v.length > 16384)) return rejected();
  if (tokenHash && !accessToken && !refreshToken) return {kind:'recovery',type:'recovery',tokenHash};
  if (!tokenHash && accessToken && refreshToken) return {kind:'recovery',type:'recovery',accessToken,refreshToken};
  return rejected();
}

/** Separate opt-in confirmation command for a future explicit POST consumer.
 * Never auto-exchange on page load (email scanners can prefetch links).
 */
export function parseEmailHashCallback(pathname: string, search: string, hash: string): {tokenHash:string;type:'email'|'signup'} | null {
  if (pathname.replace(/\/+$/, '').toLowerCase() !== VERIFY_CALLBACK_PATH || hash) return null;
  const params = new URLSearchParams(search);
  if (Array.from(params.keys()).length !== 2 || params.getAll('token_hash').length !== 1 || params.getAll('type').length !== 1) return null;
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  if (!tokenHash || !/^[A-Za-z0-9_-]{16,512}$/.test(tokenHash) || (type !== 'email' && type !== 'signup')) return null;
  return {tokenHash,type};
}
