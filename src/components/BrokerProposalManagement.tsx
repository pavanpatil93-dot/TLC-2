import React,{useEffect,useRef,useState} from 'react';
import {allowedProposalTransitions,canManageProposals,createProposalWorkflow,readProposalCandidate,type ProposalScope,type ProposalTransport,type ProposalWorkflowState} from '../utils/brokerProposalClient';

interface Props {
  scope:ProposalScope;
  /** Explicit DEV1 integration approval; no default endpoint or public inventory-derived revisions. */
  enabled:boolean;
  candidate:unknown;
  transport:ProposalTransport;
}
const initial:ProposalWorkflowState={phase:'idle',message:'',receipt:null,history:null,proposalId:null,checkedAt:null};
const button='min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold disabled:opacity-50';
const field='min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/** Deliberately unmounted. Parent must supply verified staff scope, fresh authoritative candidate
 * evidence and authenticated same-origin transport (no automatic write retries/session renewal). */
export function BrokerProposalManagement(props:Props){
  if(!props.enabled||!canManageProposals(props.scope))return null;
  return <ScopedManagement key={JSON.stringify([props.scope.id,props.scope.role,props.scope.division])} {...props}/>;
}
function ScopedManagement({scope,enabled,candidate,transport}:Props){
  const guard=useRef({scope,enabled});guard.current={scope,enabled};
  const workflow=useRef<ReturnType<typeof createProposalWorkflow>|null>(null);
  const [state,setState]=useState(initial);
  const [lookup,setLookup]=useState('');
  const [tick,setTick]=useState(0);
  useEffect(()=>{
    const accountId=scope.id,role=scope.role,division=scope.division;
    const c=createProposalWorkflow({transport,newOperationId:()=>globalThis.crypto.randomUUID(),isCurrentScope:()=>{
      const current=guard.current;
      return current.enabled&&current.scope.id===accountId&&current.scope.role===role&&current.scope.division===division&&canManageProposals(current.scope);
    }});
    workflow.current=c;setState(c.getState());setLookup('');
    const unsubscribe=c.subscribe(()=>setState(c.getState()));
    return ()=>{unsubscribe();c.dispose();if(workflow.current===c)workflow.current=null;};
  },[scope.id,scope.role,scope.division,transport]);
  useEffect(()=>{
    const next=window.setInterval(()=>setTick(v=>v+1),1000);
    return ()=>window.clearInterval(next);
  },[]);
  void tick;
  const now=Date.now(),selection=readProposalCandidate(candidate,now);
  const busy=['submitting','loading','transitioning'].includes(state.phase);
  const unresolved=state.phase==='uncertain';
  const fresh=state.phase==='ready'&&state.checkedAt!==null&&now>=state.checkedAt&&now-state.checkedAt<120000;
  const current=state.history?.proposal;
  return <section aria-label="Proposal management" aria-busy={busy} className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] p-4 space-y-4 text-sm">
    <header><h3 className="text-base font-semibold">Proposal management</h3><p className="text-xs">Internal review only. No delivery, client acceptance or automatic CRM conversion.</p></header>
    <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2">
      <h4 className="font-semibold">Create proposal</h4>
      {selection?<p>{selection.requirementCode} · {selection.propertyCode}<br/><span className="text-xs">Authoritative versions received. Server will revalidate consent and eligibility.</span></p>:
        <p className="text-xs">Select a fresh, verified candidate in the approved evidence workflow. Versions cannot be entered manually.</p>}
      <button type="button" className={button} disabled={!selection||state.phase!=='idle'||!workflow.current} onClick={()=>void workflow.current?.create(candidate)}>Create for internal review</button>
      {unresolved&&<div role="alert" className="space-y-2"><p>Submission outcome unknown. Retrying uses the same operation ID and terms; do not start another proposal for this pair.</p><button type="button" className={button} onClick={()=>void workflow.current?.retry()}>Retry identical submission</button></div>}
      {state.receipt&&<div className="space-y-1"><p className="font-semibold">Historical creation receipt</p><p className="break-all font-mono text-xs">{state.receipt.proposalId}</p><p>{new Date(state.receipt.createdAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST. Load status to confirm its current state.</p><button type="button" disabled={busy||unresolved} className={button} onClick={()=>void workflow.current?.load(state.receipt!.proposalId)}>Load proposal status</button></div>}
    </div>
    <div className="space-y-2"><h4 className="font-semibold">Find existing proposal</h4>
      <label htmlFor="broker-proposal-id" className="text-xs">Proposal ID from a confirmed receipt</label>
      <input id="broker-proposal-id" value={lookup} onChange={e=>setLookup(e.target.value)} maxLength={36} disabled={busy||unresolved} className={field} placeholder="Proposal UUID" autoComplete="off"/>
      <button type="button" disabled={busy||unresolved||!UUID.test(lookup.trim())} className={button} onClick={()=>void workflow.current?.load(lookup.trim())}>Load history</button>
      {state.proposalId&&<button type="button" disabled={busy||unresolved} className={button+' ml-2'} onClick={()=>void workflow.current?.load(state.proposalId!)}>Refresh current status</button>}
    </div>
    {state.message&&<p role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3">{state.message}</p>}
    {current&&fresh&&<div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-2"><strong>{current.status}</strong><span className="text-xs">Revision {current.revision}</span></div>
      <div className="flex flex-wrap gap-2">{allowedProposalTransitions(current.status).map(target=><button key={target} type="button" className={button} disabled={busy||!fresh} onClick={()=>void workflow.current?.transition(target)}>{target==='Reviewed'?'Mark reviewed':target==='Rejected'?'Reject':'Withdraw'}</button>)}</div>
      <h4 className="font-semibold">Protected activity history</h4>
      {state.history!.events.length===0?<p className="text-xs">No transitions recorded.</p>:<ol className="space-y-2">{state.history!.events.map(e=><li key={e.id} className="border-l-2 border-[#E96932] pl-3"><p>{e.fromStatus} → {e.status}</p><p className="text-xs">Revision {e.revision} · {new Date(e.occurredAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p></li>)}</ol>}
    </div>}
    {current&&!fresh&&<p role="alert">Status snapshot expired. Refresh before taking action.</p>}
    {state.phase!=='idle'&&!busy&&!unresolved&&<button type="button" className={button} onClick={()=>{workflow.current?.reset();setLookup('');}}>Clear resolved workflow</button>}
    <p className="text-xs">Operation recovery is retained in this mounted session only. If the session closes with an unknown outcome, use authorized reconciliation before preparing another operation.</p>
  </section>;
}
