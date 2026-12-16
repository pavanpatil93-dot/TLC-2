// Claims are inspected ONLY after the exact token passes the configured Auth provider.
export type SessionLookup = (sessionId: string, userId: string) => Promise<boolean>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyLiveSession(
  token: string,
  verifyUser: (token: string) => Promise<{ id: string } | null>,
  lookup: SessionLookup,
): Promise<boolean> {
  try {
    const user = await verifyUser(token);
    if (!user || !uuid.test(user.id)) return false;
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!claims || typeof claims.sub !== 'string' || claims.sub !== user.id ||
        typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) ||
        typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) ||
        claims.exp <= Date.now() / 1000) return false;
    return (await lookup(claims.session_id, user.id)) === true;
  } catch {
    return false;
  }
}
