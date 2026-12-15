/**
 * Segment 12 transaction orchestration contract, not a database implementation.
 * No runtime imports, schema changes, native storage or domain writes here.
 * DEV1 must adapt existing authorized inventory/CRM services, not create a
 * parallel mutation path. The repository owns transaction isolation, locks,
 * durable uniqueness and atomic commit/rollback; these cannot be inferred
 * from a successful preflight.
 */
import { evaluateOperation, operationKey, prepareOperation, validateAcknowledgement,
  type Scope, type Operation, type Receipt } from './syncContract';

export type SyncAudit = Readonly<{
  accountId: string; operationId: string; entityKind: Operation['entityKind'];
  entityId: string; fingerprint: string; previousVersion: number; resultingVersion: number;
}>;

export interface SyncTransaction {
  // Re-resolve active writable account inside transaction, from verified subject.
  resolveScope(verifiedAccountId: string): Promise<Scope | null>;
  // Must enforce current domain field permissions, commercial eligibility,
  // ownership and source authority, and lock/validate the canonical record.
  authorizedVersion(scope: Scope, operation: Operation): Promise<number | null>;
  // Only after current authorization. Unique (accountId, operationId).
  readReceipt(accountId: string, operationId: string): Promise<unknown | null>;
  // Existing domain mutation + CAS; recheck authorization as required by
  // isolation strategy. Return resulting version, or null on conflict.
  compareAndSet(scope: Scope, operation: Operation): Promise<number | null>;
  // Same transaction; duplicate insert must fail, never upsert/overwrite.
  insertReceipt(receipt: Receipt): Promise<void>;
  appendAudit(event: SyncAudit): Promise<void>;
}
export interface SyncRepository {
  /**
   * Serializable or equivalent locked transaction. Resolve scope, target,
   * receipt, CAS, audit and receipt together. Return callback result ONLY
   * after commit; reject on rollback OR uncertain commit. No side effects
   * outside the transaction. Retry after ambiguity with same immutable input.
   */
  transaction<T>(work: (tx: SyncTransaction) => Promise<T>): Promise<T>;
}
export type SyncResult =
  | Readonly<{ kind: 'committed' | 'replay'; receipt: Receipt }>
  | Readonly<{ kind: 'denied' | 'invalid' | 'operation-conflict' | 'version-conflict' | 'receipt-invalid' | 'unconfirmed' }>;

class CasConflict extends Error {}

export async function submitSyncUpdate(
  repository: SyncRepository,
  verifiedAccountId: string,
  rawJson: string
): Promise<SyncResult> {
  // verifiedAccountId is derived by the future authenticated API, never body input.
  const prepared = prepareOperation(rawJson);
  if (!prepared) return { kind: 'invalid' };
  const op = prepared.operation;
  try {
    return await repository.transaction(async (tx): Promise<SyncResult> => {
      const scope = await tx.resolveScope(verifiedAccountId);
      if (!scope || scope.accountId !== verifiedAccountId || !operationKey(scope, op.operationId)) return { kind: 'denied' };
      const version = await tx.authorizedVersion(scope, op);
      if (version === null) return { kind: 'denied' };
      const prior = await tx.readReceipt(scope.accountId, op.operationId);
      const decision = evaluateOperation(scope, rawJson, () => true, version, prior);
      if (decision.kind === 'replay') {
        // Missing/stale record evidence cannot justify a committed receipt.
        if (!Number.isSafeInteger(version) || version < decision.receipt.resultingVersion) return { kind: 'receipt-invalid' };
        return { kind: 'replay', receipt: decision.receipt };
      }
      if (decision.kind !== 'proceed') return { kind: decision.kind };
      const next = await tx.compareAndSet(scope, op);
      // Throw to force rollback even if an adapter has staged a partial write.
      if (next === null) throw new CasConflict();
      if (next !== op.expectedVersion + 1) throw Error('invalid version result');
      const receipt: Receipt = Object.freeze({
        protocolVersion: 1, accountId: scope.accountId, operationId: op.operationId,
        entityKind: op.entityKind, entityId: op.entityId, fingerprint: prepared.fingerprint,
        resultingVersion: next, status: 'committed'
      });
      if (!validateAcknowledgement(scope, prepared, receipt)) throw Error('invalid receipt');
      await tx.insertReceipt(receipt);
      await tx.appendAudit(Object.freeze({
        accountId: scope.accountId, operationId: op.operationId, entityKind: op.entityKind,
        entityId: op.entityId, fingerprint: prepared.fingerprint,
        previousVersion: op.expectedVersion, resultingVersion: next
      }));
      return { kind: 'committed', receipt };
    });
  } catch (err) {
    // Unknown commit outcome is not a rejection of the write. No receipt may
    // escape until a fresh authorized same-key retry establishes the outcome.
    return { kind: err instanceof CasConflict ? 'version-conflict' : 'unconfirmed' };
  }
}
