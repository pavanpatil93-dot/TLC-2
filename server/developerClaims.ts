import type { AuthenticatedPrincipal } from './roles.js';
import { VISIT_STATUS_HEADERS } from './developerVisitStatus.ts';

type Session=Pick<AuthenticatedPrincipal,'id'|'role'|'status'|'tokenVerified'>;
type EvidenceInput={projectId?:unknown;organizationRef?:unknown;authorityRef?:unknown};
type ClaimArgs={projectId:string;organizationRef:string|null;authorityRef:string|null};
type ReviewDecision='evidence_reviewed'|'rejected';
export interface ClaimRepository {
 readiness(actor:string,args:ClaimArgs):Promise<unknown>;
 submit(actor:string,claimId:string,args:ClaimArgs):Promise<unknown>;
 review(actor:string,claimId:string,decision:ReviewDecision,revision:string):Promise<unknown>;
}
export interface ClaimQueryExecutor {
 query(sql:string,params:readonly (string|null)[]):Promise<{rows:readonly {result:unknown}[]}>;
}
export function createClaimRepository(db:ClaimQueryExecutor):ClaimRepository {
 const invoke=async(sql:string,params:readonly (string|null)[])=>{
  const result=await db.query(sql,params);
  if(result.rows.length!==1)throw Error('Unexpected claim response');
  return result.rows[0].result;
 };
 return {
  readiness:(actor,args)=>invoke('SELECT tlc_developer_sales.claim_readiness($1::text,$2::text,$3::text,$4::text) AS result',[actor,args.projectId,args.organizationRef,args.authorityRef]),
  submit:(actor,claimId,args)=>invoke('SELECT tlc_developer_sales.submit_project_claim($1::text,$2::text,$3::text,$4::text,$5::text) AS result',[actor,claimId,args.projectId,args.organizationRef,args.authorityRef]),
  review:(actor,claimId,decision,revision)=>invoke('SELECT tlc_developer_sales.review_project_claim($1::text,$2::text,$3::text,$4::bigint) AS result',[actor,claimId,decision,revision]),
 };
}
const key=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(v);
const revision=(v:unknown):v is string=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const error=(status:400|401|404|409|422|503,message:string)=>({status,headers:VISIT_STATUS_HEADERS,body:{error:message}});
const ok=<T>(body:T,status:200|201=200)=>({status,headers:VISIT_STATUS_HEADERS,body});
function gate(session:Session|null,reviewer=false){
 if(!session||session.tokenVerified!==true||!key(session.id))return error(401,'Authentication required');
 if(session.status!=='Active'||(reviewer?!['Admin','Super Administrator'].includes(session.role):session.role!=='Developer'))return error(404,'Claim unavailable');
 return null;
}
function parse(input:EvidenceInput):ClaimArgs|null{
 if(!key(input.projectId)||(input.organizationRef!=null&&!key(input.organizationRef))||(input.authorityRef!=null&&!key(input.authorityRef)))return null;
 return {projectId:input.projectId,organizationRef:input.organizationRef as string|null|undefined??null,authorityRef:input.authorityRef as string|null|undefined??null};
}
/** Unmounted contracts. Actor from verified middleware. Evidence references
 * resolve only against account/project-bound trusted intake records. Claim ID
 * must be generated/retained by trusted server (not request body). No document
 * or contact values returned. Every outcome must retain no-store headers.
 */
export async function readClaimReadiness(repo:ClaimRepository,session:Session|null,input:EvidenceInput){
 const denied=gate(session);if(denied)return denied;
 const args=parse(input);if(!args)return error(400,'Invalid claim request');
 try{
  const raw=await repo.readiness(session!.id,args);
  if(raw===null)return error(404,'Claim unavailable');
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return error(503,'Claim unavailable');
  const v=raw as Record<string,unknown>;
  if(v.projectId!==args.projectId||typeof v.missingOrganizationEvidence!=='boolean'||typeof v.missingAuthorityEvidence!=='boolean'||
   typeof v.membershipAlreadyActive!=='boolean'||typeof v.canSubmit!=='boolean'||v.ownershipApproved!==false||
   !['none','pending','evidence_reviewed','rejected'].includes(v.claimStatus as string)||
   (v.claimStatus==='none'?v.claimRevision!==null:!revision(v.claimRevision)))return error(503,'Claim unavailable');
  const canSubmit=!v.missingOrganizationEvidence&&!v.missingAuthorityEvidence&&!v.membershipAlreadyActive&&v.claimStatus==='none';
  if(v.canSubmit!==canSubmit)return error(503,'Claim unavailable');
  return ok({projectId:args.projectId,missingOrganizationEvidence:v.missingOrganizationEvidence,missingAuthorityEvidence:v.missingAuthorityEvidence,
   claimStatus:v.claimStatus,claimRevision:v.claimRevision,membershipAlreadyActive:v.membershipAlreadyActive,canSubmit,ownershipApproved:false});
 }catch{return error(503,'Claim unavailable')}
}
export async function submitDeveloperClaim(repo:ClaimRepository,session:Session|null,input:EvidenceInput,serverClaimId:unknown){
 const denied=gate(session);if(denied)return denied;
 const args=parse(input);
 if(!args||!key(serverClaimId))return error(400,'Invalid claim request');
 if(!args.organizationRef||!args.authorityRef||args.organizationRef===args.authorityRef)return error(422,'Required evidence missing');
 try{
  const result=await repo.submit(session!.id,serverClaimId,args);
  if(result==='submitted'||result==='already_submitted')return ok({claimId:serverClaimId,submission:result,ownershipApproved:false},result==='submitted'?201:200);
  if(result==='missing_evidence')return error(422,'Required evidence missing');
  if(result==='conflict')return error(409,'Claim conflicts with an existing request');
  if(result==='denied')return error(404,'Claim unavailable');
  return error(503,'Claim unavailable');
 }catch{return error(503,'Claim unavailable')}
}
export async function reviewDeveloperClaim(repo:ClaimRepository,session:Session|null,input:{claimId?:unknown;decision?:unknown;expectedRevision?:unknown}){
 const denied=gate(session,true);if(denied)return denied;
 if(!key(input.claimId)||!revision(input.expectedRevision)||(input.decision!=='evidence_reviewed'&&input.decision!=='rejected'))return error(400,'Invalid claim review');
 try{
  const result=await repo.review(session!.id,input.claimId,input.decision,input.expectedRevision);
  if(result===input.decision)return ok({claimId:input.claimId,decision:result,ownershipApproved:false});
  if(result==='missing_evidence')return error(422,'Required evidence missing');
  if(result==='stale'||result==='conflict')return error(409,'Claim changed; refresh before review');
  if(result==='denied')return error(404,'Claim unavailable');
  return error(503,'Claim unavailable');
 }catch{return error(503,'Claim unavailable')}
}
