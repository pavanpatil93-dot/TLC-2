import {parseShortUrl} from './tlcShortsIdentity.mjs';

export function createShortsPublicHttpHandler({feed,reader}){
  // Standalone transport contract: a future DEV1 route may adapt this result.
  // Never register a route or accept a user-supplied repository/reader here.
  if(typeof feed?.getPage!=='function'||typeof reader?.getPublicShort!=='function')throw Error('invalid-shorts-service');
  const headers=Object.freeze({'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','pragma':'no-cache','expires':'0','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow'});
  const result=(status,body,extra={})=>({status,headers:{...headers,...extra},body});
  const invalid=()=>result(400,{error:'invalid-shorts-query'});
  const unavailable=()=>result(503,{error:'shorts-unavailable'});
  const categories=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
  const types=['property','project','broker','developer'];
  const id=x=>typeof x==='string'&&x.length<=128&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(x)&&!/\s/.test(x);
  const cursor=x=>typeof x==='string'&&x.length<=2048&&/^[A-Za-z0-9_-]+$/.test(x)&&!/\s/.test(x);
  const project=(r,includeFeedFields)=>{
    if(!r||!id(r.shortId)||!Array.isArray(r.associations)||r.associations.length<1||r.associations.length>25)throw Error('invalid-public-projection');
    const p=parseShortUrl(r.sourceUrl);
    if(p.status!=='recognized'||p.canonicalUrl!==r.sourceUrl||p.provider!==r.provider)throw Error('invalid-public-projection');
    const seen=new Set(),associations=r.associations.map(a=>{
      if(!a||!types.includes(a.type)||!id(a.publicRef))throw Error('invalid-public-projection');
      const k=JSON.stringify([a.type,a.publicRef]);if(seen.has(k))throw Error('invalid-public-projection');seen.add(k);
      return {type:a.type,publicRef:a.publicRef};
    });
    const base={shortId:r.shortId,provider:p.provider,sourceUrl:p.canonicalUrl,associations};
    if(!includeFeedFields)return base;
    if(r.category!==null&&!categories.includes(r.category))throw Error('invalid-public-projection');
    if(r.playback?.mode!=='external-link'||r.playback.url!==p.canonicalUrl)throw Error('invalid-public-projection');
    return {...base,category:r.category,playback:{mode:'external-link',url:p.canonicalUrl}};
  };
  async function handle({method,target}={}){
    if(method!=='GET')return result(405,{error:'method-not-allowed'},{allow:'GET'});
    // All supported query values are ASCII URL-safe tokens. Reject encoding,
    // absolute URLs, ambiguous duplicates and unknown keys before any DB call.
    if(typeof target!=='string'||target.length>4096||!/^\/[A-Za-z0-9_/?=&-]+$/.test(target)||/\s/.test(target))return invalid();
    const [path,query,...rest]=target.split('?');
    if(rest.length)return invalid();
    const detail=/^\/api\/public\/shorts\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/.exec(path);
    if(path!=='/api/public/shorts'&&!detail)return result(404,{error:'not-found'});
    if(detail){
      if(query!==undefined)return invalid();
      try{
        const r=await reader.getPublicShort(detail[1]);
        if(r===null)return result(404,{error:'not-found'});
        const dto=project(r,false);
        if(dto.shortId!==detail[1])return unavailable();
        return result(200,dto);
      }catch{return unavailable()}
    }
    const q={limit:12,category:null,cursor:null,associationType:null,publicRef:null},seen=new Set();
    if(query!==undefined){
      if(!query)return invalid();
      for(const pair of query.split('&')){
        const parts=pair.split('=');
        if(parts.length!==2)return invalid();
        const [k,v]=parts;
        if(!Object.hasOwn(q,k)||seen.has(k)||!v)return invalid();
        seen.add(k);
        if(k==='limit'){if(!/^(?:[1-9]|1[0-9]|20)$/.test(v))return invalid();q.limit=Number(v)}
        else if(k==='category'){if(!categories.includes(v))return invalid();q.category=v}
        else if(k==='cursor'){if(!cursor(v))return invalid();q.cursor=v}
        else if(k==='associationType'){if(!types.includes(v))return invalid();q.associationType=v}
        else {if(!id(v))return invalid();q.publicRef=v}
      }
    }
    if(q.publicRef!==null&&q.associationType===null)return invalid();
    try{
      const page=await feed.getPage(q);
      if(!page||!Array.isArray(page.items)||page.items.length>q.limit||!(page.nextCursor===null||cursor(page.nextCursor))||(page.nextCursor!==null&&page.nextCursor===q.cursor))return unavailable();
      const items=[],ids=new Set(),sources=new Set();
      for(const r of page.items){
        const dto=project(r,true);
        if(ids.has(dto.shortId)||sources.has(dto.sourceUrl)||(q.category!==null&&dto.category!==q.category)||(q.associationType!==null&&!dto.associations.some(a=>a.type===q.associationType&&(q.publicRef===null||a.publicRef===q.publicRef))))return unavailable();
        ids.add(dto.shortId);sources.add(dto.sourceUrl);items.push(dto);
      }
      return result(200,{items,nextCursor:page.nextCursor});
    }catch(e){return e?.message==='invalid-feed-query'?invalid():unavailable()}
  }
  return Object.freeze({handle});
}
