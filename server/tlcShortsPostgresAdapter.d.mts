import type { Pool } from 'pg';

export interface ShortsAdapterTx {
  listCandidateIds(input: { after: string | null; limit: number }): Promise<string[]>;
  readVideo(id: string): Promise<Record<string, unknown> | null>;
  readEvidence(kind: string, key: string): Promise<(Record<string, unknown> & { version: number }) | null>;
  insertUnique(record: Record<string, unknown>): Promise<boolean>;
  compareAndSet(id: string, version: number, record: Record<string, unknown>): Promise<boolean>;
  appendAudit(event: { videoId: string; version: number; actorId: string; action: string }): Promise<boolean>;
  assertEvidenceVersions(refs: Array<{ kind: string; key: string; version: number }>): Promise<boolean>;
}

export interface ShortsPostgresAdapter {
  transaction<T>(callback: (tx: ShortsAdapterTx) => Promise<T>): Promise<T>;
}

export function createPostgresShortsAdapter(pool: Pool): ShortsPostgresAdapter;
