import React,{useEffect,useState} from 'react';
import {apiRequest} from '../lib/apiClient';
type AdminData={brochure:{sha256:string;enabled:boolean}|null;counts:{enquiries:number;authorizations:number;pending_deliveries:number}};
export function ProjectBrochureAdmin({projectId}:{projectId:string}){
  const path='/api/admin/projects/'+encodeURIComponent(projectId)+'/brochure';
  const [data,setData]=useState<AdminData|null>(null),[sha,setSha]=useState(''),[source,setSource]=useState(false),[privacy,setPrivacy]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const load=async()=>{const r=await apiRequest<AdminData>(path);setData(r.ok&&r.data?r.data:null);};
  useEffect(()=>{void load();},[path]);
  if(!data)return null;
  const action=async(method:string,body:unknown,suffix='')=>{
    setBusy(true);setMsg('');
    try{const r=await apiRequest<{state?:string}>(path+suffix,{method,body:JSON.stringify(body)});setMsg(r.ok?(r.data?.state||'Saved.'):r.message||'Action not completed.');await load();}
    finally{setBusy(false);}
  };
  const valid=/^[a-f0-9]{64}$/.test(sha);
  return <section aria-label="Brochure administration" className="rounded-xl border border-[#DCD8D0] p-3 space-y-3 min-w-0">
    <h2 className="font-semibold text-sm">Brochure administration</h2>
    <p className="text-xs">Status: {data.brochure?.enabled?'Enabled':data.brochure?'Reviewed — disabled':'No reviewed PDF'}</p>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"><span>Enquiries: {data.counts.enquiries}</span><span>Authorizations: {data.counts.authorizations}</span><span>Pending deliveries: {data.counts.pending_deliveries}</span></div>
    <label className="block text-xs">SHA-256 of pre-uploaded reviewed PDF<input className="block w-full min-w-0 border rounded p-2" value={sha} maxLength={64} onChange={e=>setSha(e.target.value.trim())}/></label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={source} onChange={e=>setSource(e.target.checked)}/>Developer source and rights verified</label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/>All pages and metadata privacy reviewed</label>
    <button className="min-h-11 border rounded px-3 text-xs" disabled={busy||!valid||!source||!privacy} onClick={()=>void action('PUT',{sha256:sha,objectKey:projectId+'/'+sha+'.pdf',sourceVerified:true,visualPrivacyReviewed:true})}>Register reviewed PDF (disabled)</button>
    {data.brochure&&<button className="min-h-11 border rounded px-3 text-xs" disabled={busy} onClick={()=>void action('PATCH',{sha256:data.brochure!.sha256,enabled:!data.brochure!.enabled})}>{data.brochure.enabled?'Disable downloads':'Enable downloads'}</button>}
    <div className="flex flex-wrap gap-2">{['commercial_crm_sheet','admin_email','admin_whatsapp'].map(destination=><button key={destination} className="min-h-11 border rounded px-3 text-xs" disabled={busy} onClick={()=>void action('POST',{destination},'/deliver')}>{destination.replaceAll('_',' ')}</button>)}</div>
    <p className="text-xs" role="status">{msg}</p>
  </section>;
}
