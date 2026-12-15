import {useEffect,useId,useMemo,useRef,useSyncExternalStore} from 'react';
import {type ActionLoader,type AssociationResult} from './shortsActionController.mjs';
import {ShortsPlayerAttempt,type ShortsPlayerRenderer} from './ShortsPlayerAttempt';
import {createCoordinatedShortsActions,documentShortsPlaybackCoordinator} from './shortsPlaybackCoordinator.mjs';
import {createShortsFeedController,type ShortsAssociation,type ShortsCategory,type ShortsLoader} from './shortsFeedController.mjs';
const categories:readonly {value:ShortsCategory|null;label:string}[]=[
 {value:null,label:'All'},{value:'property-tour',label:'Properties'},{value:'project-tour',label:'Projects'},
 {value:'broker-showcase',label:'Brokers'},{value:'developer-launch',label:'Developers'},
 {value:'market-update',label:'Market updates'},{value:'investment-opportunity',label:'Investments'}
];
const providers={youtube:'YouTube',instagram:'Instagram',facebook:'Facebook'} as const;
const associationLabels={property:'Explore property',project:'Explore project',broker:'Explore broker',developer:'Explore developer'} as const;
export interface ShortsFeedProps {loadPage:ShortsLoader;loadAction?:ActionLoader;onNavigate?:(result:AssociationResult)=>void;renderPlayer?:ShortsPlayerRenderer;playerTimeoutMs?:number;}
const unavailable:ActionLoader=async()=>{throw Error('action-unavailable')};
// Keep the injected loader stable. No provider network calls or autoplay on mount.
export function ShortsFeedView({loadPage,loadAction,onNavigate,renderPlayer,playerTimeoutMs}:ShortsFeedProps){
 const controller=useMemo(()=>createShortsFeedController(loadPage),[loadPage]);
 const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
 const actions=useMemo(()=>createCoordinatedShortsActions(loadAction??unavailable,documentShortsPlaybackCoordinator),[loadAction]);
 const action=useSyncExternalStore(actions.subscribe,actions.getSnapshot,actions.getSnapshot);
 const headingId=useId(),listId=useId();
 const cards=useRef(new Map<string,HTMLElement>());
 useEffect(()=>{
   actions.close();void controller.refresh();
   const refreshOnReturn=()=>{actions.close();if(document.visibilityState==='visible')void controller.refresh();else controller.cancel()};
   document.addEventListener('visibilitychange',refreshOnReturn);
   const pageHide=()=>{actions.close();controller.cancel()};
   const pageShow=(event:PageTransitionEvent)=>{if(event.persisted){actions.close();void controller.refresh()}};
   window.addEventListener('pagehide',pageHide);window.addEventListener('pageshow',pageShow);
   // Provisional visible-feed refresh policy; clear and reload rather than
   // retain stale cards. Runtime approval and evidence TTL tuning still needed.
   const timer=window.setInterval(()=>{if(document.visibilityState==='visible'){actions.close();void controller.refresh()}},60000);
   return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',refreshOnReturn);window.removeEventListener('pagehide',pageHide);window.removeEventListener('pageshow',pageShow);actions.close();controller.cancel()};
 },[controller,actions]);
 const busy=state.status==='loading'||state.status==='loading-more';
 const move=(index:number)=>{const item=state.items[index];if(item){actions.close();cards.current.get(item.shortId)?.focus()}};
 useEffect(()=>{
   if(!action.shortId)return;
   const node=cards.current.get(action.shortId);
   if(!node){actions.close();return}
   const viewport=node.closest('.tlc-shorts__list');
   // Scroll fallback also handles delayed or unavailable observer delivery.
   // Check the card against both the clipped feed and the window.
   const checkVisibility=()=>{
     if(actions.getSnapshot().shortId!==action.shortId)return;
     const a=node.getBoundingClientRect(),v=viewport?.getBoundingClientRect();
     const top=Math.max(0,v?.top??0),bottom=Math.min(window.innerHeight,v?.bottom??window.innerHeight);
     const left=Math.max(0,v?.left??0),right=Math.min(window.innerWidth,v?.right??window.innerWidth);
     if(a.bottom<=top||a.top>=bottom||a.right<=left||a.left>=right||bottom<=top||right<=left)actions.close();
   };
   const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{if(entries.some(e=>!e.isIntersecting)&&actions.getSnapshot().shortId===action.shortId)actions.close()});
   observer?.observe(node);
   viewport?.addEventListener('scroll',checkVisibility,{passive:true});
   window.addEventListener('scroll',checkVisibility,{passive:true,capture:true});
   window.addEventListener('resize',checkVisibility,{passive:true});
   return()=>{observer?.disconnect();viewport?.removeEventListener('scroll',checkVisibility);window.removeEventListener('scroll',checkVisibility,true);window.removeEventListener('resize',checkVisibility)};
 },[action.shortId,actions,state.items]);
 const closeAndFocus=(shortId:string)=>{actions.close();cards.current.get(shortId)?.querySelector<HTMLButtonElement>('[data-shorts-prepare]')?.focus()};
 const refresh=()=>{actions.close();void controller.refresh()};
 const explore=async(item:typeof state.items[number],a:ShortsAssociation)=>{
   const r=await actions.run(item,{action:'association',type:a.type,publicRef:a.publicRef});
   if(r&&'kind' in r&&actions.getSnapshot().result===r){onNavigate?.(r);actions.close()}
 };
 return <section className="tlc-shorts" aria-labelledby={headingId} onKeyDown={event=>{if(event.key==='Escape'&&action.shortId){event.preventDefault();closeAndFocus(action.shortId)}}}>
  <header className="tlc-shorts__header">
   <div><p className="tlc-shorts__eyebrow">THE LEASING COMPANY</p><h1 id={headingId}>TLC Shorts</h1><p>Discover commercial spaces, projects and property partners.</p></div>
   <button type="button" onClick={refresh} disabled={busy}>Refresh</button>
  </header>
  <nav className="tlc-shorts__filters" aria-label="Filter Shorts by category">
   {categories.map(c=><button key={c.value??'all'} type="button" aria-pressed={state.category===c.value} aria-controls={listId} onClick={()=>{actions.close();void controller.setCategory(c.value)}}>{c.label}</button>)}
  </nav>
  <div role="status" aria-live="polite" className="tlc-shorts__status">
   {state.status==='loading'?'Loading Shorts…':state.status==='loading-more'?'Loading more Shorts…':state.status==='ready'?(state.items.length?state.items.length+' Shorts loaded':state.nextCursor?'No eligible Shorts on this page. Continue exploring.':'No Shorts available in this category.') : ''}
  </div>
  {state.status==='error'&&<div role="alert" className="tlc-shorts__notice"><p>{state.error}</p><button type="button" onClick={refresh}>Try again</button></div>}
  <div id={listId} className="tlc-shorts__list" role="region" aria-label="Commercial video feed" aria-busy={busy}>
   {state.items.map((item,index)=><article key={item.shortId} ref={node=>{if(node)cards.current.set(item.shortId,node);else cards.current.delete(item.shortId)}} tabIndex={0} aria-label={'Short '+(index+1)+' of '+state.items.length} className="tlc-shorts__card" onKeyDown={event=>{
     if(event.target!==event.currentTarget)return;
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();move(index+(event.key==='ArrowDown'?1:-1))}
   }}>
    <div className="tlc-shorts__poster">
     <span className="tlc-shorts__provider">{providers[item.provider]}</span>
     <div className="tlc-shorts__play" aria-hidden="true">▶</div>
     {!loadAction?<p>Playback is not connected yet.</p>:<>
      <p>Check current availability before opening video.</p>
      <button type="button" data-shorts-prepare onClick={()=>void actions.run(item,{action:'playback',consent:false})}>Prepare original video</button>
      {item.provider==='youtube'&&<><p className="tlc-shorts__consent">Allowing the player connects to YouTube. You can stop it at any time or use the original link.</p><button type="button" onClick={()=>void actions.run(item,{action:'playback',consent:true})}>Allow YouTube player</button></>}
      {action.shortId===item.shortId&&<div className="tlc-shorts__player" role="region" aria-label="Video playback">
       {action.status==='loading'&&<p role="status">Checking availability…</p>}
       {action.status==='error'&&<p role="alert">Video or link is unavailable. Refresh and try again.</p>}
       {action.result&&'mode' in action.result&&action.result.mode==='external-link'&&<a className="tlc-shorts__cta" href={action.result.url} target="_blank" rel="noopener noreferrer" onClick={()=>actions.close()}>Watch on {providers[item.provider]} <span className="tlc-shorts__sr">(opens in a new tab)</span></a>}
       {action.result&&'mode' in action.result&&action.result.mode==='consent-gated-youtube-embed'&&<>
        <ShortsPlayerAttempt descriptor={action.result} renderPlayer={renderPlayer} timeoutMs={playerTimeoutMs} onRetry={()=>void actions.run(item,{action:'playback',consent:true})} onFallback={()=>void actions.run(item,{action:'playback',consent:false})}/>
       </>}
       <button type="button" onClick={()=>closeAndFocus(item.shortId)}>Close playback</button>
      </div>}
     </>}
    </div>
    <div className="tlc-shorts__details">
     <h2>{categories.find(c=>c.value===item.category&&c.value!==null)?.label??'Commercial video'}</h2>
     <p>Explore associated commercial listings and profiles.</p>
     {loadAction&&onNavigate&&<div className="tlc-shorts__actions">{item.associations.map((a,i)=><button key={a.type+':'+a.publicRef} type="button" onClick={()=>void explore(item,a)} aria-label={associationLabels[a.type]+' '+(i+1)}>{associationLabels[a.type]}</button>)}</div>}
     <div className="tlc-shorts__steps"><button type="button" disabled={index===0} onClick={()=>move(index-1)}>Previous short</button><button type="button" disabled={index===state.items.length-1} onClick={()=>move(index+1)}>Next short</button></div>
    </div>
   </article>)}
  </div>
  {state.nextCursor&&<button type="button" className="tlc-shorts__more" disabled={busy} onClick={()=>void controller.loadMore()}>{busy?'Loading…':state.items.length?'Load more Shorts':'Continue exploring'}</button>}
  {state.needsRefresh&&<div className="tlc-shorts__notice"><p>Refresh to continue exploring current videos.</p><button type="button" onClick={refresh}>Refresh feed</button></div>}
 </section>
}
