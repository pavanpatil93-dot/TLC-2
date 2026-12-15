import { randomUUID, createHash } from 'node:crypto';
import type { AuthenticatedPrincipal } from './roles.js';
import { canReviewCrmSources } from './crmSourceReview.js';

export type CrmTransactionType = 'Lease' | 'Sale' | 'Pre-Leased';
export interface CrmClientRecord {
  id: string;
  verifiedAccountId: string | null;
  createdAt: string;
}
export interface CrmRequirementRecord {
  id: string;
  clientId: string;
  sourceId: string;
  segment: 'Commercial';
  transaction: CrmTransactionType;
  description: string;
  assignedToId: string | null;
  version: number;
  updatedAt: string;
}
export interface CrmFoundationActivity {
  id: string;
  requirementId: string;
  actorId: string;
  kind: 'Created' | 'Updated' | 'Reassigned';
  version: number;
  occurredAt: string;
  previousAssigneeId: string | null;
  assignedToId: string | null;
}
export interface CrmOperationReceipt {
  requirementId: string;
  clientId: string;
  version: number;
}
export interface CrmSourceEvidence {
  sourceId: string;
  segment: 'Commercial' | 'Residential' | 'Unknown';
  consentVerified: boolean;
  /** Only an independently verified, exact client-account link. Never raw requester/referral ID. */
  verifiedAccountId: string | null;
}
export interface CrmOperationRecord {
  fingerprint: string;
  receipt: CrmOperationReceipt;
}

/**
 * Implementations MUST use one serializable transaction (or equivalent
 * row locking + uniqueness constraints + CAS), with authoritative source
 * evidence and assignee validation inside that transaction. Enforce unique
 * verifiedAccountId (non-null), sourceId, (actorId,operationId), activity ID
 * and (requirementId,version). No non-transactional side effects.
 */
export interface CrmFoundationTransaction {
  resolveSource(sourceId: string): Promise<CrmSourceEvidence | null>;
  isEligibleAssignee(accountId: string): Promise<boolean>;
  getOperation(actorId: string, operationId: string): Promise<CrmOperationRecord | null>;
  insertOperation(actorId: string, operationId: string, operation: CrmOperationRecord): Promise<void>;
  findClientByVerifiedAccount(accountId: string): Promise<CrmClientRecord | null>;
  insertClient(client: CrmClientRecord): Promise<void>;
  findRequirementBySource(sourceId: string): Promise<CrmRequirementRecord | null>;
  getRequirement(id: string): Promise<CrmRequirementRecord | null>;
  insertRequirement(requirement: CrmRequirementRecord): Promise<void>;
  /** Must return false on missing row or stale version. */
  compareAndSetRequirement(expectedVersion: number, requirement: CrmRequirementRecord): Promise<boolean>;
  appendActivity(activity: CrmFoundationActivity): Promise<void>;
  listActivities(requirementId: string): Promise<CrmFoundationActivity[]>;
}
export interface CrmFoundationRepository {
  /** Resolve only after commit; reject and roll back ALL writes on any failure. */
  transaction<T>(work: (tx: CrmFoundationTransaction) => Promise<T>): Promise<T>;
}

