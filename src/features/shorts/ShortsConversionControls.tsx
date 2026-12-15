import React,{useEffect,useRef,useState} from 'react';
import type {ShortsItem,ShortsAssociation} from './shortsFeedController.mjs';
type VisitSelection=Pick<ShortsAssociation,'type'|'publicRef'>;
type Share=Readonly<{shortId:string;canonicalUrl:string;whatsappUrl:string;shareUrl?:string}>;
export interface ShortsConversionControlsProps {
 item:ShortsItem;
 prepareShare:(shortId:string,signal:AbortSignal)=>Promise<unknown>;
 onVisitIntent?:(intent:{shortId:string;association:VisitSelection;contactConsent:true;requestKey:string})=>void;
 createRequestKey:()=>string;
}
export function ShortsConversionControls({item,prepareShare,onVisitIntent,createRequestKey}:ShortsConversionControlsProps){
 const [share,setShare]=useState<Share|null>(null),[status,setStatus]=useState(''),[consent,setConsent]=useState(false);
 const [selection,setSelection]=useState('');const current=useRef<AbortController|null>(null);const visitSent=useRef(false);
 const candidates=item.associations.filter(a=>a.type==='property'||a.type==='project');
 const clear=()=>{visitSent.current=false;current.current?.abort();current.current=null;setShare(null);setStatus('');setConsent(false);setSelection('')};
 useEffect(()=>{clear();const onHide=()=>{if(document.visibilityState!=='visible')clear()};document.addEventListener('visibilitychange',onHide);return()=>{current.current?.abort();document.removeEventListener('visibilitychange',onHide)}},[item.shortId,prepareShare]);
 async function shareAction(){
  current.current?.abort();const a=new AbortController();current.current=a;setShare(null);setStatus('Checking availability…');
  try{
   const raw=await prepareShare(item.shortId,a.signal) as Share|null;
   if(current.current!==a||a.signal.aborted)return;
   const canonical='https://www.theleasingcompany.in/shorts/'+item.shortId;
   const url=raw?.shareUrl??canonical;
   const valid=url===canonical||(url.startsWith(canonical+'?via=')&&/^[A-Za-z0-9_-]{1,2048}$/.test(url.slice((canonical+'?via=').length)));
   const expected='https://wa.me/?text='+encodeURIComponent('Explore this commercial property video on The Leasing Company (TLC): '+url);
   if(!raw||raw.shortId!==item.shortId||raw.canonicalUrl!==canonical||!valid||raw.whatsappUrl!==expected)throw Error('invalid-share');
   setShare({shortId:item.shortId,canonicalUrl:canonical,whatsappUrl:expected,shareUrl:url});setStatus('Share link prepared.');
  }catch{if(current.current===a&&!a.signal.aborted)setStatus('Share unavailable. Refresh and try again.')}
 }
 const chosen=candidates.find(a=>JSON.stringify([a.type,a.publicRef])===selection);
 const visit=()=>{if(visitSent.current||!chosen||!consent||!onVisitIntent)return;const requestKey=createRequestKey();if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(requestKey))return;visitSent.current=true;try{onVisitIntent({shortId:item.shortId,association:{type:chosen.type,publicRef:chosen.publicRef},contactConsent:true,requestKey});setConsent(false);setStatus('Continue in the site visit form. No booking submitted.')}catch{setConsent(false);setStatus('Unable to open site visit form. Please try again.')}};
 return <section aria-label="Short sharing and visit actions">
  <button type="button" onClick={()=>void shareAction()}>Prepare WhatsApp share</button>
  {share&&share.shortId===item.shortId&&<a href={share.whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={()=>setShare(null)}>Open WhatsApp share</a>}
  {onVisitIntent&&candidates.length>0&&<div><label>Commercial listing<select value={selection} onChange={e=>{visitSent.current=false;setSelection(e.target.value);setConsent(false)}}><option value="">Select property or project</option>{candidates.map((a,i)=><option key={JSON.stringify([a.type,a.publicRef])} value={JSON.stringify([a.type,a.publicRef])}>{a.type==='property'?'Property':'Project'} {i+1}</option>)}</select></label>
  <label><input type="checkbox" checked={consent} onChange={e=>{visitSent.current=false;setConsent(e.target.checked)}}/> I agree TLC may contact me about this site visit.</label>
  <button type="button" disabled={!consent||!chosen} onClick={visit}>Continue to site visit form</button></div>}
  <p role="status" aria-live="polite">{status}</p>
 </section>
}
