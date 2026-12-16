import {useLayoutEffect,useMemo,useState} from 'react';
import {createSelectionController,type SelectionRepository,type SelectionScope,type SelectionState} from './accountSelections.js';

/** Explicit repository injection only; no implicit production endpoint activation. */
export function useMountedAccountSelections(repository:SelectionRepository,scope:SelectionScope,sessionEpoch:number){
  const owner=scope.kind==='account'?scope.accountId:'';
  const key=JSON.stringify([scope.kind,owner,sessionEpoch]);
  const [published,setPublished]=useState<{key:string;state:SelectionState}|null>(null);
  const controller=useMemo(()=>createSelectionController(repository,state=>setPublished({key,state})),[repository,key]);
  useLayoutEffect(()=>{
    void controller.switchScope(scope);
    return ()=>{void controller.switchScope({kind:'unresolved'});};
  },[controller]);
  const state:SelectionState=published?.key===key?published.state:{scope:{kind:'unresolved'},status:'unresolved',version:0,codes:{favorites:[],shortlist:[],compare:[]}};
  return {state,controller};
}
