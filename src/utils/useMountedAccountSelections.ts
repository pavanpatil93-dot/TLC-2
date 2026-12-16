import {useLayoutEffect,useMemo,useState} from 'react';
import {createSelectionController,type SelectionRepository,type SelectionScope,type SelectionState} from './accountSelections.js';

/** Explicit repository injection only; no implicit production endpoint activation. */
export function useMountedAccountSelections(repository:SelectionRepository,scope:SelectionScope,sessionEpoch:number){
  const owner=scope.kind==='account'?scope.accountId:'';
  const key=JSON.stringify([scope.kind,owner,sessionEpoch]);
  const [published,setPublished]=useState<{identity:object;state:SelectionState}|null>(null);
  const mounted=useMemo(()=>{
    const identity={};
    let active=false;
    const controller=createSelectionController(repository,state=>{
      if(active)setPublished({identity,state});
    });
    return {identity,controller,activate(){active=true;},deactivate(){active=false;}};
  },[repository,key]);
  useLayoutEffect(()=>{
    mounted.activate();
    void mounted.controller.switchScope(scope);
    return ()=>{
      mounted.deactivate();
      void mounted.controller.switchScope({kind:'unresolved'});
    };
  },[mounted]);
  const state:SelectionState=published?.identity===mounted.identity?published.state:{scope:{kind:'unresolved'},status:'unresolved',version:0,codes:{favorites:[],shortlist:[],compare:[]}};
  return {state,controller:mounted.controller};
}
