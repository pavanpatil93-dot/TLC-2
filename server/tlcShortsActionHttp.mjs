import {validateShortsActionResult} from '../src/features/shorts/shortsActionValidation.mjs';
export function createShortsActionHttpHandler(actions){
 if(typeof actions?.resolvePlayback!=='function'||typeof actions?.resolveAssociation!=='function')throw Error('invalid-action-service');
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','pragma':'no-cache','expires':'0','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow'};
 const result=(status,body,extra={})=>({status,headers:{...headers,...extra},body});
 async function handle({method,target}={}){
  if(method!=='GET')return result(405,{error:'method-not-allowed'},{allow:'GET'});
  if(typeof target!=='string'||target.length>1024||/\s/.test(target))return result(400,{error:'invalid-shorts-action'});
  const match=/^\/api\/public\/shorts\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})\/(playback|association)\?(.+)$/.exec(target);
  if(!match)return result(400,{error:'invalid-shorts-action'});
  const [,id,action,query]=match;let request;
  if(action==='playback'){
   if(query!=='consent=0'&&query!=='consent=1')return result(400,{error:'invalid-shorts-action'});
   request={action,consent:query==='consent=1'};
  }else{
   const q=/^type=(property|project|broker|developer)&publicRef=([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/.exec(query);
   if(!q)return result(400,{error:'invalid-shorts-action'});
   request={action,type:q[1],publicRef:q[2]};
  }
  try{
   const raw=action==='playback'?await actions.resolvePlayback(id,{consent:request.consent}):await actions.resolveAssociation(id,{type:request.type,publicRef:request.publicRef});
   if(raw===null)return result(404,{error:'not-found'});
   const dto=validateShortsActionResult(raw,request);
   return dto?result(200,dto):result(503,{error:'shorts-unavailable'});
  }catch{return result(503,{error:'shorts-unavailable'})}
 }
 return Object.freeze({handle});
}
