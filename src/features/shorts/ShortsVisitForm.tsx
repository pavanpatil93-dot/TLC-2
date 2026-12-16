import React,{useEffect,useId,useMemo,useSyncExternalStore} from 'react';
import {createShortsVisitController,type VisitSessionSource,type VisitSubmit} from './shortsVisitController.mjs';
import type {ShortsItem} from './shortsFeedController.mjs';
export interface ShortsVisitFormProps {item:ShortsItem;session:VisitSessionSource;submit:VisitSubmit;createRequestKey:()=>string}
// Host must supply stable session source and transport. No auth/store access here.
export function ShortsVisitForm({item,session,submit,createRequestKey}:ShortsVisitFormProps){
 const c=useMemo(()=>createShortsVisitController({session,submit,createRequestKey,shortId:item.shortId,associations:item.associations}),[session,submit,createRequestKey,item.shortId,item.associations]);
 const s=useSyncExternalStore(c.subscribe,c.getSnapshot,c.getSnapshot),title=useId(),description=useId();
 useEffect(()=>{const off=c.connect();const hide=()=>{if(document.visibilityState!=='visible')c.cancel()};document.addEventListener('visibilitychange',hide);return()=>{document.removeEventListener('visibilitychange',hide);off()}},[c]);
 const submitting=s.status==='submitting',editable=s.status==='draft',retry=s.status==='uncertain';
 return <section className="tlc-shorts-visit" aria-labelledby={title}>
 <h2 id={title}>Request a site visit</h2><p id={description}>Submit an enquiry for TLC to contact you. This does not confirm a visit or appointment.</p>
 {s.status==='signed-out'?<p role="status">Sign in to request a site visit.</p>:<form aria-describedby={description} aria-busy={submitting} onSubmit={e=>{e.preventDefault();void c.send()}}>
 <fieldset disabled={!editable}><legend>Commercial listing</legend><label>Select property or project<select value={s.selection?JSON.stringify([s.selection.type,s.selection.publicRef]):''} onChange={e=>{const a=c.choices.find(a=>JSON.stringify([a.type,a.publicRef])===e.target.value);c.select(a?.type??'',a?.publicRef??'')}}><option value="">Choose a listing</option>{c.choices.map((a,i)=><option key={JSON.stringify([a.type,a.publicRef])} value={JSON.stringify([a.type,a.publicRef])}>{a.type==='property'?'Property':'Project'} {i+1}</option>)}</select></label></fieldset>
 {(editable||retry)&&<label><input type="checkbox" checked={s.consent} onChange={e=>c.consent(e.target.checked)}/> I agree TLC may contact me about this site visit.</label>}
 {(editable||retry)&&<button type="submit" disabled={!s.consent||!s.selection}>{retry?'Retry same enquiry':'Submit site visit enquiry'}</button>}
 {submitting&&<button type="button" onClick={c.cancel}>Cancel waiting</button>}
 <div role="status" aria-live="polite">{submitting?'Submitting enquiry…':s.status==='receipt'?'Enquiry receipt received. Appointment not confirmed.':s.status==='uncertain'?'Submission outcome is unknown. Retry the same enquiry after confirming consent.':s.status==='blocked'?'This request is unavailable. Contact TLC before submitting another enquiry.':''}</div>
 {s.receipt&&<p>Receipt reference: <strong>{s.receipt.receiptId}</strong></p>}
 </form>}
 </section>
}
