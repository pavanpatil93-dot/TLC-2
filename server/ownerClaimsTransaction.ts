import { planOwnerClaimDecision, type ClaimDecisionPlan, type ClaimDecisionRequest, type ClaimPrincipal, type ClaimSnapshot } from './ownerClaimsPolicy.ts';

/** Construct only from the verified server session, never request JSON. */
export interface ClaimActorSession {
  principal: ClaimPrincipal;
  sessionId: string;
  authorityVersion: number;
}
export interface ClaimAuthority extends ClaimPrincipal {
  version: number;
  canDecide: boolean;
  canReview: boolean;
}
export interface LockedClaimState {
  snapshot: ClaimSnapshot;
  actor: ClaimAuthority & { sessionId: string; sessionActive: boolean };
  reviewer: ClaimAuthority | null;
  reviewedReviewerVersion: number | null;
}
export interface GuardedClaimDecision {
  plan: ClaimDecisionPlan;
  guard: {
    actorId: string; actorSessionId: string; actorVersion: number;
    reviewerId: string | null; reviewerVersion: number | null;
  };
}
export interface ClaimTransaction {
  /** Lock canonical property first, then claim and all authority/evidence dependencies in consistent order.
   * Missing/ambiguous canonical identity or inaccessible records return null; never resolve by names/phones.
   */
  loadLocked(propertyId: string, claimId: string, session: ClaimActorSession): Promise<LockedClaimState | null>;
  /** Enforce a storage UNIQUE constraint on canonical property ID (not claim ID), including across processes. */
  reserveApproval(propertyId: string, claimId: string): Promise<boolean>;
  /** Recheck all plan and guard versions, session liveness, reviewer/evidence bindings and canonical identity.
   * Update only claim decision and property claim-guard version, never inventory ownership/submission attribution.
   * Return false on any mismatch. Reservation, CAS and audit must use the same transaction.
   */
  compareAndSet(decision: GuardedClaimDecision): Promise<boolean>;
  /** Insert exactly one audit event per claim/version; throw on failure or duplicate. */
  appendAudit(decision: GuardedClaimDecision): Promise<void>;
}
export interface TransactionalClaimRepository {
  /** Commit only when callback resolves; roll back ALL changes when it throws. Resolve only after commit.
   * Serialize conflicting canonical-property decisions and authority mutations, or use serializable isolation.
   * On an ambiguous commit outcome throw; caller must reconcile persisted state before any retry.
   */
  transaction<T>(work: (tx: ClaimTransaction) => Promise<T>): Promise<T>;
}
class DecisionAbort extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}
const activeStaff = (p: ClaimAuthority) => p.tokenVerified === true && p.status === 'Active' && ['Admin', 'Super Administrator'].includes(p.role);
const validVersion = (n: number) => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER;
const exactId = (s: string) => typeof s === 'string' && s.length > 0 && s === s.trim();

/** Re-plan inside transaction; never commit a caller-supplied decision plan. Approval reserves a claim only. */
export async function executeOwnerClaimDecision(repository: TransactionalClaimRepository, session: ClaimActorSession, request: ClaimDecisionRequest): Promise<{ ok: true; status: 'Approved' | 'Rejected' } | { ok: false; code: string }> {
  const deny = (code: string) => ({ ok: false as const, code });
  const principal = session.principal;
  if (principal.tokenVerified !== true || principal.status !== 'Active' || !['Admin', 'Super Administrator'].includes(principal.role) || !exactId(principal.id) || !exactId(session.sessionId) || !validVersion(session.authorityVersion)) return deny('FORBIDDEN');
  if (!exactId(request.propertyId) || !exactId(request.claimId)) return deny('IDENTITY_MISMATCH');
  try {
    return await repository.transaction(async tx => {
      const locked = await tx.loadLocked(request.propertyId, request.claimId, session);
      if (!locked) return deny('NOT_FOUND');
      const { actor, reviewer, snapshot } = locked;
      if (!activeStaff(actor) || actor.canDecide !== true || actor.sessionActive !== true || actor.id !== principal.id || actor.sessionId !== session.sessionId || actor.role !== principal.role || actor.version !== session.authorityVersion) return deny('FORBIDDEN');
      const result = planOwnerClaimDecision(actor, request, snapshot);
      if (!result.ok) return result;
      if (request.decision === 'Approve' && (!reviewer || !activeStaff(reviewer) || reviewer.canReview !== true || !exactId(reviewer.id) || reviewer.id !== snapshot.evidence?.reviewerId || !validVersion(reviewer.version) || reviewer.version !== locked.reviewedReviewerVersion)) return deny('REVIEW_AUTHORITY_INVALID');
      const guarded: GuardedClaimDecision = {
        plan: result.plan,
        guard: { actorId: actor.id, actorSessionId: actor.sessionId, actorVersion: actor.version,
          reviewerId: request.decision === 'Approve' ? reviewer!.id : null,
          reviewerVersion: request.decision === 'Approve' ? reviewer!.version : null },
      };
      if (guarded.plan.status === 'Approved' && !await tx.reserveApproval(guarded.plan.propertyId, guarded.plan.claimId)) throw new DecisionAbort('OWNERSHIP_CONFLICT');
      if (!await tx.compareAndSet(guarded)) throw new DecisionAbort('STALE_VERSION');
      await tx.appendAudit(guarded);
      return { ok: true as const, status: guarded.plan.status };
    });
  } catch (err) {
    if (err instanceof DecisionAbort) return deny(err.code);
    // May include ambiguous commit; do not expose infrastructure details or silently retry.
    return deny('DECISION_UNCONFIRMED');
  }
}
