import { createHash, randomUUID } from 'node:crypto';
import type { BrokerRequirement, PropertyItem } from '../src/types/tlc';
import { auditBrokerRequirements } from '../src/utils/brokerPartnerMatch.ts';
import { validProposalCrmEvidence, type ProposalCrmEvidence, type ProposalLifecycleBase } from './brokerProposalLifecycle.ts';

export interface BrokerProposalActor {
  id: string;
  role: string;
  status: string;
  division: string;
}
export interface BrokerProposalEvidence {
  requirement: BrokerRequirement;
  property: PropertyItem;
  /** Durable monotonic versions from authoritative storage, never browser timestamps. */
  requirementVersion: number;
  propertyVersion: number;
  /** Adapter must check ID and code ambiguity across all authoritative rows, including ineligible records. */
  unambiguous: boolean;
}
export interface BrokerProposalRecord {
  id: string;
  requirementId: string;
  propertyId: string;
  requirementCode: string;
  propertyCode: string;
  pairKey: string;
  referenceKey: string;
  requirementVersion: number;
  propertyVersion: number;
  transaction: 'Lease' | 'Sale' | 'Pre-Leased';
  carpetSqFt: number;
  amountInr: number;
  actorId: string;
  createdAt: string;
  status: 'Prepared for review';
}
export interface BrokerProposalAudit {
  id: string;
  proposalId: string;
  actorId: string;
  kind: 'Prepared for review';
  requirementVersion: number;
  propertyVersion: number;
  occurredAt: string;
}
export interface BrokerProposalReceipt {
  proposalId: string;
  status: 'Prepared for review';
  createdAt: string;
}
export interface BrokerProposalOperation {
  fingerprint: string;
  receipt: BrokerProposalReceipt;
}

/**
 * A production adapter MUST use a serializable transaction (or equivalent locks + uniqueness).
 * Resolve actor, authoritative evidence and versions in that same transaction, preventing concurrent
 * authorization/evidence changes before commit. Enforce separate UNIQUE(pairKey), UNIQUE(referenceKey),
 * UNIQUE(actorId, operationId), UNIQUE(audit.id), UNIQUE(proposalId, kind), and audit/receipt foreign keys.
 * Translate serialization/unique races into retry or safe conflict; do not return success until commit.
 * No side effects outside the transaction. No actual sending, CRM conversion, or schema deployment.
 */
export interface BrokerProposalConsentProof {
  proposalId:string; crmRequirementId:string; crmRequirementVersion:number;
  consentSourceId:string; consentVersion:string; consentAt:string;
}
export interface BrokerProposalTransaction {
  /** Strict creation uses the same transactional evidence authority as lifecycle review. */
  resolveConsentEvidence?(base:ProposalLifecycleBase):Promise<ProposalCrmEvidence|null>;
  appendConsentProof?(proof:BrokerProposalConsentProof):Promise<void>;
  resolveActor(actorId: string): Promise<BrokerProposalActor | null>;
  resolveEvidence(requirementId: string, propertyId: string): Promise<BrokerProposalEvidence | null>;
  getOperation(actorId: string, operationId: string): Promise<BrokerProposalOperation | null>;
  getConsentOperation?(actorId:string,operationId:string):Promise<BrokerProposalOperation|null>;
  findByPairOrReference(pairKey: string, referenceKey: string): Promise<BrokerProposalRecord | null>;
  insertProposal(record: BrokerProposalRecord): Promise<void>;
  appendAudit(event: BrokerProposalAudit): Promise<void>;
  insertOperation(actorId: string, operationId: string, operation: BrokerProposalOperation): Promise<void>;
}
export interface BrokerProposalRepository {
  /** Reject and roll back all writes on ANY failure; return only after successful commit. */
  transaction<T>(work: (tx: BrokerProposalTransaction) => Promise<T>): Promise<T>;
}
export interface BrokerProposalSubmission {
  operationId: string;
  requirementId: string;
  propertyId: string;
  expectedRequirementVersion: number;
  expectedPropertyVersion: number;
}
export type BrokerProposalErrorCode = 'FORBIDDEN' | 'INVALID_INPUT' | 'OPERATION_CONFLICT' |
  'EVIDENCE_UNAVAILABLE' | 'STALE_EVIDENCE' | 'INELIGIBLE_CANDIDATE' | 'PROPOSAL_EXISTS' | 'CONSENT_OR_LINKAGE_UNVERIFIED';
export class BrokerProposalError extends Error {
  readonly code: BrokerProposalErrorCode;
  constructor(code: BrokerProposalErrorCode) {
    super(code);
    this.code = code;
  }
}
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED_ACTOR = /^(?:public(?:[-_]web)?|guest|anonymous|unknown|ref(?:[-_].*)?)$/i;
const ROLES = new Set(['Super Administrator','Admin','Commercial Manager','Inventory Manager']);
function safeId(v: unknown): string {
  if (typeof v !== 'string' || !SAFE_ID.test(v)) throw new BrokerProposalError('INVALID_INPUT');
  return v;
}
function version(v: unknown): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) throw new BrokerProposalError('INVALID_INPUT');
  return v;
}
function keyPair(a: string,b: string) { return JSON.stringify([a.toLowerCase(),b.toLowerCase()]); }
function hash(parts: unknown[]) { return createHash('sha256').update(JSON.stringify(parts)).digest('hex'); }
function authorized(actor: BrokerProposalActor | null, id: string) {
  return actor?.id === id && actor.status === 'Active' && ROLES.has(actor.role) &&
    ['All Businesses','Commercial'].includes(actor.division);
}

