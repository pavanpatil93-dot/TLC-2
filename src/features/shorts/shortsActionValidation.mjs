// Pure shared public action DTO allowlist, no network or storage.
export function validateShortsActionResult(raw,request,item){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const canonical=(p,u)=>typeof u==='string'&&!/\s/.test(u)&&({youtube:/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/,instagram:/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,64}\/$/,facebook:/^https:\/\/www\.facebook\.com\/reel\/[0-9]{1,32}\/$/}[p]?.test(u)===true);
 if(!raw||typeof raw!=='object'||!request)return null;
 if(request.action==='playback'){
  if(!canonical(raw.provider,raw.mode==='external-link'?raw.url:raw.fallbackUrl))return null;
  const url=raw.mode==='external-link'?raw.url:raw.fallbackUrl;
  if(item&&(raw.provider!==item.provider||url!==item.sourceUrl))return null;
  if(raw.mode==='external-link')return {mode:'external-link',provider:raw.provider,url};
  if(raw.mode==='consent-gated-youtube-embed'&&raw.provider==='youtube'&&request.consent===true&&raw.embedUrl==='https://www.youtube-nocookie.com/embed/'+url.slice(-11))return {mode:raw.mode,provider:'youtube',embedUrl:raw.embedUrl,fallbackUrl:url};
  return null;
 }
 if(request.action!=='association'||!['property','project','broker','developer'].includes(request.type)||raw.type!==request.type||raw.publicRef!==request.publicRef||!id(raw.publicRef))return null;
 if(item&&!item.associations.some(a=>a.type===raw.type&&a.publicRef===raw.publicRef))return null;
 if(raw.kind==='public-reference'&&['broker','developer'].includes(raw.type))return {kind:raw.kind,type:raw.type,publicRef:raw.publicRef};
 if(raw.kind==='canonical-path'&&['property','project'].includes(raw.type)&&typeof raw.path==='string'){
  const prefix=raw.type==='property'?'/properties/':'/projects/',slug=raw.path.slice(prefix.length);
  if(raw.path.startsWith(prefix)&&id(slug)&&(raw.type!=='property'||slug===slug.toLowerCase()))return {kind:raw.kind,type:raw.type,publicRef:raw.publicRef,path:raw.path};
 }
 return null;
}
