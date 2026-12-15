/** Isolated client contract for DEV1 integration. No default network transport or storage. */
export type ProposalStatus='Prepared for review'|'Reviewed'|'Rejected'|'Withdrawn';
export type ProposalTransition=Exclude<ProposalStatus,'Prepared for review'>;
export interface ProposalCandidate {
  requirementId:string;propertyId:string;requirementCode:string;propertyCode:string;
  requirementVersion:number;propertyVersion:number;observedAt:number;expiresAt:number;
}
export interface ProposalCommand {
  operationId:string;requirementId:string;propertyId:string;
  expectedRequirementVersion:number;expectedPropertyVersion:number;
}
export interface ProposalReceipt {proposalId:string;status:'Prepared for review';createdAt:string}
export interface ProposalEvent {id:string;proposalId:string;revision:number;previousRevision:number;fromStatus:ProposalStatus;status:ProposalTransition;occurredAt:string}
export interface ProposalHistory {proposal:{id:string;revision:number;status:ProposalStatus};events:ProposalEvent[]}
export type ProposalTransport=(request:{method:'GET'|'POST'|'PATCH';path:string;body?:string;signal:AbortSignal})=>Promise<{status:number;data:unknown}>;
export interface ProposalScope {id:string;role:string;status:string;division:string;authenticated:boolean;staff:boolean;adminPortal:boolean}
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const STAFF=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const TTL=120_000;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=(v:unknown):v is string=>typeof v==='string'&&ID.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&UUID.test(v);
const ver=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1;
function utc(v:unknown):v is string{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v))return false;
  const d=new Date(v);return Number.isFinite(d.getTime())&&d.toISOString()===v;
}
const edges:Record<ProposalStatus,readonly ProposalTransition[]>={'Prepared for review':['Reviewed','Rejected','Withdrawn'],Reviewed:['Withdrawn'],Rejected:[],Withdrawn:[]};
const status=(v:unknown):v is ProposalStatus=>typeof v==='string'&&Object.hasOwn(edges,v);
export const allowedProposalTransitions=(s:ProposalStatus):readonly ProposalTransition[]=>edges[s]??[];
export function canManageProposals(scope:ProposalScope):boolean{
  return id(scope.id)&&scope.authenticated===true&&scope.staff===true&&scope.adminPortal===true&&scope.status==='Active'&&STAFF.has(scope.role)&&['Commercial','All Businesses'].includes(scope.division);
}
export function readProposalCandidate(v:unknown,now:number):ProposalCandidate|null{
  if(!exact(v,['requirementId','propertyId','requirementCode','propertyCode','requirementVersion','propertyVersion','observedAt','expiresAt'])||
    !id(v.requirementId)||!id(v.propertyId)||!id(v.requirementCode)||!id(v.propertyCode)||
    !ver(v.requirementVersion)||!ver(v.propertyVersion)||typeof v.observedAt!=='number'||typeof v.expiresAt!=='number'||
    !Number.isFinite(now)||!Number.isFinite(v.observedAt)||!Number.isFinite(v.expiresAt)||v.observedAt<=0||
    now<v.observedAt||now>=v.expiresAt||v.expiresAt-v.observedAt>TTL)return null;
  return {requirementId:v.requirementId,propertyId:v.propertyId,requirementCode:v.requirementCode,propertyCode:v.propertyCode,
    requirementVersion:v.requirementVersion,propertyVersion:v.propertyVersion,observedAt:v.observedAt,expiresAt:v.expiresAt};
}
export function readProposalReceipt(v:unknown):ProposalReceipt|null{
  if(!exact(v,['ok','receipt'])||v.ok!==true||!exact(v.receipt,['proposalId','status','createdAt']))return null;
  const r=v.receipt;
  return uuid(r.proposalId)&&r.status==='Prepared for review'&&utc(r.createdAt)?{proposalId:r.proposalId,status:r.status,createdAt:r.createdAt}:null;
}
function readEvent(v:unknown,proposalId:string):ProposalEvent|null{
  if(!exact(v,['id','proposalId','revision','previousRevision','fromStatus','status','occurredAt'])||
    !uuid(v.id)||v.proposalId!==proposalId||!ver(v.revision)||!ver(v.previousRevision)||v.revision!==v.previousRevision+1||
    !status(v.fromStatus)||!status(v.status)||v.status==='Prepared for review'||!edges[v.fromStatus].includes(v.status)||!utc(v.occurredAt))return null;
  return {id:v.id,proposalId,revision:v.revision,previousRevision:v.previousRevision,fromStatus:v.fromStatus,status:v.status,occurredAt:v.occurredAt};
}
export function readProposalHistory(v:unknown,proposalId:string):ProposalHistory|null{
  if(!uuid(proposalId)||!exact(v,['ok','proposal','events'])||v.ok!==true||!exact(v.proposal,['id','revision','status'])||
    v.proposal.id!==proposalId||!ver(v.proposal.revision)||!status(v.proposal.status)||!Array.isArray(v.events)||v.events.length>2)return null;
  let revision=1,current:ProposalStatus='Prepared for review';const events:ProposalEvent[]=[],seen=new Set<string>();
  for(const raw of v.events){
    const e=readEvent(raw,proposalId);
    if(!e||seen.has(e.id)||e.previousRevision!==revision||e.fromStatus!==current)return null;
    seen.add(e.id);events.push(e);revision=e.revision;current=e.status;
  }
  return revision===v.proposal.revision&&current===v.proposal.status?{proposal:{id:proposalId,revision,status:current},events}:null;
}
const conflicts=new Set(['OPERATION_CONFLICT','EVIDENCE_UNAVAILABLE','STALE_EVIDENCE','INELIGIBLE_CANDIDATE','PROPOSAL_EXISTS','CONSENT_OR_LINKAGE_UNVERIFIED','STALE_REVISION','INVALID_TRANSITION']);
function knownFailure(r:{status:number;data:unknown}):string|null{
  if(!exact(r.data,['ok','code'])||r.data.ok!==false||typeof r.data.code!=='string')return null;
  const c=r.data.code;
  if((r.status===409&&conflicts.has(c))||(r.status===400&&c==='INVALID_INPUT')||(r.status===401&&c==='UNAUTHORIZED')||
    (r.status===403&&c==='FORBIDDEN')||(r.status===404&&c==='NOT_FOUND')||(r.status===413&&c==='PAYLOAD_TOO_LARGE')||
    (r.status===415&&c==='UNSUPPORTED_MEDIA_TYPE'))return c;
  return null;
}
export type ProposalWorkflowState={
  phase:'idle'|'selecting'|'recovering'|'submitting'|'uncertain'|'blocked'|'receipt'|'loading'|'ready'|'transitioning'|'refresh-required';
  message:string;receipt:ProposalReceipt|null;history:ProposalHistory|null;proposalId:string|null;checkedAt:number|null;
  selection:ProposalCandidate|null;operationId:string|null;retryAvailable:boolean;
};
/** One mounted-account controller. No auto retries; a lost creation receipt retains the exact original command.
 * Server revisions and consent are still authoritative. Lost transition response requires a GET, never blind PATCH replay.
 * Caller owns the authenticated transport and must dispose on account/permission changes.
 */
