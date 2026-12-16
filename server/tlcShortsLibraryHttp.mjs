// Isolated private library transport. No runtime registration or new auth authority.
export function parseLibraryCommand(text){
 if(typeof text!=='string'||text.length>4096||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))return null;
 const allowed=['action','expectedRevision','shortId','categories','consent'];
 const cats=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 let i=0;const ws=()=>{while(i<text.length&&/[ \t\r\n]/.test(text[i]))i++};
 const take=c=>{ws();if(text[i++]!==c)throw Error('syntax')};
 const str=()=>{ws();const m=/^"([A-Za-z0-9_-]{1,128})"/.exec(text.slice(i));if(!m)throw Error('string');i+=m[0].length;return m[1]};
 try{
  const x=Object.create(null);take('{');
  while(true){
   const k=str();if(!allowed.includes(k)||Object.hasOwn(x,k))return null;take(':');
   if(k==='expectedRevision'){ws();const m=/^(0|[1-9][0-9]{0,15})/.exec(text.slice(i));if(!m)return null;i+=m[0].length;x[k]=Number(m[0]);if(!Number.isSafeInteger(x[k])||x[k]>=Number.MAX_SAFE_INTEGER)return null}
   else if(k==='consent'){ws();if(text.slice(i,i+4)!=='true')return null;i+=4;x[k]=true}
   else if(k==='categories'){take('[');x[k]=[];ws();if(text[i]!==']')while(true){const c=str();if(!cats.includes(c)||x[k].includes(c)||x[k].length>=6)return null;x[k].push(c);ws();if(text[i]===']')break;take(',')}take(']')}
   else x[k]=str();
   ws();if(text[i]==='}'){i++;break}take(',');
  }
  ws();if(i!==text.length)return null;
  const a=x.action,keys=['save','remove'].includes(a)?['action','expectedRevision','shortId']:['clear-saves','clear-library','disable-personalization','purge-revoked-preferences'].includes(a)?['action','expectedRevision']:a==='set-preferences'?['action','expectedRevision','categories','consent']:null;
  if(!keys||keys.length!==Object.keys(x).length||!keys.every(k=>Object.hasOwn(x,k))||(keys.includes('shortId')&&!id(x.shortId)))return null;
  return {...x};
 }catch{return null}
}

export function createLibrarySessionResolver({clock=Date.now}={}){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const ver=x=>Number.isSafeInteger(x)&&x>0;
 return async(tx,c)=>{
  if(!c||!id(c.sessionKey)||!id(c.accountId)||!ver(c.sessionVersion)||!['cookie','bearer'].includes(c.transport))return null;
  const e=await tx.readEvidence('principal',c.sessionKey),now=clock();
  if(!e||e.kind!=='verified-shorts-library-session'||e.version!==c.sessionVersion||e.accountId!==c.accountId||e.transport!==c.transport||e.status!=='Active'||e.tokenVerified!==true||!Number.isSafeInteger(now)||!Number.isSafeInteger(e.expiresAtMs)||now>=e.expiresAtMs||!id(e.accountEvidenceKey)||!ver(e.accountVersion)||await tx.assertEvidenceVersions([{kind:'principal',key:c.sessionKey,version:c.sessionVersion}])!==true)return null;
  return {accountId:c.accountId,evidenceKey:e.accountEvidenceKey,version:e.accountVersion};
 };
}

export function validateLibrarySnapshot(x){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const cats=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
 const revision=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
 if(!x||!revision(x.revision)||!Array.isArray(x.items)||!Number.isInteger(x.unavailableCount)||x.unavailableCount<0||x.items.length+x.unavailableCount>100)return null;
 const p=x.preferences;if(!p||typeof p.enabled!=='boolean'||!Array.isArray(p.categories)||p.categories.length>6||!p.categories.every(c=>cats.includes(c))||new Set(p.categories).size!==p.categories.length||(!p.enabled&&p.categories.length))return null;
 const items=[],seen=new Set();
 for(const a of x.items){
  if(!a||!id(a.shortId)||seen.has(a.shortId)||typeof a.sourceUrl!=='string'||/\s/.test(a.sourceUrl)||!({youtube:/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/,instagram:/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,64}\/$/,facebook:/^https:\/\/www\.facebook\.com\/reel\/[0-9]{1,32}\/$/}[a.provider]?.test(a.sourceUrl))||!(a.category===null||cats.includes(a.category))||a.playback?.mode!=='external-link'||a.playback.url!==a.sourceUrl||!Array.isArray(a.associations)||a.associations.length<1||a.associations.length>25)return null;
  const associations=[],refs=new Set();for(const r of a.associations){if(!r||!['property','project','broker','developer'].includes(r.type)||!id(r.publicRef))return null;const k=JSON.stringify([r.type,r.publicRef]);if(refs.has(k))return null;refs.add(k);associations.push({type:r.type,publicRef:r.publicRef})}
  seen.add(a.shortId);items.push({shortId:a.shortId,provider:a.provider,sourceUrl:a.sourceUrl,category:a.category,associations,playback:{mode:'external-link',url:a.sourceUrl}});
 }
 return {revision:x.revision,items,unavailableCount:x.unavailableCount,preferences:{enabled:p.enabled,categories:[...p.categories]}};
}

