import { randomUUID } from 'node:crypto';
import type { BrokerProposalActor } from './brokerProposalRepository.ts';

export const PROPOSAL_REVIEW_CONSENT_VERSION = 'tlc-enquiry-contact-v1';
export type LifecycleStatus = 'Prepared for review' | 'Reviewed' | 'Rejected' | 'Withdrawn';
export interface ProposalLifecycleBase {
  id: string; requirementId: string; propertyId: string;
  requirementVersion: number; propertyVersion: number;
  transaction: 'Lease'|'Sale'|'Pre-Leased';
}
export interface ProposalLifecycleState {
  proposal: ProposalLifecycleBase; revision: number; status: LifecycleStatus;
}
/** Independent persisted linkage, not a broker claim or contact-derived match. */
export interface ProposalCrmEvidence {
  brokerRequirementId: string; brokerRequirementVersion: number; propertyId: string; propertyVersion: number;
  brokerAccountId: string; brokerAccountActive: boolean;
  crmRequirementId: string; crmRequirementVersion: number; crmSourceId: string;
  crmClientId: string; verifiedClientAccountId: string; clientAccountActive: boolean;
  crmSegment: string; transaction: string; crmActive: boolean;
  linkageVerified: boolean; consentSourceId: string; consentClientAccountId: string;
  consentVersion: string; consentAt: string; revoked: boolean;
}
export interface ProposalLifecycleEvent {
  id: string; proposalId: string; revision: number; previousRevision: number;
  fromStatus: LifecycleStatus; status: LifecycleStatus; actorId: string; occurredAt: string;
  crmRequirementId: string|null; crmRequirementVersion: number|null; consentSourceId: string|null;
}
export interface ProposalLifecycleTransaction {
  lockActor(id:string):Promise<BrokerProposalActor|null>;
  lockState(id:string):Promise<ProposalLifecycleState|null>;
  listEvents(id:string):Promise<ProposalLifecycleEvent[]>;
  /** Must resolve linkage, live CRM/source/account/consent and current property versions inside this transaction. */
  lockEvidence(base:ProposalLifecycleBase):Promise<ProposalCrmEvidence|null>;
  /** Atomically append exactly one immutable event iff revision/status match; rollback on failure. */
  compareAndAppend(expected:ProposalLifecycleState,event:ProposalLifecycleEvent):Promise<boolean>;
}
export interface ProposalLifecycleRepository {
  transaction<T>(work:(tx:ProposalLifecycleTransaction)=>Promise<T>):Promise<T>;
}
const SAFE=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED=/^(?:public(?:[-_]web)?|guest|anonymous|unknown|ref(?:[-_].*)?)$/i;
const id=(v:unknown):v is string=>typeof v==='string'&&SAFE.test(v)&&!RESERVED.test(v);
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1&&v<Number.MAX_SAFE_INTEGER;
const roles=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const edges:Record<LifecycleStatus,readonly LifecycleStatus[]>={
  'Prepared for review':['Reviewed','Rejected','Withdrawn'],Reviewed:['Withdrawn'],Rejected:[],Withdrawn:[]
};
export function validProposalCrmEvidence(base:ProposalLifecycleBase,e:ProposalCrmEvidence|null,now:number):e is ProposalCrmEvidence{
  if(!e||!Number.isFinite(now)||e.linkageVerified!==true||e.revoked!==false||
    e.brokerAccountActive!==true||e.clientAccountActive!==true||e.crmActive!==true||
    e.brokerRequirementId!==base.requirementId||e.propertyId!==base.propertyId||
    e.brokerRequirementVersion!==base.requirementVersion||e.propertyVersion!==base.propertyVersion||
    e.crmSegment!=='Commercial'||e.transaction!==base.transaction||!rev(e.crmRequirementVersion)||
    ![e.brokerAccountId,e.crmRequirementId,e.crmSourceId,e.crmClientId,e.verifiedClientAccountId].every(id)||
    e.consentSourceId!==e.crmSourceId||e.consentClientAccountId!==e.verifiedClientAccountId||
    e.consentVersion!==PROPOSAL_REVIEW_CONSENT_VERSION)return false;
  if(typeof e.consentAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(e.consentAt))return false;
  const at=Date.parse(e.consentAt);
  return Number.isFinite(at)&&new Date(at).toISOString()===e.consentAt&&at<=now;
}
export class ProposalLifecycleError extends Error {
  readonly code:string;
  constructor(code:string){super(code);this.code=code;}
}
/** Internal review only, no dispatch or CRM mutation. Negative transitions remain available on revoked consent. */
export function createProposalLifecycleService(repo:ProposalLifecycleRepository){
  return {
  async read(actorId:string|null,proposalId:string):Promise<{state:ProposalLifecycleState;events:ProposalLifecycleEvent[]}>{
    if(!id(actorId))throw new ProposalLifecycleError('FORBIDDEN');
    if(!id(proposalId))throw new ProposalLifecycleError('INVALID_INPUT');
    return repo.transaction(async tx=>{
      const actor=await tx.lockActor(actorId);
      if(!actor||actor.id!==actorId||actor.status!=='Active'||!roles.has(actor.role)||!['Commercial','All Businesses'].includes(actor.division))
        throw new ProposalLifecycleError('FORBIDDEN');
      const state=await tx.lockState(proposalId);
      if(!state||state.proposal.id!==proposalId)throw new ProposalLifecycleError('NOT_FOUND');
      // Historical internal audit is readable under current staff authorization, not renewed client consent.
      return {state,events:await tx.listEvents(proposalId)};
    });
  },
  async transition(actorId:string|null,input:{proposalId:string;expectedRevision:number;status:LifecycleStatus}):Promise<ProposalLifecycleEvent>{
    if(!id(actorId))throw new ProposalLifecycleError('FORBIDDEN');
    if(!id(input.proposalId)||!rev(input.expectedRevision)||!['Reviewed','Rejected','Withdrawn'].includes(input.status))
      throw new ProposalLifecycleError('INVALID_INPUT');
    return repo.transaction(async tx=>{
      const actor=await tx.lockActor(actorId);
      if(!actor||actor.id!==actorId||actor.status!=='Active'||!roles.has(actor.role)||!['Commercial','All Businesses'].includes(actor.division))
        throw new ProposalLifecycleError('FORBIDDEN');
      const state=await tx.lockState(input.proposalId);
      if(!state||state.proposal.id!==input.proposalId)throw new ProposalLifecycleError('NOT_FOUND');
      if(state.revision!==input.expectedRevision)throw new ProposalLifecycleError('STALE_REVISION');
      if(!edges[state.status]?.includes(input.status))throw new ProposalLifecycleError('INVALID_TRANSITION');
      const now=Date.now();
      let evidence:ProposalCrmEvidence|null=null;
      if(input.status==='Reviewed'){
        const current=await tx.lockEvidence(state.proposal);
        if(!validProposalCrmEvidence(state.proposal,current,now))throw new ProposalLifecycleError('CONSENT_OR_LINKAGE_UNVERIFIED');
        evidence=current;
      }
      const event:ProposalLifecycleEvent={id:randomUUID(),proposalId:state.proposal.id,revision:state.revision+1,
        previousRevision:state.revision,fromStatus:state.status,status:input.status,actorId,occurredAt:new Date(now).toISOString(),
        crmRequirementId:evidence?.crmRequirementId??null,crmRequirementVersion:evidence?.crmRequirementVersion??null,
        consentSourceId:evidence?.consentSourceId??null};
      if(!await tx.compareAndAppend(state,event))throw new ProposalLifecycleError('STALE_REVISION');
      return {...event};
    });
  }};
}
