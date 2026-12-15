/** Isolated decision policy. All snapshots must come from trusted server repositories.
 * A decision is not a legal title determination or an ownership grant.
 */
export interface ClaimPrincipal {
  id: string;
  role: string;
  status: string;
  tokenVerified: boolean;
}
export interface ClaimSnapshot {
  property: { id: string; canonical: boolean; portfolio: string; version: number; activeOwnerIds: readonly string[]; approvedClaimIds: readonly string[] };
  claim: { id: string; propertyId: string; claimantId: string; status: string; version: number };
  claimant: ClaimPrincipal & { version: number };
  evidence: { id: string; claimId: string; propertyId: string; claimantId: string; version: number; reviewedPropertyVersion: number; reviewedClaimVersion: number; status: string; visibility: string; reviewerId: string } | null;
}
export interface ClaimDecisionRequest {
  claimId: string;
  propertyId: string;
  expectedPropertyVersion: number;
  expectedClaimVersion: number;
  expectedClaimantVersion: number;
  expectedEvidenceVersion: number | null;
  decision: 'Approve' | 'Reject';
  reason: string;
}
const identifier = (s: string) => typeof s === 'string' && s.length > 0 && s === s.trim();
const version = (n: number) => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER;
export function eligibleOwnerClaim(principal: ClaimPrincipal, property: ClaimSnapshot['property']): boolean {
  return principal.tokenVerified === true && principal.role === 'Property Owner' && principal.status === 'Active' && identifier(principal.id) && identifier(property.id) && property.canonical === true && property.portfolio === 'Commercial' && version(property.version) && property.activeOwnerIds.length === 0 && property.approvedClaimIds.length === 0;
}
export function planOwnerClaimDecision(actor: ClaimPrincipal, request: ClaimDecisionRequest, snapshot: ClaimSnapshot) {
  const deny = (code: string) => ({ ok: false as const, code });
  const { property, claim, claimant, evidence } = snapshot;
  if (actor.tokenVerified !== true || actor.status !== 'Active' || !['Admin', 'Super Administrator'].includes(actor.role) || !identifier(actor.id) || actor.id === claimant.id) return deny('FORBIDDEN');
  if (!identifier(request.claimId) || !identifier(request.propertyId) || !identifier(claim.id) || !identifier(claimant.id) || claim.id !== request.claimId || property.id !== request.propertyId || claim.propertyId !== property.id || claim.claimantId !== claimant.id || !property.canonical || property.portfolio !== 'Commercial') return deny('IDENTITY_MISMATCH');
  if (!version(property.version) || !version(claim.version) || !version(claimant.version) || (evidence !== null && !version(evidence.version)) || request.expectedPropertyVersion !== property.version || request.expectedClaimVersion !== claim.version || request.expectedClaimantVersion !== claimant.version || request.expectedEvidenceVersion !== (evidence?.version ?? null)) return deny('STALE_VERSION');
  if (claim.status !== 'Pending Review') return deny('NOT_PENDING');
  if (!['Approve', 'Reject'].includes(request.decision) || typeof request.reason !== 'string' || !request.reason.trim() || request.reason.length > 500) return deny('INVALID_DECISION');
  if (request.decision === 'Approve') {
    if (property.activeOwnerIds.length || property.approvedClaimIds.length) return deny('OWNERSHIP_CONFLICT');
    if (!eligibleOwnerClaim(claimant, property)) return deny('CLAIMANT_INELIGIBLE');
    if (!evidence || !identifier(evidence.id) || !identifier(evidence.reviewerId) || evidence.reviewerId === claimant.id || evidence.status !== 'Accepted' || evidence.visibility !== 'Private' || evidence.claimId !== claim.id || evidence.propertyId !== property.id || evidence.claimantId !== claimant.id || evidence.reviewedPropertyVersion !== property.version || evidence.reviewedClaimVersion !== claim.version) return deny('EVIDENCE_INVALID');
  }
  const status = request.decision === 'Approve' ? 'Approved' as const : 'Rejected' as const;
  return { ok: true as const, plan: {
    claimId: claim.id, propertyId: property.id, claimantId: claimant.id, status,
    expected: { property: property.version, claim: claim.version, claimant: claimant.version, evidence: evidence?.version ?? null },
    nextClaimVersion: claim.version + 1, nextPropertyVersion: property.version + 1,
    audit: { action: 'OWNER_CLAIM_DECISION' as const, actorId: actor.id, claimId: claim.id, propertyId: property.id, claimantId: claimant.id, status, reason: request.reason.trim(), evidenceId: evidence?.id ?? null },
  } };
}
export type ClaimDecisionPlan = Extract<ReturnType<typeof planOwnerClaimDecision>, {ok: true}>['plan'];
/** Future adapter must atomically recheck all expected versions, identities, live actor/claimant authority,
 * evidence review authority and exclusivity; persist decision and audit together or neither.
 * On approval reserve the canonical property against competing approvals; no ownership grant here.
 */
export interface ClaimDecisionRepository {
  commitDecision(plan: ClaimDecisionPlan): Promise<'committed' | 'stale' | 'conflict'>;
}
