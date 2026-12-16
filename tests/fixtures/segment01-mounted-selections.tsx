import React,{useState,useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {useMountedAccountSelections} from '../../src/utils/useMountedAccountSelections';
import type {SelectionRepository,SelectionSnapshot,SelectionScope,SelectionCodes} from '../../src/utils/accountSelections';
const records=new Map<string,SelectionSnapshot>();
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
let held: (()=>void)|undefined;
let delay=false;
const repository:SelectionRepository={
 async load(owner){const result=structuredClone(records.get(owner)??null);if(delay){delay=false;await new Promise<void>(r=>{held=r;});}return result;},
 async compareAndSet(owner,version,codes){if((records.get(owner)?.version??0)!==version)return {kind:'conflict'};const snapshot={accountId:owner,version:version+1,codes:structuredClone(codes)};records.set(owner,snapshot);return {kind:'saved',snapshot};}
};
function Probe(){
 const [auth,setAuth]=useState<{scope:SelectionScope;epoch:number}>({scope:{kind:'guest'},epoch:0});
 const {state,controller}=useMountedAccountSelections(repository,auth.scope,auth.epoch);
 useLayoutEffect(()=>{Object.assign(window,{selectionFixture:{
 read:()=>state,
 switchTo:(owner:string)=>setAuth(a=>({scope:owner==='guest'?{kind:'guest'}:{kind:'account',accountId:owner},epoch:a.epoch+1})),
 hold:()=>{delay=true;},
 pending:()=>Boolean(held),
 release:()=>{const r=held;held=undefined;r?.();},
 seed:(owner:string,code:string)=>records.set(owner,{accountId:owner,version:1,codes:{...empty(),shortlist:[code]}}),
 remove:()=>controller.change('shortlist',state.codes.shortlist[0],'remove',[]),
 conflict:(owner:string)=>{const r=records.get(owner);if(r)records.set(owner,{...r,version:r.version+1});}
 }});});
 return <div id="selection-ready">{state.status}</div>;
}
createRoot(document.getElementById('root')!).render(<Probe/>);
