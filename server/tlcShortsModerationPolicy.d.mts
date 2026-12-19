import type { ShortsPostgresAdapter } from './tlcShortsPostgresAdapter.mjs';

export interface ShortsModerationCommitter {
  commit(actorId: string, command: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export function createPolicyBackedShortsCommitter(adapter: ShortsPostgresAdapter): ShortsModerationCommitter;
