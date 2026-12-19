import type { Pool } from 'pg';
export interface ShortsPublicHost {
  handle(input: { method: string; target: string }): Promise<{ status: number; headers: Record<string, string>; body: unknown }>;
}
export function resolveDefaultShortsCursorKey(env?: NodeJS.ProcessEnv): string;
export function createPostgresShortsPublicHost(pool: Pool | null, enabled: boolean, cursorKey: string | undefined): ShortsPublicHost | null;
