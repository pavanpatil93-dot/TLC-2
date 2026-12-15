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
   !['none','pending','evidence_reviewed','rejected','withdrawn'].includes(v.claimStatus as string)||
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

type ClaimChange='resubmitted'|'withdrawn';
export interface ClaimLifecycleRepository {
 change(actor:string,id:string,action:ClaimChange,revision:string,org:string|null,authority:string|null):Promise<unknown>;
 queue(actor:string,project:string,limit:number,after:string|null):Promise<unknown>;
}
export function createClaimLifecycleRepository(db:ClaimQueryExecutor):ClaimLifecycleRepository {
 const call=async(sql:string,params:readonly (string|null)[])=>{
  const result=await db.query(sql,params);if(result.rows.length!==1)throw Error('Unexpected claim response');return result.rows[0].result;
 };
 return {
  change:(actor,id,action,rev,org,authority)=>call('SELECT tlc_developer_sales.change_project_claim($1::text,$2::text,$3::text,$4::bigint,$5::text,$6::text) AS result',[actor,id,action,rev,org,authority]),
  queue:(actor,project,limit,after)=>call('SELECT tlc_developer_sales.read_claim_queue($1::text,$2::text,$3::integer,$4::text) AS result',[actor,project,String(limit),after]),
 };
}
/** Unmounted verified-session mutation; callers enforce CSRF and trusted intake.
 * A correction resubmits evidence, never authorizes membership. */
export async function changeDeveloperClaim(repo:ClaimLifecycleRepository,session:Session|null,input:{claimId?:unknown;action?:unknown;expectedRevision?:unknown;organizationRef?:unknown;authorityRef?:unknown}){
 const denied=gate(session);if(denied)return denied;
 const {claimId,action,expectedRevision,organizationRef,authorityRef}=input;
 if(!key(claimId)||!revision(expectedRevision)||(action!=='resubmitted'&&action!=='withdrawn'))return error(400,'Invalid claim change');
 if(action==='resubmitted'&&(!key(organizationRef)||!key(authorityRef)||organizationRef===authorityRef))return error(422,'Required evidence missing');
 if(action==='withdrawn'&&(organizationRef!=null||authorityRef!=null))return error(400,'Invalid withdrawal');
 try{
  const result=await repo.change(session!.id,claimId,action,expectedRevision,action==='resubmitted'?organizationRef as string:null,action==='resubmitted'?authorityRef as string:null);
  if(result===action||result==='unchanged')return ok({claimId,change:result,ownershipApproved:false});
  if(result==='stale'||result==='conflict')return error(409,'Claim changed; refresh before submitting');
  if(result==='missing_evidence')return error(422,'Required evidence missing');
  if(result==='denied')return error(404,'Claim unavailable');
  return error(503,'Claim unavailable');
 }catch{return error(503,'Claim unavailable')}
}
const diagnostics=['missing','missing_verification','missing_provenance','stale','revoked','verified'];
/** Project-scoped, bounded keyset page. Each request reauthorizes; no stable
 * multi-page snapshot or global counts. No applicant or evidence identifiers. */
export async function readDeveloperClaimQueue(repo:ClaimLifecycleRepository,session:Session|null,input:{projectId?:unknown;limit?:unknown;after?:unknown}){
 const denied=gate(session,true);if(denied)return denied;
 const project=input.projectId,limit=input.limit===undefined?25:input.limit,after=input.after??null;
 if(!key(project)||typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>50||(after!==null&&!key(after)))return error(400,'Invalid queue request');
 try{
  const raw=await repo.queue(session!.id,project,limit,after);
  if(raw===null)return error(404,'Claim unavailable');
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return error(503,'Claim unavailable');
  const v=raw as Record<string,unknown>;
  if(v.error==='stale_cursor')return error(409,'Queue changed; restart listing');
  if(v.projectId!==project||!Array.isArray(v.items)||v.items.length>limit||(v.coverage!=='complete'&&v.coverage!=='partial')||
    (after!==null&&v.coverage==='complete'))return error(503,'Claim unavailable');
  let last=after;const items=[];
  for(const row of v.items){
   if(!row||typeof row!=='object'||!key(row.claimId)||(last!==null&&row.claimId<=last)||!revision(row.revision)||
   !['pending','evidence_reviewed','rejected','withdrawn'].includes(row.status)||
   !diagnostics.includes(row.organizationEvidence)||!diagnostics.includes(row.authorityEvidence)||
   typeof row.projectCurrent!=='boolean'||typeof row.applicantActive!=='boolean'||row.ownershipApproved!==false)return error(503,'Claim unavailable');
   last=row.claimId;
   items.push({claimId:row.claimId,revision:row.revision,status:row.status,organizationEvidence:row.organizationEvidence,
   authorityEvidence:row.authorityEvidence,projectCurrent:row.projectCurrent,applicantActive:row.applicantActive,ownershipApproved:false});
  }
  if(v.nextAfter!==null&&(!key(v.nextAfter)||v.nextAfter!==last||items.length!==limit||v.coverage!=='partial'))return error(503,'Claim unavailable');
  if(after===null&&v.nextAfter===null&&v.coverage!=='complete')return error(503,'Claim unavailable');
  return ok({projectId:project,items,nextAfter:v.nextAfter,coverage:v.coverage});
 }catch{return error(503,'Claim unavailable')}
}

