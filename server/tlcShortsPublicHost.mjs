import crypto from 'node:crypto';
import { createPostgresShortsAdapter } from './tlcShortsPostgresAdapter.mjs';
import { createShortsCursorCodec } from './tlcShortsCursorCodec.mjs';
import { createPublicShortsFeed } from './tlcShortsPublicFeed.mjs';
import { createPublicShortsReader } from './tlcShortsPublicRead.mjs';
import { createShortsPublicHttpHandler } from './tlcShortsPublicHttp.mjs';
import { createShortsPublicActions } from './tlcShortsPublicActions.mjs';
import { createShortsActionHttpHandler } from './tlcShortsActionHttp.mjs';

const PROCESS_EPHEMERAL_CURSOR_KEY = crypto.randomBytes(32).toString('base64url');

/**
 * Resolves an authenticated 32-byte base64url cursor key for Shorts pagination:
 * 1. Explicit TLC_SHORTS_CURSOR_KEY if valid 32-byte base64url
 * 2. Deterministic HMAC-SHA256 key derived from TLC_REFERRAL_SECRET if configured
 * 3. Per-process CSPRNG 32-byte key fallback
 */
export function resolveDefaultShortsCursorKey(env = process.env) {
  const explicit = typeof env.TLC_SHORTS_CURSOR_KEY === 'string' ? env.TLC_SHORTS_CURSOR_KEY.trim() : '';
  if (/^[A-Za-z0-9_-]{43}$/.test(explicit)) {
    const buf = Buffer.from(explicit, 'base64url');
    if (buf.length === 32 && buf.toString('base64url') === explicit) {
      return explicit;
    }
  }
  const secret = typeof env.TLC_REFERRAL_SECRET === 'string' ? env.TLC_REFERRAL_SECRET.trim() : '';
  if (secret.length >= 16) {
    return crypto.createHmac('sha256', secret).update('tlc-shorts-cursor-v1').digest('base64url');
  }
  return PROCESS_EPHEMERAL_CURSOR_KEY;
}

// Production access serves approved & published Shorts from the authorized PostgreSQL pool,
// failing closed with 503 if unconfigured or before the Shorts schema migration is applied.
export function createPostgresShortsPublicHost(pool, enabled, cursorKey) {
  if (!enabled || !pool || typeof cursorKey !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(cursorKey)) return null;
  const key = Buffer.from(cursorKey, 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== cursorKey) return null;
  const adapter = createPostgresShortsAdapter(pool);
  const codec = createShortsCursorCodec(key);
  const readHandler = createShortsPublicHttpHandler({
    feed: createPublicShortsFeed(adapter, codec),
    reader: createPublicShortsReader(adapter),
  });
  const actionHandler = createShortsActionHttpHandler(createShortsPublicActions(adapter));

  return Object.freeze({
    async handle(input) {
      const target = typeof input?.target === 'string' ? input.target : '';
      const isAction = /^\/api\/public\/shorts\/[^/?]+\/(playback|association)(?:\?|$)/.test(target);
      return (isAction ? actionHandler : readHandler).handle(input);
    },
  });
}
