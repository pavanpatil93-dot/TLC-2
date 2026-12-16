import {useEffect,useId,useMemo,useState,useSyncExternalStore} from 'react';
import {createLibraryController,type LibraryTransport} from './shortsLibraryController.mjs';
import type {VisitSessionSource} from './shortsVisitController.mjs';
import type {ShortsCategory,ShortsItem} from './shortsFeedController.mjs';
import type {LibraryCommand} from './shortsLibraryContract';
const categories:readonly ShortsCategory[]=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
export function ShortsLibrary({session,transport,candidate,onExplore}:{session:VisitSessionSource;transport:LibraryTransport;candidate?:ShortsItem;onExplore?:(shortId:string)=>void}){
 const c=useMemo(()=>createLibraryController({session,transport}),[session,transport]);
 const s=useSyncExternalStore(c.subscribe,c.getSnapshot,c.getSnapshot),heading=useId();
 const [draft,setDraft]=useState<ShortsCategory[]>([]),[consent,setConsent]=useState(false),[confirm,setConfirm]=useState(false);
 const snapshot=s.snapshot;
 useEffect(()=>{const off=c.connect();const hide=()=>{if(document.visibilityState==='visible')void c.refresh();else c.suspend()};const pagehide=()=>c.suspend();const pageshow=(e:PageTransitionEvent)=>{if(e.persisted)void c.refresh()};document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow);return()=>{off();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow)}},[c]);
 useEffect(()=>{setDraft(snapshot?[...snapshot.preferences.categories]:[]);setConsent(false);setConfirm(false)},[snapshot,c]);
 const send=(command:LibraryCommand)=>{setConfirm(false);setConsent(false);void c.mutate(command)};
 return <section className="tlc-shorts-library" aria-labelledby={heading}><h2 id={heading}>Saved videos</h2>
 <p role="status" aria-live="polite">{s.status==='signed-out'?'Sign in to view your saved videos.':s.status==='loading'?'Loading private library…':s.status==='saving'?'Updating library…':s.message??''}</p>
 {s.status!=='signed-out'&&s.status!=='saving'&&<button type="button" onClick={()=>void c.refresh()} disabled={s.status==='loading'}>Refresh saved videos</button>}
 {snapshot&&s.status==='ready'&&<>
 {candidate&&<button type="button" aria-pressed={snapshot.items.some(i=>i.shortId===candidate.shortId)} onClick={()=>send({action:snapshot.items.some(i=>i.shortId===candidate.shortId)?'remove':'save',shortId:candidate.shortId,expectedRevision:snapshot.revision})}>{snapshot.items.some(i=>i.shortId===candidate.shortId)?'Remove bookmark':'Save video'}</button>}
 {snapshot.items.length===0&&<p>No available saved videos.</p>}
 {snapshot.unavailableCount>0&&<p>{snapshot.unavailableCount} saved videos are currently unavailable.</p>}
 <ul>{snapshot.items.map((item,i)=><li key={item.shortId}><span>{item.category?.replaceAll('-',' ')??'Commercial video'} · {item.provider} · {i+1}</span>{onExplore&&<button type="button" onClick={()=>onExplore(item.shortId)}>Explore saved video {i+1}</button>}<button type="button" onClick={()=>send({action:'remove',shortId:item.shortId,expectedRevision:snapshot.revision})}>Remove saved video {i+1}</button></li>)}</ul>
 <fieldset><legend>Personalization preferences</legend><p>Personalization is {snapshot.preferences.enabled?'enabled':'disabled'}. Select interests explicitly. No viewing history is collected by this feature.</p>
 {categories.map(category=><label key={category}><input type="checkbox" checked={draft.includes(category)} onChange={e=>setDraft(old=>e.target.checked?[...old,category]:old.filter(x=>x!==category))}/>{category.replaceAll('-',' ')}</label>)}
 <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree to use these selected interests for Shorts personalization.</label>
 <button type="button" disabled={!consent} onClick={()=>send({action:'set-preferences',categories:draft,consent:true,expectedRevision:snapshot.revision})}>Save preferences</button>
 <button type="button" onClick={()=>send({action:'disable-personalization',expectedRevision:snapshot.revision})}>Disable personalization</button>
 <button type="button" onClick={()=>send({action:'purge-revoked-preferences',expectedRevision:snapshot.revision})}>Purge revoked preferences</button></fieldset>
 {confirm?<div role="group" aria-label="Confirm library deletion"><p>Delete all saved videos and personalization preferences? This does not delete your TLC account.</p><button type="button" onClick={()=>send({action:'clear-library',expectedRevision:snapshot.revision})}>Confirm clear library</button><button type="button" onClick={()=>setConfirm(false)}>Cancel deletion</button></div>:<button type="button" onClick={()=>setConfirm(true)}>Clear library</button>}
 </>}
 </section>
}