export function createProposalWorkflow(options:{transport:ProposalTransport;isCurrentScope:()=>boolean;newOperationId:()=>string;now?:()=>number;timeoutMs?:number}){
  const clock=options.now??Date.now;
  let state:ProposalWorkflowState={phase:'idle',message:'',receipt:null,history:null,proposalId:null,checkedAt:null,selection:null,operationId:null,retryAvailable:false};
  let pending:Readonly<ProposalCommand>|null=null,disposed=false,busy=false,controller:AbortController|null=null;
  const listeners=new Set<()=>void>();
  const active=()=>!disposed&&options.isCurrentScope();
  const publish=(next:Partial<ProposalWorkflowState>)=>{if(!active())return;state={...state,...next};for(const fn of listeners)fn();};
  async function request(method:'GET'|'POST'|'PATCH',path:string,body?:string){
    if(!active()||busy)return null;
    busy=true;const c=new AbortController();controller=c;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const response=await Promise.race([options.transport({method,path,body,signal:c.signal}),
        new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{c.abort();reject(Error('timeout'));},options.timeoutMs??15000);})]);
      return active()&&!c.signal.aborted?response:null;
    }catch{return null;}
    finally{if(timer!==undefined)clearTimeout(timer);busy=false;if(controller===c)controller=null;}
  }
  async function send(){
    if(!pending||busy||!active())return;
    publish({phase:'submitting',message:'',history:null,checkedAt:null,operationId:pending.operationId,retryAvailable:true});
    const r=await request('POST','/proposals',JSON.stringify(pending));
    if(!active())return;
    const receipt=r?.status===200?readProposalReceipt(r.data):null;
    if(receipt){pending=null;publish({phase:'receipt',receipt,proposalId:receipt.proposalId,retryAvailable:false,message:'Recorded for internal review only. Load current status before any transition.'});return;}
    const failure=r?knownFailure(r):null;
    // Permission failures can follow a lost response. Keep the same command for a later authorized reconciliation.
    if(failure&&failure!=='UNAUTHORIZED'&&failure!=='FORBIDDEN'){
      pending=null;publish({phase:'blocked',retryAvailable:false,message:failure+' — refresh authoritative evidence before a new action.'});return;
    }
    publish({phase:'uncertain',message:'Creation outcome unconfirmed. Retry the identical operation only after authorization is restored; do not create a new operation.'});
  }
  async function create(candidate:unknown){
    if(busy||pending||!active()||state.phase!=='idle')return;
    const c=readProposalCandidate(candidate,clock());
    if(!c){publish({phase:'blocked',message:'Current authoritative candidate revisions are required.'});return;}
    let op:string;
    try{op=options.newOperationId();}catch{publish({phase:'blocked',message:'Unable to create a safe operation identifier.'});return;}
    if(!uuid(op)){publish({phase:'blocked',message:'Unable to create a safe operation identifier.'});return;}
    pending=Object.freeze({operationId:op,requirementId:c.requirementId,propertyId:c.propertyId,
      expectedRequirementVersion:c.requirementVersion,expectedPropertyVersion:c.propertyVersion});
    await send();
  }
  async function select(requirementId:string,propertyId:string){
    if(busy||pending||!active()||state.phase!=='idle'||!id(requirementId)||!id(propertyId))return;
    publish({phase:'selecting',selection:null,message:''});
    const r=await request('GET','/proposal-candidates/'+requirementId+'/'+propertyId);
    if(!active())return;
    const c=r?.status===200&&exact(r.data,['ok','candidate'])&&r.data.ok===true?readProposalCandidate(r.data.candidate,clock()):null;
    if(!c||c.requirementId!==requirementId||c.propertyId!==propertyId){
      publish({phase:'idle',selection:null,message:'Candidate verification unavailable. Recheck the authoritative pair.'});return;
    }
    publish({phase:'idle',selection:c,message:'Candidate verified for internal proposal creation.'});
  }
  async function recover(operationId:string){
    if(busy||!active()||!uuid(operationId)||!['idle','uncertain','blocked'].includes(state.phase)||
      (pending&&pending.operationId!==operationId))return;
    publish({phase:'recovering',operationId,selection:null,history:null,checkedAt:null,message:''});
    const r=await request('GET','/proposal-operations/'+operationId);
    if(!active())return;
    const receipt=r?.status===200?readProposalReceipt(r.data):null;
    if(receipt){pending=null;publish({phase:'receipt',receipt,proposalId:receipt.proposalId,retryAvailable:false,
      message:'Committed historical receipt recovered. Load current status before acting.'});return;}
    publish({phase:'uncertain',retryAvailable:!!pending,
      message:'No committed receipt confirmed. This does not prove failure. Recheck the original operation; do not create a replacement.'});
  }
  async function load(proposalId:string){
    if(busy||pending||!active()||state.phase==='uncertain'||!uuid(proposalId))return;
    publish({phase:'loading',proposalId,history:null,checkedAt:null,message:'',receipt:state.receipt?.proposalId===proposalId?state.receipt:null});
    const startedAt=clock(),r=await request('GET','/proposals/'+proposalId);
    if(!active())return;
    const now=clock();
    const history=r?.status===200?readProposalHistory(r.data,proposalId):null;
    if(!history||!Number.isFinite(now)||now<startedAt||now-startedAt>=TTL){
      publish({phase:'refresh-required',message:'Current status unavailable. Refresh before taking action.'});return;
    }
    publish({phase:'ready',history,checkedAt:startedAt,message:'Current internal review history.'});
  }
  async function transition(target:ProposalTransition){
    if(busy||pending||!active()||state.phase!=='ready'||!state.history||state.checkedAt===null)return;
    const now=clock(),p=state.history.proposal;
    if(!Number.isFinite(now)||now<state.checkedAt||now-state.checkedAt>=TTL){
      publish({phase:'refresh-required',history:null,checkedAt:null,message:'Status snapshot expired. Refresh before taking action.'});return;
    }
    if(p.revision>=Number.MAX_SAFE_INTEGER||!edges[p.status].includes(target))return;
    publish({phase:'transitioning',history:null,checkedAt:null,message:''});
    const r=await request('PATCH','/proposals/'+p.id,JSON.stringify({status:target,expectedRevision:p.revision}));
    if(!active())return;
    const e=r?.status===200&&exact(r.data,['ok','event'])&&r.data.ok===true?readEvent(r.data.event,p.id):null;
    const success=e&&e.previousRevision===p.revision&&e.fromStatus===p.status&&e.status===target;
    publish({phase:'refresh-required',message:success?'Transition recorded. Refresh to view committed status.':
      'Transition not confirmed'+(r&&knownFailure(r)?' ('+knownFailure(r)+')':'')+'. Refresh current status; do not blindly retry.'});
  }
  return {getState:()=>state,subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
    create,select,recover,retry:async()=>{if(state.phase==='uncertain')await send();},load,transition,
    reset(){if(!busy&&!pending&&active()&&state.phase!=='uncertain'){publish({phase:'idle',message:'',receipt:null,history:null,proposalId:null,checkedAt:null,selection:null,operationId:null,retryAvailable:false});}},
    dispose(){disposed=true;controller?.abort();pending=null;listeners.clear();state={phase:'idle',message:'',receipt:null,history:null,proposalId:null,checkedAt:null,selection:null,operationId:null,retryAvailable:false};}};
}
