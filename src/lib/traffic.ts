import {useEffect} from 'react';
import { getInMemoryAccessToken } from './apiClient';

function attribution(){
  const params = new URLSearchParams(location.search);
  if(params.has('ref')) return 'Broker link';
  const from=(params.get('utm_source') || (document.referrer ? new URL(document.referrer).hostname : '')).toLowerCase();
  if(/whatsapp|wa\.me/.test(from)) return 'WhatsApp';
  if(/google/.test(from)) return 'Google';
  if(/instagram|facebook|linkedin|twitter|^x\.com$/.test(from)) return 'Social';
  return from && from!==location.hostname ? 'Referral' : 'Direct / unknown';
}

let visitor='', source='';
function identify(){
  visitor ||= crypto.randomUUID();
  source ||= attribution();
  try {
    const saved=JSON.parse(localStorage.getItem('tlc.metrics')||'null');
    if(saved?.expires>Date.now() && /^[a-f0-9-]{36}$/.test(saved.id)) visitor=saved.id;
    else localStorage.setItem('tlc.metrics',JSON.stringify({id:visitor,expires:Date.now()+30*86400000}));
    if(!location.search && (!document.referrer || new URL(document.referrer).hostname===location.hostname))
      source=sessionStorage.getItem('tlc.source') || source;
    sessionStorage.setItem('tlc.source',source);
  } catch { /* Storage disabled. Keep this page's random identifier. */ }
}

function excludedTestSession(){
  try {
    if (new URLSearchParams(location.search).get('tlc_test') === '1') sessionStorage.setItem('tlc.test', '1');
    return sessionStorage.getItem('tlc.test') === '1';
  } catch { return new URLSearchParams(location.search).get('tlc_test') === '1'; }
}
export function useTraffic(page:string,staff:boolean,listing='',project=''){
  useEffect(()=>{
    if(staff || !page || navigator.doNotTrack==='1' || Reflect.get(navigator,'globalPrivacyControl') ||
      navigator.webdriver || excludedTestSession() || !window.isSecureContext || !['www.theleasingcompany.in','theleasingcompany.in'].includes(location.hostname)) return;
    try { identify() } catch { return }
    let start=0, viewed=false;
    function send(event:string,seconds=0){
      const token = getInMemoryAccessToken();
      void fetch('/api/traffic',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {})},
        body:JSON.stringify({visitor,source,page,listing,event,seconds})}).catch(()=>{});
    }
    function flush(){
      if(start){
        const elapsed=Math.min(60,Math.floor((performance.now()-start)/1000));
        if(elapsed) send('time',elapsed);
        start=0;
      }
    }
    function visible(){
      flush();
      if(document.visibilityState==='visible'){
        if(!viewed){send('view');viewed=true}
        start=performance.now();
      }
    }
    function click(e:MouseEvent){
      const link=e.target instanceof Element ? e.target.closest('a') : null;
      if(!link || !e.isTrusted) return;
      if(link.protocol==='tel:') send('call');
      if(['wa.me','api.whatsapp.com','web.whatsapp.com'].includes(link.hostname)||link.protocol==='whatsapp:') send('whatsapp');
    }
    const init=setTimeout(visible,0);
    const timer=setInterval(visible,60000);
    document.addEventListener('visibilitychange',visible);
    document.addEventListener('click',click,true);
    window.addEventListener('pagehide',flush);
    return ()=>{
      clearTimeout(init);clearInterval(timer);flush();
      document.removeEventListener('visibilitychange',visible);
      document.removeEventListener('click',click,true);
      window.removeEventListener('pagehide',flush);
    };
  },[page,staff,listing,project]);
}
