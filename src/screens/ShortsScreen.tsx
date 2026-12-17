import React, {useEffect,useState} from 'react';
import {ShortsFeed} from '../features/shorts/ShortsFeed';
import {createShortsHttpLoader} from '../features/shorts/shortsHttpLoader';
import {createShortsActionLoader} from '../features/shorts/shortsActionLoader';
import type {AssociationResult} from '../features/shorts/shortsActionController.mjs';
import {apiRequest} from '../lib/apiClient';
import {useTlcStore} from '../store/useTlcStore';
import {UserRole} from '../types/tlc';

const loadPage=createShortsHttpLoader();
const loadAction=createShortsActionLoader();
const validId=(id:string)=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id);
export function ShortsScreen(){
 const {activeAccount,isStaffSession,portalView,openPropertyPage,openProjectPage,setRoute}=useTlcStore();
 const [available,setAvailable]=useState<boolean|null>(null);
 const [notice,setNotice]=useState('');
 const [id,setId]=useState('');
 const [version,setVersion]=useState('');
 const [action,setAction]=useState<'approve'|'reject'|'publish'|'withdraw'>('approve');
 const [busy,setBusy]=useState(false);
 const staff=isStaffSession&&portalView==='admin'&&activeAccount.status==='Active'&&[UserRole.ADMIN,UserRole.SUPER_ADMIN].includes(activeAccount.role);
 useEffect(()=>{
  let current=true;const controller=new AbortController();
  void fetch('/api/public/shorts/status',{signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error'}).then(async r=>r.ok&&r.headers.get('content-type')?.includes('application/json')?(await r.json()).available===true:false).then(value=>{if(current)setAvailable(value)}).catch(()=>{if(current)setAvailable(false)});
  return()=>{current=false;controller.abort()};
 },[]);
 const navigate=(result:AssociationResult)=>{
  if(result.kind!=='canonical-path'){setNotice('This partner profile is not available in the public directory.');return;}
  const slug=result.path.split('/').pop()||'';
  if(!validId(slug))return;
  if(result.type==='property')openPropertyPage(slug);
  else if(result.type==='project')openProjectPage(slug);
 };
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();
  const expectedVersion=Number(version);
  if(!staff||!available||busy||!validId(id)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)return;
  setBusy(true);setNotice('');
  try{
   const result=await apiRequest<{ok:boolean}>('/api/admin/shorts/moderate',{method:'POST',body:JSON.stringify({id,action,expectedVersion})});
   setNotice(result.ok&&result.data?.ok?'Moderation change confirmed. Refresh the feed to see current eligibility.':'Change not confirmed. Review the current version and evidence before retrying.');
  }catch{setNotice('Change not confirmed. Review the current record before retrying.');}finally{setBusy(false);}
 };
 return <div className="space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <button type="button" className="min-h-11 rounded-lg border px-3 text-xs font-semibold" onClick={()=>setRoute('explore')}>Explore commercial properties</button>
   <a className="min-h-11 inline-flex items-center rounded-lg border px-3 text-xs font-semibold" href={'https://wa.me/919766880099?text='+encodeURIComponent('Hi TLC, I would like help finding a commercial property.')} target="_blank" rel="noopener noreferrer">WhatsApp TLC</a>
  </div>
  {available===true?<ShortsFeed loadPage={loadPage} loadAction={loadAction} onNavigate={navigate}/>:<section className="rounded-xl border bg-white dark:bg-[#171C20] p-4">
    <h1 className="text-xl font-bold">TLC Shorts</h1>
    <p role="status" className="mt-2 text-sm">{available===null?'Checking video availability…':'Video publication is not available yet. Explore verified commercial properties instead.'}</p>
  </section>}
  {staff&&<section className="rounded-xl border bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3">
   <h2 className="font-semibold">Video moderation</h2>
   <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Approve, reject, publish or withdraw only against a current reviewed record. The server checks rights, eligibility, version and reviewer authority. No self-approval.</p>
   {available!==true?<p role="status" className="text-sm">Moderation is unavailable until the durable video and evidence service is configured.</p>:<form onSubmit={submit} className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs">Reviewed video ID<input required value={id} onChange={e=>setId(e.target.value)} className="block w-full min-h-11 rounded-lg border px-3 text-base" /></label>
    <label className="text-xs">Current record version<input required type="number" min="1" step="1" value={version} onChange={e=>setVersion(e.target.value)} className="block w-full min-h-11 rounded-lg border px-3 text-base" /></label>
    <label className="text-xs">Moderation action<select value={action} onChange={e=>setAction(e.target.value as typeof action)} className="block w-full min-h-11 rounded-lg border px-3 text-base"><option value="approve">Approve</option><option value="reject">Reject</option><option value="publish">Publish</option><option value="withdraw">Withdraw</option></select></label>
    <button disabled={busy||!validId(id)||!Number.isSafeInteger(Number(version))||Number(version)<1} type="submit" className="self-end min-h-11 rounded-lg bg-[#E96932] px-3 font-semibold text-sm disabled:opacity-50">Apply reviewed action</button>
   </form>}
  </section>}
  {notice&&<p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
 </div>
}
