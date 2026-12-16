import {canManageProposals,readProposalCandidate,type ProposalScope,type ProposalTransport,type ProposalCandidate} from './brokerProposalClient.ts';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export interface ProposalSession {scope:ProposalScope;sessionKey:string;accessToken:string}
export interface ProposalPair {requirementId:string;propertyId:string}
export function readProposalPair(v:unknown):ProposalPair|null{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const o=v as Record<string,unknown>;
  if(Object.keys(o).length!==2||typeof o.requirementId!=='string'||!ID.test(o.requirementId)||typeof o.propertyId!=='string'||!ID.test(o.propertyId))return null;
  return {requirementId:o.requirementId,propertyId:o.propertyId};
}
export function candidatePath(pair:ProposalPair):string{
  const p=readProposalPair(pair);if(!p)throw Error('Invalid proposal pair');
  return '/proposal-candidates/'+p.requirementId+'/'+p.propertyId;
}
export function readSelectedCandidate(value:unknown,pair:ProposalPair,now:number):ProposalCandidate|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const o=value as Record<string,unknown>;
  if(Object.keys(o).length!==2||o.ok!==true)return null;
  const c=readProposalCandidate(o.candidate,now);
  return c&&c.requirementId===pair.requirementId&&c.propertyId===pair.propertyId?c:null;
}
function allowed(method:string,path:string){
  if(method==='POST')return path==='/proposals';
  if(method==='PATCH')return path.startsWith('/proposals/')&&UUID.test(path.slice('/proposals/'.length));
  if(method!=='GET')return false;
  if(path.startsWith('/proposals/'))return UUID.test(path.slice('/proposals/'.length));
  if(path.startsWith('/proposal-operations/'))return UUID.test(path.slice('/proposal-operations/'.length));
  const m=/^\/proposal-candidates\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(path);
  return !!m&&ID.test(m[1])&&ID.test(m[2]);
}
/** Caller supplies verified principal/token and stable login-generation key from the actual auth
 * integration. Explicit relative API prefix only; no cookie fallback, redirects or renewal.
 * Token is read immediately before dispatch and never persisted or returned to UI.
 */
export function createAccountBoundProposalTransport(options:{
  prefix:string;accountId:string;sessionKey:string;readSession:()=>ProposalSession|null;
  request:typeof fetch;
}):ProposalTransport{
  if(!/^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(options.prefix)||!ID.test(options.accountId)||!options.sessionKey)throw Error('Invalid proposal transport binding');
  const current=()=>{
    const s=options.readSession();
    return s&&s.scope.id===options.accountId&&s.sessionKey===options.sessionKey&&canManageProposals(s.scope)&&
      typeof s.accessToken==='string'&&!!s.accessToken.trim()&&!/\s/.test(s.accessToken)?s:null;
  };
  return async req=>{
    if(!allowed(req.method,req.path)||req.signal.aborted||((req.method==='GET')!==(req.body===undefined)))throw Error('Invalid proposal request');
    const session=current();if(!session)throw Error('Proposal session unavailable');
    const headers:Record<string,string>={Accept:'application/json',Authorization:'Bearer '+session.accessToken};
    if(req.body!==undefined)headers['Content-Type']='application/json';
    const res=await options.request(options.prefix+req.path,{method:req.method,headers,body:req.body,signal:req.signal,
      credentials:'omit',redirect:'error',cache:'no-store'});
    if(!current()||req.signal.aborted)throw Error('Proposal session changed');
    const data:unknown=await res.json();
    if(!current()||req.signal.aborted)throw Error('Proposal session changed');
    return {status:res.status,data};
  };
}
