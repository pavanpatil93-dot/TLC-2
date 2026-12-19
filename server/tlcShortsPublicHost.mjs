import { createPostgresShortsAdapter } from './tlcShortsPostgresAdapter.mjs';
import { createShortsCursorCodec } from './tlcShortsCursorCodec.mjs';
import { createPublicShortsFeed } from './tlcShortsPublicFeed.mjs';
import { createPublicShortsReader } from './tlcShortsPublicRead.mjs';
import { createShortsPublicHttpHandler } from './tlcShortsPublicHttp.mjs';
import { createShortsPublicActions } from './tlcShortsPublicActions.mjs';
import { createShortsActionHttpHandler } from './tlcShortsActionHttp.mjs';

// Production access is explicitly enabled only after approved schema and evidence
// sources exist. The same tested durable projection and cursor policy serve every read.
export function createPostgresShortsPublicHost(pool, enabled, cursorKey) {
  if (!enabled || !pool || typeof cursorKey !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(cursorKey)) return null;
  const key = Buffer.from(cursorKey, 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== cursorKey) return null;
  const adapter = createPostgresShortsAdapter(pool);
  const codec = createShortsCursorCodec(key);
  const read = createShortsPublicHttpHandler({
    feed: createPublicShortsFeed(adapter, codec),
    reader: createPublicShortsReader(adapter),
  });
  const action = createShortsActionHttpHandler(createShortsPublicActions(adapter));
  return Object.freeze({
    handle(input) {
      const isAction = typeof input?.target === 'string' && /^\/api\/public\/shorts\/[^/?]+\/(playback|association)(?:\?|$)/.test(input.target);
      return (isAction ? action : read).handle(input);
    },
  });
}
