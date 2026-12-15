import {validateShortsActionResult} from './shortsActionValidation.mjs';
export function createShortsActionController(loadAction){
 if(typeof loadAction!=='function')throw Error('invalid-action-loader');
 let state=Object.freeze({shortId:null,status:'idle',result:null}),seq=0,active=null;
 const listeners=new Set();
 const update=s=>{state=Object.freeze(s);for(const l of [...listeners])l()};
 const close=()=>{seq++;active?.abort();active=null;update({shortId:null,status:'idle',result:null})};
 async function run(item,request){
  close();const generation=seq,abort=new AbortController();active=abort;
  update({shortId:item.shortId,status:'loading',result:null});
  try{
   const result=validateShortsActionResult(await loadAction(item.shortId,request,abort.signal),request,item);
   if(generation!==seq||abort.signal.aborted)return null;
   if(!result)throw Error('unavailable');
   update({shortId:item.shortId,status:'ready',result:Object.freeze(result)});return result;
  }catch{if(generation===seq&&!abort.signal.aborted)update({shortId:item.shortId,status:'error',result:null});return null}
  finally{if(generation===seq)active=null}
 }
 return Object.freeze({subscribe(l){listeners.add(l);return()=>listeners.delete(l)},getSnapshot:()=>state,close,run});
}
