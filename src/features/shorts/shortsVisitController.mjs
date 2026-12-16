// Isolated in-memory visit UI state; session source must notify every account/session revision.
export function createShortsVisitController({session,submit,createRequestKey,shortId,associations}){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 if(!id(shortId)||!Array.isArray(associations)||typeof session?.getSnapshot!=='function'||typeof session?.subscribe!=='function'||typeof submit!=='function'||typeof createRequestKey!=='function')throw Error('invalid-visit-controller');
 const choices=Object.freeze(associations.filter(a=>a&&['property','project'].includes(a.type)&&id(a.publicRef)).map(a=>Object.freeze({type:a.type,publicRef:a.publicRef})));
 const current=()=>{const s=session.getSnapshot();return s&&id(s.generation)&&typeof s.csrfToken==='string'?s:null};
 let generation=current()?.generation??null,seq=0,active=null,command=null,connected=false;
 const initial=()=>Object.freeze({status:generation?'draft':'signed-out',selection:null,consent:false,receipt:null});
 let state=initial();const listeners=new Set();
 const update=p=>{state=Object.freeze({...state,...p});for(const f of [...listeners])f()};
 const invalidate=()=>{seq++;active?.abort();active=null};
 const sync=()=>{const next=current()?.generation??null;if(next!==generation){invalidate();generation=next;command=null;state=initial();for(const f of [...listeners])f()}};
 function connect(){if(connected)throw Error('already-connected');connected=true;const off=session.subscribe(sync);sync();return()=>{connected=false;off();invalidate();command=null;state=initial()} }
 function select(type,publicRef){sync();if(state.status!=='draft')return;const selected=choices.find(a=>a.type===type&&a.publicRef===publicRef)??null;update({selection:selected,consent:false})}
 function consent(value){sync();if(!['draft','uncertain'].includes(state.status))return;update({consent:value===true})}
 function cancel(){sync();if(state.status!=='submitting')return;invalidate();update({status:'uncertain',consent:false,receipt:null})}
 async function send(){
  sync();const s=current();if(!connected||!s||s.generation!==generation||!state.consent||!state.selection||!['draft','uncertain'].includes(state.status)||active)return;
  if(!command){const key=createRequestKey();if(!id(key)){update({status:'blocked',consent:false});return}command=Object.freeze({shortId,association:state.selection,requestKey:key,contactConsent:true})}
  const a=new AbortController(),n=++seq;active=a;update({status:'submitting',receipt:null});
  let result;
  try{result=await submit(command,s.csrfToken,a.signal)}catch{result={kind:'uncertain'}}
  sync();if(n!==seq||a.signal.aborted||!connected)return;
  active=null;
  const r=result?.receipt;
  if(result?.kind==='receipt'&&id(r?.receiptId)&&['accepted','replayed'].includes(r.status)){update({status:'receipt',consent:false,receipt:Object.freeze({receiptId:r.receiptId,status:r.status})});return}
  update({status:result?.kind==='blocked'?'blocked':'uncertain',consent:false,receipt:null});
 }
 return Object.freeze({choices,connect,getSnapshot:()=>state,subscribe(f){listeners.add(f);return()=>listeners.delete(f)},select,consent,cancel,send});
}
