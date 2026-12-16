export function validateLibrarySnapshot(x){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const cats=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
 const revision=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
 if(!x||!revision(x.revision)||!Array.isArray(x.items)||!Number.isInteger(x.unavailableCount)||x.unavailableCount<0||x.items.length+x.unavailableCount>100)return null;
 const p=x.preferences;if(!p||typeof p.enabled!=='boolean'||!Array.isArray(p.categories)||p.categories.length>6||!p.categories.every(c=>cats.includes(c))||new Set(p.categories).size!==p.categories.length||(!p.enabled&&p.categories.length))return null;
 const items=[],seen=new Set();
 for(const a of x.items){
  if(!a||!id(a.shortId)||seen.has(a.shortId)||typeof a.sourceUrl!=='string'||/\s/.test(a.sourceUrl)||!(['youtube','instagram','facebook'].includes(a.provider)&&({youtube:/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/,instagram:/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,64}\/$/,facebook:/^https:\/\/www\.facebook\.com\/reel\/[0-9]{1,32}\/$/}[a.provider]?.test(a.sourceUrl)))||!(a.category===null||cats.includes(a.category))||a.playback?.mode!=='external-link'||a.playback.url!==a.sourceUrl||!Array.isArray(a.associations)||a.associations.length<1||a.associations.length>25)return null;
  const associations=[],refs=new Set();for(const r of a.associations){if(!r||!['property','project','broker','developer'].includes(r.type)||!id(r.publicRef))return null;const k=JSON.stringify([r.type,r.publicRef]);if(refs.has(k))return null;refs.add(k);associations.push({type:r.type,publicRef:r.publicRef})}
  seen.add(a.shortId);items.push({shortId:a.shortId,provider:a.provider,sourceUrl:a.sourceUrl,category:a.category,associations,playback:{mode:'external-link',url:a.sourceUrl}});
 }
 return {revision:x.revision,items,unavailableCount:x.unavailableCount,preferences:{enabled:p.enabled,categories:[...p.categories]}};
}


export function createLibraryController({session,transport}){
 if(typeof session?.getSnapshot!=='function'||typeof session?.subscribe!=='function'||typeof transport?.read!=='function'||typeof transport?.mutate!=='function')throw Error('invalid-library-controller');
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const current=()=>{const s=session.getSnapshot();return s&&id(s.generation)&&typeof s.csrfToken==='string'?s:null};
 let generation=current()?.generation??null,seq=0,active=null,connected=false;
 let state=Object.freeze({status:generation?'idle':'signed-out',snapshot:null,message:null});
 const listeners=new Set();
 const publish=(status,snapshot=null,message=null)=>{state=Object.freeze({status,snapshot,message});for(const f of [...listeners])f()};
 const abort=()=>{seq++;active?.abort();active=null};
 function sync(){const g=current()?.generation??null;if(g===generation)return false;abort();generation=g;publish(g?'idle':'signed-out');return true}
 function begin(){sync();const s=current();if(!connected||!s||active)return null;const a=new AbortController(),n=++seq;active=a;return {s,a,n}}
 function valid(op){sync();return connected&&op.n===seq&&!op.a.signal.aborted&&generation===op.s.generation}
 async function refresh(message=null){
  const op=begin();if(!op)return;
  publish('loading',null,message);
  try{
   const raw=await transport.read(op.s.csrfToken,op.a.signal);
   if(!valid(op))return;
   const snapshot=validateLibrarySnapshot(raw);
   active=null;publish(snapshot?'ready':'error',snapshot,message??(snapshot?null:'Library unavailable. Refresh to try again.'));
  }catch{if(valid(op)){active=null;publish('error',null,'Library unavailable. Refresh to try again.')}}
 }
 async function mutate(command){
  sync();if(state.status!=='ready'||!state.snapshot||command?.expectedRevision!==state.snapshot.revision)return;
  const op=begin();if(!op)return;
  publish('saving');
  let message;
  try{
   const r=await transport.mutate(command,op.s.csrfToken,op.a.signal);
   if(!valid(op))return;
   message=r?.status==='conflict'?'Library changed. Review the refreshed collection before trying again.':r?.status==='limit'?'Saved-video limit reached.':r?.status==='updated'||r?.status==='unchanged'?'Library refreshed.':'Update outcome unknown. Review the refreshed collection before trying again.';
  }catch{if(!valid(op))return;message='Update outcome unknown. Review the refreshed collection before trying again.'}
  if(!valid(op))return;
  active=null;await refresh(message);
 }
 function suspend(){abort();sync();publish(generation?'idle':'signed-out')}
 function connect(){if(connected)throw Error('already-connected');connected=true;sync();const off=session.subscribe(()=>{if(sync()&&generation)void refresh()});if(generation)void refresh();return()=>{connected=false;off();abort();publish(generation?'idle':'signed-out')}}
 return Object.freeze({getSnapshot:()=>state,subscribe(f){listeners.add(f);return()=>listeners.delete(f)},connect,refresh,mutate,suspend});
}
