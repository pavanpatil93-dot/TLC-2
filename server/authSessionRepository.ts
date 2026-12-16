import type { SessionLookup } from './sessionLiveness.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type ReadSessionRows = (sql: string, params: string[]) => Promise<readonly { live: unknown }[]>;

// The provider must authenticate the exact access token before invoking this lookup.
// A matching session row is necessary, not sufficient, for authorization.
// Runtime activation requires verified Auth project/database binding and SELECT access.
export function createAuthSessionLookup(read: ReadSessionRows): SessionLookup {
  return async (sessionId, userId) => {
    if (typeof sessionId !== 'string' || typeof userId !== 'string' ||
        !uuid.test(sessionId) || !uuid.test(userId)) return false;
    try {
      const rows = await read(
        'SELECT EXISTS (SELECT 1 FROM auth.sessions WHERE id = $1::uuid AND user_id = $2::uuid) AS live',
        [sessionId, userId],
      );
      return rows.length === 1 && rows[0]?.live === true;
    } catch {
      return false;
    }
  };
}
