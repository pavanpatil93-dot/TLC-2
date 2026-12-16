import type { ProjectPublicationDecision } from './projectSeoRelease.js';

// Server-owned adapter boundary. The transaction must serialize per-project
// state, enforce global unique event IDs, persist audit + decision atomically.
export interface ApprovalState {
  projectId: string;
  version: number;
  sourceRowVersion: string;
  stagingRowVersion: string;
  current: ProjectPublicationDecision | null;
}
export interface ApprovalCommand {
  projectId: string;
  expectedVersion: number;
  sourceRowVersion: string;
  stagingRowVersion: string;
  outcome: 'Approved' | 'Rejected';
  evidenceRef: string;
  eventId: string;
}
export interface VerifiedActor { accountId: string; authorized: boolean }
export interface ApprovalAudit {
  eventId: string;
  projectId: string;
  priorVersion: number;
  version: number;
  previousOutcome: 'Approved' | 'Rejected' | null;
  decision: ProjectPublicationDecision;
}
export interface ApprovalTransaction {
  lockProject(id: string): Promise<ApprovalState | null>;
  verifyActor(accountId: string): Promise<VerifiedActor | null>;
  verifyEvidence(command: ApprovalCommand): Promise<boolean>;
  eventExists(eventId: string): Promise<boolean>;
  compareAndSet(expected: ApprovalState, next: ApprovalState): Promise<number>;
  appendAudit(event: ApprovalAudit): Promise<void>;
}
export interface ApprovalRepository {
  transaction<T>(operation: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
const present=(x:string)=>typeof x==='string'&&x.trim().length>0;
export async function recordProjectApproval(repository: ApprovalRepository, command: ApprovalCommand, authenticatedAccountId: string, now: Date) {
  // Never expose this function directly as an unauthenticated request handler.
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(command.projectId) ||
      !Number.isSafeInteger(command.expectedVersion)||command.expectedVersion<0||
      !present(command.sourceRowVersion)||!present(command.stagingRowVersion)||
      !present(command.evidenceRef)||!present(command.eventId)||!present(authenticatedAccountId)||
      !['Approved','Rejected'].includes(command.outcome)||!Number.isFinite(now.getTime()))
    throw new Error('invalid_command');
  return repository.transaction(async tx=>{
    const actor=await tx.verifyActor(authenticatedAccountId);
    if (!actor||actor.accountId!==authenticatedAccountId||actor.authorized!==true) throw new Error('unauthorized');
    const prior=await tx.lockProject(command.projectId);
    if (!prior||prior.projectId!==command.projectId) throw new Error('unknown_project');
    if (prior.version!==command.expectedVersion||prior.sourceRowVersion!==command.sourceRowVersion||
        prior.stagingRowVersion!==command.stagingRowVersion) throw new Error('stale_version');
    if (await tx.eventExists(command.eventId)) throw new Error('duplicate_event');
    if (!await tx.verifyEvidence(command)) throw new Error('invalid_evidence');
    const decision:ProjectPublicationDecision={projectId:prior.projectId,sourceRowVersion:prior.sourceRowVersion,
      stagingRowVersion:prior.stagingRowVersion,outcome:command.outcome,eventId:command.eventId,
      evidenceRef:command.evidenceRef,actorAccountId:actor.accountId,decidedAt:now.toISOString(),authorityVerified:true};
    const next={...prior,version:prior.version+1,current:decision};
    if (!Number.isSafeInteger(next.version)||await tx.compareAndSet(prior,next)!==1) throw new Error('cas_failed');
    await tx.appendAudit({eventId:command.eventId,projectId:prior.projectId,priorVersion:prior.version,
      version:next.version,previousOutcome:prior.current?.outcome??null,decision});
    return {projectId:next.projectId,version:next.version,outcome:decision.outcome};
  });
}
