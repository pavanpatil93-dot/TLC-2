export type AuthRedirectPurpose = 'verify' | 'recovery';
export interface AuthRedirectConfig {
  publicHostname: string;
  resolvedAllowedOrigins: string[];
  isProduction: boolean;
}
const paths = {verify: '/auth/verify-callback', recovery: '/auth/reset-callback'} as const;

// Only exact origins, never credentials, query, fragments, paths or wildcard hosts.
function exactOrigin(value: string | undefined, production: boolean): string | null {
  if (!value || !/^https?:\/\/[^/?#@\\\s*]+\/?$/i.test(value)) return null;
  try {
    const u = new URL(value);
    if (u.protocol === 'https:') return u.origin;
    if (!production && u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname)) return u.origin;
    return null;
  } catch { return null; }
}
export function authCallbackUrl(config: AuthRedirectConfig, purpose: AuthRedirectPurpose, candidate?: string): string | null {
  const canonical = exactOrigin(config.publicHostname, config.isProduction);
  if (!canonical) return null;
  // Production mail always returns to the configured canonical TLC site, not proxy headers or preview hosts.
  const allowed = (config.resolvedAllowedOrigins || []).map(x => exactOrigin(x, config.isProduction));
  const requested = exactOrigin(candidate, config.isProduction);
  const origin = !config.isProduction && requested && allowed.includes(requested) ? requested : canonical;
  return origin + paths[purpose];
}
