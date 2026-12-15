import { auditBrokerRequirements } from '../src/utils/brokerPartnerMatch.ts';
import { BrokerProposalError, type BrokerProposalRepository } from './brokerProposalRepository.ts';
import { validProposalCrmEvidence, type ProposalLifecycleBase } from './brokerProposalLifecycle.ts';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED=/^(?:public(?:[-_]web)?|guest|anonymous|unknown|ref(?:[-_].*)?)$/i;
const STAFF=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const TTL=120_000;
const safe=(v:unknown):v is string=>typeof v==='string'&&ID.test(v);
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1;
const pair=(a:string,b:string)=>JSON.stringify([a.toLowerCase(),b.toLowerCase()]);
export interface AuthoritativeProposalCandidate {
  requirementId:string;propertyId:string;requirementCode:string;propertyCode:string;
  requirementVersion:number;propertyVersion:number;observedAt:number;expiresAt:number;
}
/** Internal, read-only selection. Evidence and persisted actor must be locked by the same
 * repository transaction. A selection is not a reservation, consent grant, or submission.
 * The creation service independently revalidates all evidence and uniqueness on write.
 */
export function createProposalCandidateService(repo:BrokerProposalRepository){
  return {async select(actorId:string|null,requirementId:string,propertyId:string):Promise<AuthoritativeProposalCandidate>{
    if(!safe(actorId)||RESERVED.test(actorId))throw new BrokerProposalError('FORBIDDEN');
    if(!safe(requirementId)||!safe(propertyId))throw new BrokerProposalError('INVALID_INPUT');
    const observedAt=Date.now();
    return repo.transaction(async tx=>{
      const actor=await tx.resolveActor(actorId);
      if(!actor||actor.id!==actorId||actor.status!=='Active'||!STAFF.has(actor.role)||!['Commercial','All Businesses'].includes(actor.division))
        throw new BrokerProposalError('FORBIDDEN');
      const e=await tx.resolveEvidence(requirementId,propertyId);
      if(!e||e.unambiguous!==true||e.requirement.id!==requirementId||e.property.id!==propertyId||
        !version(e.requirementVersion)||!version(e.propertyVersion))throw new BrokerProposalError('EVIDENCE_UNAVAILABLE');
      const r=e.requirement,p=e.property;
      if(!safe(r.requirementCode)||!safe(p.propertyCode)||!safe(r.postedByAccountId)||RESERVED.test(r.postedByAccountId))
        throw new BrokerProposalError('EVIDENCE_UNAVAILABLE');
      if(!['Lease','Sale','Pre-Leased'].includes(r.transactionType)||
        !auditBrokerRequirements([r],[p]).queues.candidates[0]?.candidates.some(c=>c.propertyCode===p.propertyCode))
        throw new BrokerProposalError('INELIGIBLE_CANDIDATE');
      const base:ProposalLifecycleBase={id:'candidate-selection',requirementId,propertyId,
        requirementVersion:e.requirementVersion,propertyVersion:e.propertyVersion,transaction:r.transactionType};
      if(!tx.resolveConsentEvidence||!tx.appendConsentProof)throw new BrokerProposalError('CONSENT_OR_LINKAGE_UNVERIFIED');
      const consent=await tx.resolveConsentEvidence(base);
      if(!validProposalCrmEvidence(base,consent,Date.now())||consent.brokerAccountId!==r.postedByAccountId)
        throw new BrokerProposalError('CONSENT_OR_LINKAGE_UNVERIFIED');
      if(await tx.findByPairOrReference(pair(requirementId,propertyId),pair(r.requirementCode,p.propertyCode)))
        throw new BrokerProposalError('PROPOSAL_EXISTS');
      const now=Date.now();
      if(now<observedAt||now-observedAt>=TTL)throw new BrokerProposalError('STALE_EVIDENCE');
      return {requirementId,propertyId,requirementCode:r.requirementCode,propertyCode:p.propertyCode,
        requirementVersion:e.requirementVersion,propertyVersion:e.propertyVersion,observedAt,expiresAt:observedAt+TTL};
    });
  }};
}
