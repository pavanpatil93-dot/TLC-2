import React,{useEffect,useRef,useState} from 'react';
import { Download } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';

export function ProjectBrochureButton({projectId}:{projectId:string}){
  const {isAuthenticated,openAuthModal,authModalOpen}=useTlcStore();
  const [available,setAvailable]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const pending=useRef(false);
  const active=useRef(true);
  const running=useRef(false);
  const path='/api/projects/'+encodeURIComponent(projectId)+'/brochure';
  useEffect(()=>{
    active.current=true;
    setAvailable(false);pending.current=false;
    let current=true;
    void apiRequest<{available:boolean}>(path).then(r=>{if(current)setAvailable(r.ok&&r.data?.available===true);});
    return ()=>{current=false;active.current=false;};
  },[path]);
  const download=async()=>{
    if(running.current)return;
    running.current=true;setBusy(true);setMessage('');
    try{
      const r=await apiRequest<{downloadUrl:string}>(path+'/download',{method:'POST',body:JSON.stringify({contactConsent:true})});
      if(!active.current)return;
      if(!r.ok||!r.data?.downloadUrl){setMessage(r.message||'Unable to prepare brochure. Please retry.');return;}
      const link=document.createElement('a');link.href=r.data.downloadUrl;link.rel='noreferrer noopener';link.referrerPolicy='no-referrer';link.download='';document.body.append(link);link.click();link.remove();
      setMessage('Brochure authorized.');
    }finally{running.current=false;if(active.current)setBusy(false);}
  };
  useEffect(()=>{
    if(pending.current&&isAuthenticated&&!authModalOpen){pending.current=false;void download();}
    else if(pending.current&&!isAuthenticated&&!authModalOpen){pending.current=false;}
  },[isAuthenticated,authModalOpen]);
  if(!available)return null;
  return <div className="flex flex-col gap-1">
    <button type="button" disabled={busy} onClick={()=>{
      if(!isAuthenticated){pending.current=true;openAuthModal('signin');return;}
      void download();
    }} className="inline-flex items-center justify-center gap-2 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"><Download className="w-4 h-4"/>{busy?'Preparing brochure…':'Download brochure'}</button>
    <p className="text-[10px] text-[#646D72] dark:text-[#9AA3A8]">By downloading, you agree that TLC may contact you about this project. No unrelated marketing or partner sharing.</p>
    {message&&<p role="status" className="text-xs">{message}</p>}
  </div>;
}