export interface ClaimProvenanceRepository {
 intake(actor:string,account:string,project:string,kind:string,ref:string,namespace:string,source:string,digest:string,decision:string):Promise<unknown>;
 decide(actor:string,ref:string,action:string,revision:string,decision:string):Promise<unknown>;
}
export function createClaimProvenanceRepository(db:ClaimQueryExecutor):ClaimProvenanceRepository {
 const call=async(sql:string,params:readonly string[])=>{const result=await db.query(sql,params);if(result.rows.length!==1)throw Error('Unexpected evidence response');return result.rows[0].result};
 return {
  intake:(actor,account,project,kind,ref,namespace,source,digest,decision)=>call('SELECT tlc_developer_sales.intake_claim_evidence($1::text,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::text) AS result',[actor,account,project,kind,ref,namespace,source,digest,decision]),
  decide:(actor,ref,action,rev,decision)=>call('SELECT tlc_developer_sales.decide_claim_evidence($1::text,$2::text,$3::text,$4::bigint,$5::text) AS result',[actor,ref,action,rev,decision]),
 };
}
/** Internal-only contract. Metadata must come from authorized intake after
 * inspecting immutable source bytes, NOT directly from browser input. No upload
 * or external evidence authentication is implemented here. */
export async function intakeClaimEvidence(repo:ClaimProvenanceRepository,session:Session|null,metadata:{
 accountId:unknown;projectId:unknown;kind:unknown;evidenceRef:unknown;sourceNamespace:unknown;sourceRef:unknown;contentSha256:unknown;decisionRef:unknown;
}){
 const denied=gate(session,true);if(denied)return denied;
 const {accountId,projectId,kind,evidenceRef,sourceNamespace,sourceRef,contentSha256,decisionRef}=metadata;
 if(!key(accountId)||!key(projectId)||!key(evidenceRef)||!key(sourceNamespace)||!key(sourceRef)||!key(decisionRef)||
 (kind!=='organization'&&kind!=='authority')||typeof contentSha256!=='string'||!/^[a-f0-9]{64}$/.test(contentSha256))return error(400,'Invalid evidence metadata');
 try{
  const result=await repo.intake(session!.id,accountId,projectId,kind,evidenceRef,sourceNamespace,sourceRef,contentSha256,decisionRef);
  if(result==='received'||result==='already_received')return ok({state:'received',ownershipApproved:false},result==='received'?201:200);
  if(result==='conflict')return error(409,'Evidence conflicts with an existing record');
  if(result==='denied')return error(404,'Claim unavailable');
  return error(503,'Claim unavailable');
 }catch{return error(503,'Claim unavailable')}
}
export async function decideClaimEvidence(repo:ClaimProvenanceRepository,session:Session|null,input:{evidenceRef:unknown;action:unknown;expectedRevision:unknown},serverDecisionRef:unknown){
 const denied=gate(session,true);if(denied)return denied;
 const {evidenceRef,action,expectedRevision}=input;
 if(!key(evidenceRef)||!key(serverDecisionRef)||!revision(expectedRevision)||(action!=='verified'&&action!=='revoked'))return error(400,'Invalid evidence decision');
 try{
  const result=await repo.decide(session!.id,evidenceRef,action,expectedRevision,serverDecisionRef);
  if(result===action)return ok({state:result,ownershipApproved:false});
  if(result==='conflict'||result==='stale')return error(409,'Evidence changed; refresh before review');
  if(result==='denied')return error(404,'Claim unavailable');
  return error(503,'Claim unavailable');
 }catch{return error(503,'Claim unavailable')}
}
