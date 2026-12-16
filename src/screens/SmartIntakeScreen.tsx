import React,{useEffect,useState,useRef} from 'react';
import {apiRequest,operationalSessionProvider} from '../lib/apiClient';
import {useTlcStore} from '../store/useTlcStore';
type Kind='listing'|'requirement'|'project'|'contact';
type Value=string|number|null;
type Row={kind:Kind;fields:Record<string,Value>;missing:{key:string;question:string}[];evidence:Record<string,{quote?:string|null;verification:string}>;builtUpPsf:number|null};
type Draft={records:Row[];files:{id:string;name:string;size:number}[];status:'draft_only';notice:string};
type Response={draft:Draft;token:string};
const choices:Record<string,string[]>={assetType:['Office','Shop','Showroom','Warehouse','Industrial','Commercial Land'],transaction:['Lease','Resale','Pre-Leased'],furnishing:['Fully Furnished','Semi-Furnished','Warm Shell','Bare Shell','Unfurnished'],contactType:['Owner','Broker','Client','Developer','Other']};
const numbers=new Set(['carpetArea','builtUpArea','minArea','maxArea','rent','salePrice','deposit','minBudget','maxBudget','workstations','cabins','conferenceRooms']);
const names:Record<string,string>={project:'Project / building',location:'Location',unitNo:'Unit number',assetType:'Property type',transaction:'Transaction',furnishing:'Furnishing',contactType:'Contact type',contactName:'Contact name',contactPhone:'Mobile number',carpetArea:'Carpet area (sq.ft.)',builtUpArea:'Built-up area (sq.ft.)',minArea:'Minimum area (sq.ft.)',maxArea:'Maximum area (sq.ft.)',rent:'Monthly rent (₹)',salePrice:'Sale price (₹)',deposit:'Deposit (₹)',minBudget:'Minimum budget (₹)',maxBudget:'Maximum budget (₹)',reraNumber:'RERA number',developer:'Developer',floor:'Floor',parking:'Parking',possession:'Possession',notes:'Notes',workstations:'Workstations',cabins:'Cabins',conferenceRooms:'Conference rooms'};
const input='w-full min-w-0 min-h-11 rounded-lg border border-[#B4B0A8] dark:border-[#555] bg-white dark:bg-[#202629] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#A57E38]';
const primary='w-full min-h-12 rounded-xl bg-[#C9A45C] text-[#171717] font-semibold px-4 py-3 disabled:opacity-50';
const readFile=(file:File,id:string)=>new Promise<{id:string;name:string;mime:string;base64:string}>((resolve,reject)=>{
 const reader=new FileReader();reader.onerror=()=>reject(Error('Unable to read file'));reader.onload=()=>{const result=String(reader.result);resolve({id,name:file.name,mime:file.type,base64:result.slice(result.indexOf(',')+1)});};reader.readAsDataURL(file);
});
export function SmartIntakeScreen(){
 const {openAuthModal}=useTlcStore();
 const [session,setSession]=useState(()=>operationalSessionProvider.getSession());
 useEffect(()=>operationalSessionProvider.subscribe(()=>setSession(operationalSessionProvider.getSession())),[]);
 if(!session)return <main className="max-w-xl mx-auto p-5"><h1 className="text-2xl font-bold">Smart Intake</h1><p className="my-4">Sign in to securely review commercial property details or requirements.</p><button className={primary} onClick={()=>openAuthModal('signin')}>Sign in to continue</button></main>;
 if(session.status!=='Active'||session.division==='Residential'||['Read Only','Read-Only','Residential Manager'].includes(session.role))return <main className="p-5"><h1 className="text-xl font-semibold">Smart Intake</h1><p>This account is not eligible for commercial intake.</p></main>;
 return <IntakeWorkspace key={session.accountId+':'+session.role} account={session.accountId} role={session.role}/>;
}
function IntakeWorkspace({account,role}:{account:string;role:string}){
 const allowed:Kind[]=role==='Registered Client'?['requirement']:role==='Property Owner'?['listing','requirement']:role==='Developer'?['project','listing']:['listing','requirement','project','contact'];
 const [kind,setKind]=useState<Kind>(allowed[0]);
 const [text,setText]=useState(''),[files,setFiles]=useState<File[]>([]),[draft,setDraft]=useState<Draft|null>(null),[token,setToken]=useState(''),[edits,setEdits]=useState<Record<string,Value>[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [recoverable,setRecoverable]=useState(()=>{try{return sessionStorage.getItem('tlc:intake:v1:'+account)||'';}catch{return '';}});
 const key='tlc:intake:v1:'+account;
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 function accept(data:Response){
  if(!mounted.current)return;
  setDraft(data.draft);setToken(data.token);setEdits(data.draft.records.map(()=>({})));setRecoverable(data.token);
  try{sessionStorage.setItem(key,data.token);}catch{setMessage('Review ready, but browser draft storage is unavailable.');}
 }
 async function request(action:string,body:unknown){
  setBusy(true);setMessage('');
  try{
   const result=await apiRequest<Response>('/api/intake/'+action,{method:'POST',body:JSON.stringify(body)});
   if(!mounted.current)return;
   if(!result.ok||!result.data?.draft||!result.data.token){setMessage(result.message||'Unable to complete this action. Try again.');return;}
   accept(result.data);if(action==='review')setMessage('Review saved as an encrypted draft only. Nothing has been uploaded to TLC inventory.');
  }catch{if(mounted.current)setMessage('Unable to complete this action. Try again.');}finally{if(mounted.current)setBusy(false);}
 }
 function addFiles(incoming:File[]){
  const next=[...files,...incoming];
  if(next.length>8||next.reduce((n,f)=>n+f.size,0)>2000000){setMessage('Choose at most 8 files, 2 MB combined.');return;}
  if(next.some(f=>!['image/jpeg','image/png','image/webp','application/pdf','audio/mpeg','audio/wav','audio/ogg','audio/mp4'].includes(f.type))){setMessage('Unsupported attachment type.');return;}
  setFiles(next);setMessage('');
 }
 async function analyze(){
  setBusy(true);setMessage('');
  try{const payload=await Promise.all(files.map((f,i)=>readFile(f,'file-'+i)));if(mounted.current)await request('parse',{kind,text,files:payload});}
  catch{if(mounted.current){setMessage('An attachment could not be read.');setBusy(false);}}
 }
 function clear(){setDraft(null);setToken('');setEdits([]);setText('');setFiles([]);setRecoverable('');setMessage('');try{sessionStorage.removeItem(key);}catch{}}
 const field=(row:Row,i:number,k:string,question?:string)=>{
  const value=Object.hasOwn(edits[i]||{},k)?edits[i][k]:row.fields[k];
  const id='intake-'+i+'-'+k;
  const change=(s:string)=>setEdits(old=>old.map((p,j)=>j===i?{...p,[k]:s===''?null:numbers.has(k)?Number(s):s}:p));
  return <div key={k} className="min-w-0"><label htmlFor={id} className="block text-sm font-medium mb-1">{question||names[k]||k}</label>{choices[k]?<select id={id} className={input} value={value??''} onChange={e=>change(e.target.value)}><option value="">Choose…</option>{choices[k].map(v=><option key={v}>{v}</option>)}</select>:<input id={id} className={input} type={numbers.has(k)?'number':k==='contactPhone'?'tel':'text'} min={numbers.has(k)?0:undefined} step={numbers.has(k)?'any':undefined} value={value??''} onChange={e=>change(e.target.value)}/>}
  {row.evidence[k]?.quote&&!Object.hasOwn(edits[i]||{},k)&&<p className="mt-1 text-xs break-words opacity-70">Source: {row.evidence[k].quote}</p>}</div>;
 };
 return <main className="max-w-2xl mx-auto w-full min-w-0 px-4 py-6 pb-24 space-y-5">
 <header><p className="text-xs font-semibold tracking-widest uppercase text-[#A57E38]">The Leasing Company · Commercial</p><h1 className="text-2xl sm:text-3xl font-bold mt-2">Smart Intake</h1><p className="mt-2 text-sm opacity-80">Add your details, then review only what is missing. Private text is processed by TLC, not external AI.</p><p className="mt-3 text-sm font-medium">{draft?'02 · Review details':'01 · Add details'}</p></header>
 {message&&<p role="status" className="rounded-lg border p-3 text-sm break-words">{message}</p>}
 {!draft?<section className="space-y-4">
 {recoverable&&<div className="flex flex-wrap gap-2"><button disabled={busy} className="border rounded-lg min-h-11 px-3" onClick={()=>request('recover',{token:recoverable})}>Recover saved draft</button><button disabled={busy} className="underline px-3 min-h-11" onClick={clear}>Discard draft</button></div>}
 <label className="block text-sm font-medium">What are you submitting?<select className={input+' mt-1'} value={kind} onChange={e=>setKind(e.target.value as Kind)}>{allowed.map(k=><option key={k} value={k}>{({listing:'Property listing',requirement:'Client requirement',project:'Project brochure',contact:'Contact record'})[k]}</option>)}</select></label>
 <label className="block text-sm font-medium">Paste WhatsApp details or a note<textarea rows={6} maxLength={12000} className={input+' mt-1'} value={text} onChange={e=>setText(e.target.value)} placeholder="Office for lease; project: Example; rent 55k; carpet 476"/></label>
 <div className="rounded-xl border border-dashed p-4" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)addFiles(Array.from(e.dataTransfer.files));}}>
 <label className="block font-medium text-sm">Attach photographs, PDFs or audio<input className="block w-full mt-2 text-sm" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,audio/mpeg,audio/wav,audio/ogg,audio/mp4" disabled={busy} onChange={e=>{addFiles(Array.from(e.target.files||[]));e.target.value='';}}/></label>
 <p className="text-xs mt-2 opacity-80">Up to 8 files / 2 MB combined. Format validation only in this version; media extraction and storage are not connected.</p>
 {files.map((f,i)=><div key={i} className="flex items-center gap-2 mt-2"><span className="flex-1 min-w-0 break-all text-xs">{f.name}</span><button disabled={busy} className="min-h-11 px-2 underline text-sm" onClick={()=>setFiles(old=>old.filter((_,j)=>j!==i))}>Remove</button></div>)}</div>
 <button disabled={busy||(!text.trim()&&!files.length)} className={primary} onClick={analyze}>{busy?'Checking details…':'Extract & review details'}</button>
 </section>:<section className="space-y-4"><p className="text-sm">{draft.notice}</p>
 {draft.files.length>0&&<p className="text-sm">Validated attachments: {draft.files.map(f=>f.name).join(', ')}. Original files are not retained.</p>}
 {draft.records.map((row,i)=><article key={i} className="border rounded-xl p-4 space-y-4"><h2 className="font-semibold capitalize">{row.kind} · {i+1}</h2>
 {row.missing.length>0&&<div className="border border-[#C9A45C] rounded-xl p-3 space-y-3"><h3 className="font-semibold">{row.missing.length} details need confirmation</h3>{row.missing.map(q=>field(row,i,q.key,q.question))}</div>}
 <details><summary className="cursor-pointer font-medium py-2">Review or edit all remaining fields</summary><div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">{Object.keys(row.fields).filter(k=>!row.missing.some(q=>q.key===k)).map(k=>field(row,i,k))}</div></details>
 {row.builtUpPsf!==null&&<p className="text-sm">Built-up PSF: ₹{row.builtUpPsf.toLocaleString('en-IN')}</p>}</article>)}
 <button disabled={busy} className={primary} onClick={()=>request('review',{token,edits})}>{busy?'Validating…':'Save review draft'}</button>
 <p className="text-xs opacity-80">Draft only. Publication and Master Sheet, Drive and Supabase submission remain disabled.</p>
 <button disabled={busy} className="min-h-11 underline" onClick={clear}>Discard and start again</button></section>}
 </main>;
}