export class CrmFoundationError extends Error {
  constructor(readonly code: 'FORBIDDEN' | 'INVALID_INPUT' | 'UNVERIFIED_SOURCE' |
    'SOURCE_EXISTS' | 'OPERATION_CONFLICT' | 'STALE_VERSION' | 'NOT_FOUND' | 'INVALID_ASSIGNEE') {
    super(code);
  }
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED_ACCOUNT = /^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i;
const TYPES = new Set<CrmTransactionType>(['Lease','Sale','Pre-Leased']);
function id(value: unknown): string {
  if (typeof value !== 'string' || !SAFE_ID.test(value)) throw new CrmFoundationError('INVALID_INPUT');
  return value;
}
function account(value: string): string {
  if (!SAFE_ID.test(value) || RESERVED_ACCOUNT.test(value)) throw new CrmFoundationError('UNVERIFIED_SOURCE');
  return value;
}
function description(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 4000) throw new CrmFoundationError('INVALID_INPUT');
  return value.trim();
}
function authorize(principal: AuthenticatedPrincipal | null | undefined): string {
  if (!principal || !canReviewCrmSources(principal)) throw new CrmFoundationError('FORBIDDEN');
  return principal.id;
}
function fingerprint(parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
async function replay(tx: CrmFoundationTransaction, actor: string, operationId: string, hash: string) {
  const existing = await tx.getOperation(actor, operationId);
  if (!existing) return null;
  if (existing.fingerprint !== hash) throw new CrmFoundationError('OPERATION_CONFLICT');
  return {...existing.receipt};
}
async function validateAssignee(tx: CrmFoundationTransaction, assignee: string | null) {
  if (assignee !== null && !(await tx.isEligibleAssignee(assignee))) throw new CrmFoundationError('INVALID_ASSIGNEE');
}
export interface CreateCrmRequirement {
  operationId: string;
  sourceId: string;
  transaction: CrmTransactionType;
  description: string;
  assignedToId: string | null;
}
export interface UpdateCrmRequirement {
  operationId: string;
  requirementId: string;
  expectedVersion: number;
  description: string;
  assignedToId: string | null;
}

/** Internal domain service; no HTTP route or database implementation. */
export function createCrmFoundationService(repo: CrmFoundationRepository) {
  return {
    async create(principal: AuthenticatedPrincipal | null, input: CreateCrmRequirement): Promise<CrmOperationReceipt> {
      const actor = authorize(principal);
      const operationId = id(input.operationId), sourceId = id(input.sourceId);
      const text = description(input.description);
      if (!TYPES.has(input.transaction)) throw new CrmFoundationError('INVALID_INPUT');
      const transaction = input.transaction;
      const assignedToId = input.assignedToId === null ? null : id(input.assignedToId);
      const hash = fingerprint(['create',sourceId,transaction,text,assignedToId]);
      return repo.transaction(async tx => {
        const prior = await replay(tx,actor,operationId,hash);
        if (prior) return prior;
        const evidence = await tx.resolveSource(sourceId);
        if (!evidence || evidence.sourceId !== sourceId || evidence.segment !== 'Commercial' || evidence.consentVerified !== true)
          throw new CrmFoundationError('UNVERIFIED_SOURCE');
        if (await tx.findRequirementBySource(sourceId)) throw new CrmFoundationError('SOURCE_EXISTS');
        await validateAssignee(tx,assignedToId);
        const verified = evidence.verifiedAccountId === null ? null : account(evidence.verifiedAccountId);
        const now = new Date().toISOString();
        let client = verified ? await tx.findClientByVerifiedAccount(verified) : null;
        if (client && client.verifiedAccountId !== verified) throw new CrmFoundationError('UNVERIFIED_SOURCE');
        if (!client) {
          client = {id:randomUUID(),verifiedAccountId:verified,createdAt:now};
          await tx.insertClient(client);
        }
        const requirement: CrmRequirementRecord = {id:randomUUID(),clientId:client.id,sourceId,segment:'Commercial',
          transaction,description:text,assignedToId,version:1,updatedAt:now};
        await tx.insertRequirement(requirement);
        await tx.appendActivity({id:randomUUID(),requirementId:requirement.id,actorId:actor,kind:'Created',
          version:1,occurredAt:now,previousAssigneeId:null,assignedToId});
        const receipt = {requirementId:requirement.id,clientId:client.id,version:1};
        await tx.insertOperation(actor,operationId,{fingerprint:hash,receipt});
        return {...receipt};
      });
    },
    async update(principal: AuthenticatedPrincipal | null, input: UpdateCrmRequirement): Promise<CrmOperationReceipt> {
      const actor = authorize(principal);
      const operationId = id(input.operationId), requirementId = id(input.requirementId);
      const text = description(input.description), expected = input.expectedVersion;
      if (!Number.isSafeInteger(expected) || expected < 1 || expected >= Number.MAX_SAFE_INTEGER)
        throw new CrmFoundationError('INVALID_INPUT');
      const assignedToId = input.assignedToId === null ? null : id(input.assignedToId);
      const hash = fingerprint(['update',requirementId,expected,text,assignedToId]);
      return repo.transaction(async tx => {
        const prior = await replay(tx,actor,operationId,hash);
        if (prior) return prior;
        const existing = await tx.getRequirement(requirementId);
        if (!existing || existing.id !== requirementId || existing.segment !== 'Commercial') throw new CrmFoundationError('NOT_FOUND');
        if (existing.version !== expected) throw new CrmFoundationError('STALE_VERSION');
        await validateAssignee(tx,assignedToId);
        const now = new Date().toISOString(), version = expected + 1;
        const next = {...existing,description:text,assignedToId,version,updatedAt:now};
        if (!(await tx.compareAndSetRequirement(expected,next))) throw new CrmFoundationError('STALE_VERSION');
        await tx.appendActivity({id:randomUUID(),requirementId,actorId:actor,
          kind:existing.assignedToId === assignedToId ? 'Updated' : 'Reassigned',version,occurredAt:now,
          previousAssigneeId:existing.assignedToId,assignedToId});
        const receipt = {requirementId,clientId:existing.clientId,version};
        await tx.insertOperation(actor,operationId,{fingerprint:hash,receipt});
        return {...receipt};
      });
    },
    async read(principal: AuthenticatedPrincipal | null, requirementId: string) {
      authorize(principal);
      const key = id(requirementId);
      return repo.transaction(async tx => {
        const requirement = await tx.getRequirement(key);
        if (!requirement || requirement.id !== key || requirement.segment !== 'Commercial') throw new CrmFoundationError('NOT_FOUND');
        return {requirement:{...requirement},activities:(await tx.listActivities(key)).map(a=>({...a}))};
      });
    },
  };
}