/** Internal service only. actorId must originate from a verified server session, never request payload. */
export function createBrokerProposalService(repo: BrokerProposalRepository, options: { requireConsent?: boolean } = {}) {
  const strict=options.requireConsent===true;
  return {
    async submit(trustedActorId: string | null, input: BrokerProposalSubmission): Promise<BrokerProposalReceipt> {
      if (!trustedActorId || !SAFE_ID.test(trustedActorId) || RESERVED_ACTOR.test(trustedActorId))
        throw new BrokerProposalError('FORBIDDEN');
      const actorId = trustedActorId;
      const operationId = safeId(input.operationId);
      const requirementId = safeId(input.requirementId), propertyId = safeId(input.propertyId);
      const rv = version(input.expectedRequirementVersion), pv = version(input.expectedPropertyVersion);
      const fingerprint = hash([strict?'broker-proposal-consent-v1':'broker-proposal-v1',requirementId,propertyId,rv,pv]);
      return repo.transaction(async tx => {
        if (!authorized(await tx.resolveActor(actorId),actorId)) throw new BrokerProposalError('FORBIDDEN');
        const previous = await tx.getOperation(actorId,operationId);
        if (previous) {
          if (previous.fingerprint !== fingerprint) throw new BrokerProposalError('OPERATION_CONFLICT');
          // A replay is a historical receipt only, not renewed eligibility or a new proposal.
          return {...previous.receipt};
        }
        const evidence = await tx.resolveEvidence(requirementId,propertyId);
        if (!evidence || evidence.unambiguous !== true || evidence.requirement.id !== requirementId ||
            evidence.property.id !== propertyId) throw new BrokerProposalError('EVIDENCE_UNAVAILABLE');
        if (evidence.requirementVersion !== rv || evidence.propertyVersion !== pv)
          throw new BrokerProposalError('STALE_EVIDENCE');
        const r = evidence.requirement, p = evidence.property;
        if (!SAFE_ID.test(r.requirementCode) || !SAFE_ID.test(p.propertyCode) ||
            typeof r.postedByAccountId !== 'string' || !SAFE_ID.test(r.postedByAccountId) || RESERVED_ACTOR.test(r.postedByAccountId))
          throw new BrokerProposalError('EVIDENCE_UNAVAILABLE');
        const audit = auditBrokerRequirements([r],[p]);
        const candidate = audit.queues.candidates[0]?.candidates[0];
        if (!candidate || candidate.propertyCode !== p.propertyCode || !['Lease','Sale','Pre-Leased'].includes(r.transactionType))
          throw new BrokerProposalError('INELIGIBLE_CANDIDATE');
        const pairKey = keyPair(r.id,p.id), referenceKey = keyPair(r.requirementCode,p.propertyCode);
        if (await tx.findByPairOrReference(pairKey,referenceKey)) throw new BrokerProposalError('PROPOSAL_EXISTS');
        const now = new Date().toISOString();
        const record: BrokerProposalRecord = {
          id:randomUUID(),requirementId:r.id,propertyId:p.id,requirementCode:r.requirementCode,propertyCode:p.propertyCode,
          pairKey,referenceKey,requirementVersion:rv,propertyVersion:pv,transaction:r.transactionType,
          carpetSqFt:candidate.carpetSqFt,amountInr:candidate.amountInr,actorId,createdAt:now,status:'Prepared for review',
        };
        let proof:BrokerProposalConsentProof|null=null;
        if(strict){
          if(!tx.resolveConsentEvidence||!tx.appendConsentProof)throw new BrokerProposalError('CONSENT_OR_LINKAGE_UNVERIFIED');
          const consent=await tx.resolveConsentEvidence(record);
          if(!validProposalCrmEvidence(record,consent,Date.now())||consent.brokerAccountId!==r.postedByAccountId)
            throw new BrokerProposalError('CONSENT_OR_LINKAGE_UNVERIFIED');
          proof={proposalId:record.id,crmRequirementId:consent.crmRequirementId,crmRequirementVersion:consent.crmRequirementVersion,
            consentSourceId:consent.consentSourceId,consentVersion:consent.consentVersion,consentAt:consent.consentAt};
        }
        await tx.insertProposal(record);
        await tx.appendAudit({id:randomUUID(),proposalId:record.id,actorId,kind:'Prepared for review',
          requirementVersion:rv,propertyVersion:pv,occurredAt:now});
        const receipt: BrokerProposalReceipt = {proposalId:record.id,status:record.status,createdAt:now};
        if(proof)await tx.appendConsentProof!(proof);
        await tx.insertOperation(actorId,operationId,{fingerprint,receipt});
        return {...receipt};
      });
    },
  };
}

/** Only this explicitly consent-bound service may be supplied to the submission router. */
export function createConsentBoundBrokerProposalService(repo:BrokerProposalRepository){
  const service=createBrokerProposalService(repo,{requireConsent:true});
  return {submitConsentBound:service.submit,
    async recoverConsentBound(actorId:string|null,operationId:string):Promise<BrokerProposalReceipt|null>{
      if(!actorId||!SAFE_ID.test(actorId)||RESERVED_ACTOR.test(actorId))throw new BrokerProposalError('FORBIDDEN');
      safeId(operationId);
      return repo.transaction(async tx=>{
        if(!authorized(await tx.resolveActor(actorId),actorId))throw new BrokerProposalError('FORBIDDEN');
        if(!tx.getConsentOperation)throw new BrokerProposalError('EVIDENCE_UNAVAILABLE');
        const operation=await tx.getConsentOperation(actorId,operationId);
        return operation?{...operation.receipt}:null;
      });
    }
  };
}
