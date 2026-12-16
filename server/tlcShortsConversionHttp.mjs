// Standalone transport and transaction-bound session contract. No runtime mount.
export function parseShortsVisitCommand(text){
 // Deliberately narrow wire grammar: ASCII literal keys/IDs, object and true.
 // No escape sequences, arrays, numbers, duplicate keys or prototype keys.
 if(typeof text!=='string'||text.length>4096||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))return null;
 let i=0;
 const ws=()=>{while(i<text.length&&/[ \t\r\n]/.test(text[i]))i++};
 const take=c=>{ws();if(text[i]!==c)throw Error('syntax');i++};
 const str=()=>{ws();const m=/^"([A-Za-z0-9_-]{1,128})"/.exec(text.slice(i));if(!m)throw Error('syntax');i+=m[0].length;return m[1]};
 const obj=(schema)=>{take('{');const out=Object.create(null),seen=new Set();ws();if(text[i]==='}')throw Error('empty');while(true){const k=str();if(!Object.hasOwn(schema,k)||seen.has(k))throw Error('field');seen.add(k);take(':');const kind=schema[k];if(kind==='id')out[k]=str();else if(kind==='true'){ws();if(text.slice(i,i+4)!=='true')throw Error('consent');i+=4;out[k]=true}else out[k]=obj(kind);ws();if(text[i]==='}'){i++;break}take(',')}if(seen.size!==Object.keys(schema).length)throw Error('missing');return out};
 try{const x=obj({shortId:'id',association:{type:'id',publicRef:'id'},requestKey:'id',contactConsent:'true'});ws();const id=v=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v);if(i!==text.length||!id(x.shortId)||!id(x.requestKey)||!id(x.association.publicRef)||!['property','project'].includes(x.association.type))return null;return {shortId:x.shortId,association:{type:x.association.type,publicRef:x.association.publicRef},requestKey:x.requestKey,contactConsent:true}}catch{return null}
}

export function createShortsSessionResolvers({clock=Date.now}={}){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const ver=x=>Number.isSafeInteger(x)&&x>0;
 async function session(tx,c){
  if(!c||!id(c.sessionKey)||!id(c.requesterId)||!ver(c.sessionVersion)||!['cookie','bearer'].includes(c.transport))return null;
  const e=await tx.readEvidence('principal',c.sessionKey),now=clock();
  if(!e||e.kind!=='verified-shorts-session'||e.version!==c.sessionVersion||e.requesterId!==c.requesterId||e.transport!==c.transport||e.status!=='Active'||e.tokenVerified!==true||
   !Number.isSafeInteger(now)||!Number.isSafeInteger(e.expiresAtMs)||now>=e.expiresAtMs||!id(e.requesterEvidenceKey)||!ver(e.requesterVersion)||!ver(e.consentRevision)||
   await tx.assertEvidenceVersions([{kind:'principal',key:c.sessionKey,version:c.sessionVersion}])!==true)return null;
  return e;
 }
 return Object.freeze({
  async resolveRequester(tx,c){const e=await session(tx,c);return e?{requesterId:c.requesterId,evidenceKey:e.requesterEvidenceKey,version:e.requesterVersion,consentRevision:e.consentRevision}:null},
  async resolveReferral(tx,c){const e=await session(tx,c);if(!e)return {status:'invalid'};const r=e.referral;if(r?.status==='none')return {status:'none'};if(r?.status==='verified'&&id(r.brokerId)&&id(r.evidenceKey)&&ver(r.version))return {status:'verified',brokerId:r.brokerId,evidenceKey:r.evidenceKey,version:r.version};return {status:'invalid'}}
 });
}

export function createShortsConversionHttp({authenticate,verifyCsrf,visit,origin='https://www.theleasingcompany.in'}){
 if(typeof authenticate!=='function'||typeof verifyCsrf!=='function'||typeof visit?.submit!=='function'||typeof origin!=='string'||!/^https:\/\/[A-Za-z0-9.-]+$/.test(origin))throw Error('invalid-conversion-http');
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','pragma':'no-cache','expires':'0','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
 const result=(status,body,extra={})=>({status,headers:{...headers,...extra},body});
 const error=(status,code,extra)=>result(status,{error:code},extra);
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const token=x=>typeof x==='string'&&x.length>=16&&x.length<=2048&&/^[A-Za-z0-9_.~-]+$/.test(x)&&!/\s/.test(x);
 async function handle({method,target,headers:h={},body,tooLarge=false,malformed=false}={}){
  if(target!=='/api/shorts/conversion/visit')return error(404,'not-found');
  if(method!=='POST')return error(405,'method-not-allowed',{allow:'POST'});
  if(tooLarge)return error(413,'request-too-large');
  if(malformed||Object.values(h).some(v=>typeof v!=='string')||h['content-encoding']||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type']??''))return error(400,'invalid-request');
  if(typeof body!=='string'||body.length>4096)return error(413,'request-too-large');
  const command=parseShortsVisitCommand(body);if(!command)return error(400,'invalid-request');
  const cookie=h.cookie,auth=h.authorization;
  if(Boolean(cookie)===Boolean(auth))return error(401,'authentication-required');
  let transport,credential;
  if(cookie){if(cookie.length>4096||/[\r\n]/.test(cookie))return error(400,'invalid-request');transport='cookie';credential=cookie;if(h.origin!==origin||(h['sec-fetch-site']!==undefined&&h['sec-fetch-site']!=='same-origin')||!token(h['x-csrf-token']))return error(403,'request-forbidden')}
  else{const m=/^Bearer ([A-Za-z0-9_.~-]{16,2048})$/.exec(auth);if(!m)return error(401,'authentication-required');transport='bearer';credential=m[1];if(h.origin!==undefined||h['sec-fetch-site']!==undefined||h['x-csrf-token']!==undefined)return error(403,'request-forbidden')}
  try{
   const a=await authenticate({transport,credential});
   if(!a||a.transport!==transport||!id(a.sessionKey)||!id(a.requesterId)||!Number.isSafeInteger(a.sessionVersion)||a.sessionVersion<1)return error(401,'authentication-required');
   const context=Object.freeze({transport,sessionKey:a.sessionKey,requesterId:a.requesterId,sessionVersion:a.sessionVersion});
   // Injected middleware verifies CSRF against this exact authenticated session
   // revision. Transaction revalidates that revision; no CSRF secret in DTO.
   if(transport==='cookie'&&await verifyCsrf(context,h['x-csrf-token'])!==true)return error(403,'request-forbidden');
   const r=await visit.submit(command,context);
   if(r===null)return error(409,'visit-not-available');
   if(!r||!id(r.receiptId)||!['accepted','replayed'].includes(r.status))return error(503,'conversion-unavailable');
   return result(r.status==='accepted'?201:200,{receiptId:r.receiptId,status:r.status});
  }catch{return error(503,'conversion-unavailable')}
 }
 return Object.freeze({handle});
}
