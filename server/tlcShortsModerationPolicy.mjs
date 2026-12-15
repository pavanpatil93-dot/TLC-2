import { parseShortUrl } from './tlcShortsIdentity.mjs';
import { createDurableShortsCommitter } from './tlcShortsDurableContract.mjs';

// Server-only async policy port of the Cycle 01 reference repository. No HTTP or live DB wiring.
export async function planShortsMutation({actorId,command,previous,readEvidence}){
  const fail=code=>{const e=Error(code);e.code=code;throw e};
  const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const validVersion=x=>Number.isSafeInteger(x)&&x>0;
  const fields=(x,allowed)=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!allowed.includes(k)))fail('invalid-payload')};
  const types=new Set(['property','project','broker','developer']);
  const adminRoles=new Set(['Admin','Super Administrator']);
  const isAdmin=p=>adminRoles.has(p.role)&&['Commercial','All Businesses'].includes(p.division);
  const principal=async(id,requireAdmin=false)=>{
    if(!validId(id))fail('forbidden');
    const p=await readEvidence('principal',id);
    if(!p||p.id!==id||p.status!=='Active'||p.tokenVerified!==true||!validVersion(p.version))fail('forbidden');
    if(!isAdmin(p)&&(requireAdmin||!['Property Owner','Broker','Developer'].includes(p.role)||!['Commercial','External Portal'].includes(p.division)))fail('forbidden');
    return p;
  };
  const associations=async(items,submitter,eligible=false)=>{
    if(!Array.isArray(items)||items.length<1||items.length>25)fail('invalid-associations');
    const result=[],seen=new Set();
    for(const a of items){
      fields(a,['type','id']);
      if(!types.has(a.type)||!validId(a.id))fail('invalid-association');
      const key=JSON.stringify([a.type,a.id,submitter.id]);
      if(seen.has(key))fail('duplicate-association');seen.add(key);
      const e=await readEvidence('entity',key);
      if(!e||e.type!==a.type||e.id!==a.id||e.actorId!==submitter.id||e.portfolio!=='Commercial'||e.canonical!==true||e.canAssociate!==true||!validVersion(e.version))fail('association-forbidden');
      if(eligible&&e.publicEligible!==true)fail('association-ineligible');
      result.push({type:a.type,id:a.id,evidenceVersion:e.version});
    }
    return result;
  };
  const recheck=async(record)=>{
    const submitter=await principal(record.submitterId);
    if(!Array.isArray(record.associations))fail('invalid-associations');
    const current=await associations(record.associations.map(({type,id})=>({type,id})),submitter,true);
    if(current.some((a,i)=>a.evidenceVersion!==record.associations[i].evidenceVersion))fail('stale-association');
    const e=await readEvidence('rights',record.identityKey);
    if(!e||e.identityKey!==record.identityKey||!validId(e.evidenceId)||!validVersion(e.version)||e.permissionVerified!==true||e.sourceAvailable!==true||e.shortFormatVerified!==true||
      !['TLC Field Team Verified','Owner Authorized','Developer Official Asset','Broker Submitted (Restricted)'].includes(e.basis))fail('rights-unverified');
    return {evidenceId:e.evidenceId,version:e.version,basis:e.basis};
  };
  const action=command?.action;
  if(!['submit','replace-associations','approve','reject','publish','withdraw'].includes(action))fail('invalid-action');
  const core=['id','action','expectedVersion'];
  fields(command,action==='submit'?[...core,'url','associations']:action==='replace-associations'?[...core,'associations']:core);
  if(!validId(command.id))fail('invalid-command');
  const actor=await principal(actorId,!['submit','replace-associations'].includes(action));
  if(action==='submit'){
    if(previous!==null||command.expectedVersion!==null)fail('invalid-transition');
    const identity=parseShortUrl(command.url);
    if(identity.status!=='recognized')fail('identity-unresolved-or-invalid');
    return {id:command.id,version:1,provider:identity.provider,contentId:identity.contentId,identityKey:identity.identityKey,canonicalUrl:identity.canonicalUrl,submitterId:actor.id,associations:await associations(command.associations,actor),reviewStatus:'Pending Review',publicationStatus:'Unpublished',rightsEvidence:null,reviewerId:null};
  }
  if(!previous||previous.id!==command.id||!validVersion(command.expectedVersion)||previous.version!==command.expectedVersion)fail('stale-version');
  const next={...previous,version:previous.version+1};
  if(action==='replace-associations'){
    if(previous.submitterId!==actor.id)fail('not-found');
    if(previous.publicationStatus!=='Unpublished'||!['Pending Review','Rejected'].includes(previous.reviewStatus))fail('invalid-transition');
    next.associations=await associations(command.associations,actor);
    next.reviewStatus='Pending Review';next.rightsEvidence=null;next.reviewerId=null;return next;
  }
  if(action!=='withdraw'&&previous.submitterId===actor.id)fail('self-review-forbidden');
  if(action==='approve'||action==='reject'){
    if(previous.reviewStatus!=='Pending Review'||previous.publicationStatus!=='Unpublished')fail('invalid-transition');
    next.reviewStatus=action==='approve'?'Approved':'Rejected';next.reviewerId=actor.id;
    next.rightsEvidence=action==='approve'?await recheck(previous):null;
  }else if(action==='publish'){
    if(previous.reviewStatus!=='Approved'||previous.publicationStatus!=='Unpublished'||!previous.rightsEvidence||!validId(previous.reviewerId)||previous.reviewerId===previous.submitterId)fail('invalid-transition');
    const current=await recheck(previous),prior=previous.rightsEvidence;
    if(current.evidenceId!==prior.evidenceId||current.version!==prior.version||current.basis!==prior.basis)fail('stale-rights');
    next.publicationStatus='Published';
  }else{
    if(previous.publicationStatus!=='Published')fail('invalid-transition');
    next.publicationStatus='Withdrawn';
  }
  return next;
}

// Fixed trusted planner: never accept a planner from a request.
export function createPolicyBackedShortsCommitter(adapter){return createDurableShortsCommitter(adapter,planShortsMutation)}
