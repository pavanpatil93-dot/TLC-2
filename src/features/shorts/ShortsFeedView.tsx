import {useEffect,useId,useMemo,useRef,useSyncExternalStore} from 'react';
import {createShortsFeedController,type ShortsAssociation,type ShortsCategory,type ShortsLoader} from './shortsFeedController.mjs';
const categories:readonly {value:ShortsCategory|null;label:string}[]=[
 {value:null,label:'All'},{value:'property-tour',label:'Properties'},{value:'project-tour',label:'Projects'},
 {value:'broker-showcase',label:'Brokers'},{value:'developer-launch',label:'Developers'},
 {value:'market-update',label:'Market updates'},{value:'investment-opportunity',label:'Investments'}
];
const providers={youtube:'YouTube',instagram:'Instagram',facebook:'Facebook'} as const;
const associationLabels={property:'Explore property',project:'Explore project',broker:'Explore broker',developer:'Explore developer'} as const;
export interface ShortsFeedProps {loadPage:ShortsLoader;onExplore?:(association:ShortsAssociation)=>void;}
// Keep the injected loader stable. No provider network calls or autoplay on mount.
export function ShortsFeedView({loadPage,onExplore}:ShortsFeedProps){
 const controller=useMemo(()=>createShortsFeedController(loadPage),[loadPage]);
 const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
 const headingId=useId(),listId=useId();
 const cards=useRef(new Map<string,HTMLElement>());
 useEffect(()=>{
   void controller.refresh();
   const refreshOnReturn=()=>{if(document.visibilityState==='visible')void controller.refresh();else controller.cancel()};
   document.addEventListener('visibilitychange',refreshOnReturn);
   // Provisional visible-feed refresh policy; clear and reload rather than
   // retain stale cards. Runtime approval and evidence TTL tuning still needed.
   const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void controller.refresh()},60000);
   return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',refreshOnReturn);controller.cancel()};
 },[controller]);
 const busy=state.status==='loading'||state.status==='loading-more';
 const move=(index:number)=>{const item=state.items[index];if(item)cards.current.get(item.shortId)?.focus()};
 return <section className="tlc-shorts" aria-labelledby={headingId}>
  <header className="tlc-shorts__header">
   <div><p className="tlc-shorts__eyebrow">THE LEASING COMPANY</p><h1 id={headingId}>TLC Shorts</h1><p>Discover commercial spaces, projects and property partners.</p></div>
   <button type="button" onClick={()=>void controller.refresh()} disabled={busy}>Refresh</button>
  </header>
  <nav className="tlc-shorts__filters" aria-label="Filter Shorts by category">
   {categories.map(c=><button key={c.value??'all'} type="button" aria-pressed={state.category===c.value} aria-controls={listId} onClick={()=>void controller.setCategory(c.value)}>{c.label}</button>)}
  </nav>
  <div role="status" aria-live="polite" className="tlc-shorts__status">
   {state.status==='loading'?'Loading Shorts…':state.status==='loading-more'?'Loading more Shorts…':state.status==='ready'?(state.items.length?state.items.length+' Shorts loaded':state.nextCursor?'No eligible Shorts on this page. Continue exploring.':'No Shorts available in this category.') : ''}
  </div>
  {state.status==='error'&&<div role="alert" className="tlc-shorts__notice"><p>{state.error}</p><button type="button" onClick={()=>void controller.refresh()}>Try again</button></div>}
  <div id={listId} className="tlc-shorts__list" role="region" aria-label="Commercial video feed" aria-busy={busy}>
   {state.items.map((item,index)=><article key={item.shortId} ref={node=>{if(node)cards.current.set(item.shortId,node);else cards.current.delete(item.shortId)}} tabIndex={0} aria-label={'Short '+(index+1)+' of '+state.items.length} className="tlc-shorts__card" onKeyDown={event=>{
     if(event.target!==event.currentTarget)return;
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();move(index+(event.key==='ArrowDown'?1:-1))}
   }}>
    <div className="tlc-shorts__poster">
     <span className="tlc-shorts__provider">{providers[item.provider]}</span>
     <div className="tlc-shorts__play" aria-hidden="true">▶</div>
     <p>Video opens on the original platform.</p>
     <a className="tlc-shorts__cta" href={item.playback.url} target="_blank" rel="noopener noreferrer">Watch on {providers[item.provider]} <span className="tlc-shorts__sr">(opens in a new tab)</span></a>
    </div>
    <div className="tlc-shorts__details">
     <h2>{categories.find(c=>c.value===item.category&&c.value!==null)?.label??'Commercial video'}</h2>
     <p>Explore associated commercial listings and profiles.</p>
     {onExplore&&<div className="tlc-shorts__actions">{item.associations.map((a,i)=><button key={a.type+':'+a.publicRef} type="button" onClick={()=>onExplore(a)} aria-label={associationLabels[a.type]+' '+(i+1)}>{associationLabels[a.type]}</button>)}</div>}
     <div className="tlc-shorts__steps"><button type="button" disabled={index===0} onClick={()=>move(index-1)}>Previous short</button><button type="button" disabled={index===state.items.length-1} onClick={()=>move(index+1)}>Next short</button></div>
    </div>
   </article>)}
  </div>
  {state.nextCursor&&<button type="button" className="tlc-shorts__more" disabled={busy} onClick={()=>void controller.loadMore()}>{busy?'Loading…':state.items.length?'Load more Shorts':'Continue exploring'}</button>}
  {state.needsRefresh&&<div className="tlc-shorts__notice"><p>Refresh to continue exploring current videos.</p><button type="button" onClick={()=>void controller.refresh()}>Refresh feed</button></div>}
 </section>
}