export function createLibraryHttp({authenticate,verifyCsrf,library,origin='https://www.theleasingcompany.in'}){
 if(typeof authenticate!=='function'||typeof verifyCsrf!=='function'||typeof library?.read!=='function'||typeof library?.mutate!=='function'||typeof origin!=='string'||!/^https:\/\/[A-Za-z0-9.-]+$/.test(origin))throw Error('invalid-library-http');
 const base='/api/shorts/account-library',routes={
  [base]:['GET',null],[base+'/commands']:['POST',['save','remove','set-preferences','clear-saves']],
  [base+'/preferences/disable']:['POST',['disable-personalization']],
  [base+'/preferences/purge']:['POST',['purge-revoked-preferences']],
  [base+'/clear']:['POST',['clear-library']]
 };
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','pragma':'no-cache','expires':'0','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','vary':'Cookie, Authorization, Origin'};
 const result=(status,body,extra={})=>({status,headers:{...headers,...extra},body});
 const error=(s,e,extra)=>result(s,{error:e},extra);
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 async function handle({method,target,headers:h={},body='',tooLarge=false,malformed=false}={}){
  if(!Object.hasOwn(routes,target))return error(404,'not-found');
  const [verb,actions]=routes[target];if(method!==verb)return error(405,'method-not-allowed',{allow:verb});
  if(tooLarge||typeof body!=='string'||body.length>4096)return error(413,'request-too-large');
  if(malformed||Object.values(h).some(v=>typeof v!=='string')||h['content-encoding'])return error(400,'invalid-request');
  let command=null;
  if(method==='POST'){if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type']??''))return error(400,'invalid-request');command=parseLibraryCommand(body);if(!command||!actions.includes(command.action))return error(400,'invalid-request')}
  else if(body!=='')return error(400,'invalid-request');
  const cookie=h.cookie,auth=h.authorization;if(Boolean(cookie)===Boolean(auth))return error(401,'authentication-required');
  let transport,credential;
  if(cookie){
   if(cookie.length>4096||/[\r\n]/.test(cookie))return error(400,'invalid-request');
   transport='cookie';credential=cookie;
   // All private reads require bound proof too. GET may omit Origin in browsers.
   if((method==='POST'?h.origin!==origin:h.origin!==undefined&&h.origin!==origin)||(h['sec-fetch-site']!==undefined&&h['sec-fetch-site']!=='same-origin')||typeof h['x-csrf-token']!=='string'||!/^[A-Za-z0-9_.~-]{16,2048}$/.test(h['x-csrf-token'])||/\s/.test(h['x-csrf-token']))return error(403,'request-forbidden');
  }else{
   const m=/^Bearer ([A-Za-z0-9_.~-]{16,2048})$/.exec(auth);if(!m)return error(401,'authentication-required');transport='bearer';credential=m[1];
   if(h.origin!==undefined||h['sec-fetch-site']!==undefined||h['x-csrf-token']!==undefined)return error(403,'request-forbidden');
  }
  try{
   const a=await authenticate({transport,credential});
   if(!a||a.transport!==transport||!id(a.sessionKey)||!id(a.accountId)||!Number.isSafeInteger(a.sessionVersion)||a.sessionVersion<1)return error(401,'authentication-required');
   const context=Object.freeze({transport,sessionKey:a.sessionKey,accountId:a.accountId,sessionVersion:a.sessionVersion});
   if(transport==='cookie'&&await verifyCsrf(context,h['x-csrf-token'])!==true)return error(403,'request-forbidden');
   if(!command){const r=await library.read(context);if(r===null)return error(403,'library-not-available');const dto=validateLibrarySnapshot(r);return dto?result(200,dto):error(503,'library-unavailable')}
   const r=await library.mutate(command,context);
   if(r===null)return error(403,'library-not-available');
   if(!r||!Number.isSafeInteger(r.revision)||r.revision<0||r.revision>=Number.MAX_SAFE_INTEGER||!['updated','unchanged','conflict','limit'].includes(r.status))return error(503,'library-unavailable');
   return result(['conflict','limit'].includes(r.status)?409:200,{status:r.status,revision:r.revision});
  }catch{return error(503,'library-unavailable')}
 }
 return Object.freeze({handle});
}
