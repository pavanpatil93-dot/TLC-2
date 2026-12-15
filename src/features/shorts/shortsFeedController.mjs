// TLC Shorts P2 client-only controller; injected loader, no endpoint or persistent storage.
export function createShortsFeedController(loadPage){
  if(typeof loadPage!=='function')throw Error('invalid-feed-loader');
  const categories=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
  const types=['property','project','broker','developer'];
  const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const cursor=x=>typeof x==='string'&&x.length<=2048&&/^[A-Za-z0-9_-]+$/.test(x);
  const canonical=(provider,url)=>{
    if(typeof url!=='string'||url.length>512||/\s/.test(url))return false;
    const patterns={youtube:/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/,instagram:/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,64}\/$/,facebook:/^https:\/\/www\.facebook\.com\/reel\/[0-9]{1,32}\/$/};
    return Object.hasOwn(patterns,provider)&&patterns[provider].test(url);
  };
  const normalize=(raw,category)=>{
    if(!raw||!id(raw.shortId)||!canonical(raw.provider,raw.sourceUrl)||raw.playback?.mode!=='external-link'||raw.playback.url!==raw.sourceUrl||
       (raw.category!==null&&!categories.includes(raw.category))||(category!==null&&raw.category!==category)||
       !Array.isArray(raw.associations)||raw.associations.length<1||raw.associations.length>25)return null;
    const links=[],seen=new Set();
    for(const a of raw.associations){
      if(!a||!types.includes(a.type)||!id(a.publicRef))return null;
      const key=JSON.stringify([a.type,a.publicRef]);if(seen.has(key))return null;seen.add(key);
      links.push(Object.freeze({type:a.type,publicRef:a.publicRef}));
    }
    return Object.freeze({shortId:raw.shortId,provider:raw.provider,sourceUrl:raw.sourceUrl,category:raw.category,associations:Object.freeze(links),playback:Object.freeze({mode:'external-link',url:raw.sourceUrl})});
  };
  let state=Object.freeze({category:null,items:Object.freeze([]),nextCursor:null,status:'idle',error:null,needsRefresh:false});
  const listeners=new Set();let request=0,active=null,used=new Set();
  const update=patch=>{state=Object.freeze({...state,...patch});for(const listener of [...listeners])listener()};
  const cancel=()=>{request++;active?.abort();active=null};
  async function fetchPage(reset,category=state.category){
    if(!reset&&(active||!state.nextCursor||state.needsRefresh||state.status==='error'))return;
    cancel();const seq=request,abort=new AbortController();active=abort;
    const next=reset?null:state.nextCursor;
    if(reset){used=new Set();update({category,items:Object.freeze([]),nextCursor:null,status:'loading',error:null,needsRefresh:false})}
    else update({status:'loading-more',error:null});
    try{
      const page=await loadPage({category,limit:12,cursor:next},abort.signal);
      if(seq!==request||abort.signal.aborted)return;
      if(!page||!Array.isArray(page.items)||page.items.length>12||!(page.nextCursor===null||cursor(page.nextCursor)))throw Error('invalid-page');
      if(page.nextCursor!==null&&(page.nextCursor===next||used.has(page.nextCursor)))throw Error('cursor-loop');
      if(next!==null)used.add(next);
      const items=reset?[]:[...state.items];
      const ids=new Set(items.map(x=>x.shortId)),sources=new Set(items.map(x=>x.sourceUrl));
      for(const raw of page.items){
        const item=normalize(raw,category);
        if(!item)throw Error('invalid-page');
        if(ids.has(item.shortId)||sources.has(item.sourceUrl))continue;
        ids.add(item.shortId);sources.add(item.sourceUrl);items.push(item);
      }
      const bounded=items.length>=240||used.size>=40;
      update({items:Object.freeze(items.slice(0,240)),nextCursor:bounded?null:page.nextCursor,status:'ready',error:null,needsRefresh:items.length>240||(bounded&&page.nextCursor!==null)});
    }catch{
      if(seq!==request||abort.signal.aborted)return;
      update({items:Object.freeze([]),nextCursor:null,status:'error',error:'Unable to load Shorts. Refresh to try again.',needsRefresh:false});
    }finally{if(seq===request)active=null}
  }
  return Object.freeze({
    getSnapshot:()=>state,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)},
    refresh:()=>fetchPage(true),
    setCategory(category){if(category!==null&&!categories.includes(category))throw Error('invalid-category');return fetchPage(true,category)},
    loadMore:()=>fetchPage(false),
    cancel(){cancel();used=new Set();update({items:Object.freeze([]),nextCursor:null,status:'idle',error:null,needsRefresh:false})}
  });
}
