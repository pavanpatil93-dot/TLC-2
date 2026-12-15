import { UserRole, type AccountStatus } from '../src/types/tlc.js';
import { isAllowedPublicRegistrationRole } from './roles.js';

export interface VerifiedRegistrationIdentity { id: string; email: string; emailConfirmed: boolean }
export interface RegistrationEvidence { id: string; userId: string; email: string; role: UserRole; version: number; state: 'Approved' | 'Pending' | 'Revoked' }
export interface ReconciledProfile { userId: string; email: string; role: UserRole; status: AccountStatus }
export interface ReconciliationTransaction {
  getExistingProfile(userId: string): Promise<ReconciledProfile | null>;
  getApprovedEvidence(userId: string): Promise<RegistrationEvidence | null>;
  // Implementations must lock evidence/profile, enforce UUID uniqueness, and persist audit atomically.
  insertIfAbsentWithAudit(profile: ReconciledProfile, evidenceId: string, expectedVersion: number): Promise<ReconciledProfile | null>;
}
export interface ReconciliationRepository {
  transaction<T>(userId: string, action: (tx: ReconciliationTransaction) => Promise<T>): Promise<T>;
}
export type ReconciliationResult = {ok:true; code:'PROFILE_RECONCILED'|'PROFILE_EXISTS'} | {ok:false; code:'RECONCILIATION_REQUIRED'|'RECONCILIATION_UNCONFIRMED'};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const required = (): ReconciliationResult => ({ok:false,code:'RECONCILIATION_REQUIRED'});
const email = (value:string) => value.trim().toLowerCase();

/** Internal-only contract: resolve identity from provider, never from a request body or editable metadata.
 * Evidence is a trusted, separately reviewed enrollment record, not ownership or access approval.
 */
export async function reconcileRegistration(
  verifyIdentity: () => Promise<VerifiedRegistrationIdentity | null>,
  repository: ReconciliationRepository,
): Promise<ReconciliationResult> {
  try {
    const identity = await verifyIdentity();
    if (!identity || !uuid.test(identity.id) || !identity.emailConfirmed || !email(identity.email)) return required();
    return await repository.transaction(identity.id, async tx => {
      const existing = await tx.getExistingProfile(identity.id);
      if (existing) {
        return existing.userId === identity.id && email(existing.email) === email(identity.email)
          ? {ok:true,code:'PROFILE_EXISTS'} : required();
      }
      const evidence = await tx.getApprovedEvidence(identity.id);
      if (!evidence || evidence.userId !== identity.id || email(evidence.email) !== email(identity.email) ||
          evidence.state !== 'Approved' || !evidence.id || !Number.isSafeInteger(evidence.version) || evidence.version < 1 ||
          !isAllowedPublicRegistrationRole(evidence.role)) return required();
      const profile: ReconciledProfile = {
        userId:identity.id, email:email(identity.email), role:evidence.role,
        status:evidence.role === UserRole.CLIENT ? 'Active' : 'Pending Approval',
      };
      const stored = await tx.insertIfAbsentWithAudit(profile,evidence.id,evidence.version);
      if (!stored || stored.userId !== profile.userId || email(stored.email) !== profile.email ||
          stored.role !== profile.role || stored.status !== profile.status) throw new Error('Reconciliation not confirmed');
      return {ok:true,code:'PROFILE_RECONCILED'};
    });
  } catch {
    return {ok:false,code:'RECONCILIATION_UNCONFIRMED'};
  }
}
