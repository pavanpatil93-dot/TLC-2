// Read-only manual release gate. No credentials, mutations, redirects, or payload logging.
import { pathToFileURL } from 'node:url';
export function validateEndpoint(path, status, headers, body) {
  const type=(headers["content-type"]||"").toLowerCase(), cache=headers["cache-control"]||"";
  const fail=reason=>({path,ok:false,reason});
  const pass=extra=>({path,ok:true,...extra});
  if (["/api/admin/users","/api/admin/traffic?days=7","/api/properties/reverification"].includes(path)) {
    return [401,403].includes(status)&&type.includes("application/json")&&/\bno-store\b/i.test(cache)?pass({status}):fail("anonymous access not conclusively denied with no-store JSON");
  }
  if(status!==200)return fail("HTTP "+status);
  if(path==="/")return type.includes("text/html")&&typeof body==="string"&&/<link\b[^>]*\brel=["']manifest["'][^>]*\bhref=["']\/manifest\.webmanifest["']/i.test(body)?pass({status}):fail("manifest link or HTML MIME missing");
  if(path==="/manifest.webmanifest")return type.includes("application/manifest+json")&&/\bno-cache\b|\bno-store\b/i.test(cache)&&body?.display==="standalone"&&body?.scope==="/"&&body?.start_url==="/"&&Array.isArray(body.icons)&&body.icons.some(i=>i?.sizes==="192x192")&&body.icons.some(i=>i?.sizes==="512x512")?pass({status}):fail("invalid PWA manifest or cache header");
  if(path==="/sw.js")return /^(?:application|text)\/(?:javascript|ecmascript)(?:;|$)/i.test(type)&&/\bno-cache\b|\bno-store\b/i.test(cache)&&typeof body==="string"&&body.includes("addEventListener('fetch'")?pass({status}):fail("invalid worker MIME, cache header or body");
  if(path.startsWith("/pwa/"))return /^image\/png(?:;|$)/i.test(type)&&Array.isArray(body)&&[137,80,78,71,13,10,26,10].every((v,i)=>body[i]===v)?pass({status}):fail("invalid PNG response");
  if(!type.includes("application/json")||!/\bno-store\b/i.test(cache)||body?.ok!==true)return fail("invalid inventory JSON or cache header");
  const items=path==="/api/properties/public"?body.items:body.projects;
  if(!Array.isArray(items)||items.length===0||items.length!==body.count)return fail("empty or inconsistent inventory");
  if(items.some(x=>!x||typeof x.id!=="string"||!x.id.trim())||new Set(items.map(x=>x.id)).size!==items.length)return fail("missing or duplicate inventory ID");
  if(path==="/api/properties/public"){
    const keys=["towerName","ownerPhone","brokerName","brokerPhone","unitNumber","remarks","sourceRef","adminFollowUpAt","submittedByName","submittedById","submittedByRole","approvalNote","tenantName","sourceMissingDetectedAt"];
    const mediaKeys=["towerName","uploadedBy","uploadedByRole","approvedBy","sourceAttribution","fileName","checksum"];
    const present=(o,k)=>o[k]!=null&&String(o[k]).trim()!=="";
    if(items.some(p=>p.portfolio!=="Commercial"||p.ownerName!=="TLC Protected Owner"||!["TLC","",undefined].includes(p.verifiedBy)||keys.some(k=>present(p,k))|| (p.mediaItems!=null&&(!Array.isArray(p.mediaItems)||p.mediaItems.some(m=>!m||m.approvalStatus!=="Approved"||m.approvedForPublic!==true||mediaKeys.some(k=>present(m,k)))))))return fail("commercial or private-field projection violation");
  } else if(path==="/api/projects"){
    if(items.some(p=>p.division!=="Commercial" || p.builderPocPhone || p.builderPocName || p.ownerPhone || p.brokerPhone))return fail("noncommercial or unclassified project");
    if(body.centralMediaLibrary!=null && (!Array.isArray(body.centralMediaLibrary) || body.centralMediaLibrary.some(m =>
      !m || m.approvalStatus!=="Approved" || m.approvedForPublic!==true ||
      ["uploadedBy","uploadedByRole","approvedBy","sourceAttribution","fileName","checksum"].some(k=>m[k]))))
      return fail("unapproved or private directory media");
  } else return fail("unrecognized path");
  return pass({status,count:items.length});
}
// Sheet status is checked separately by ID. Never print record contents.
export function validatePublication(items, confirmedCodes) {
  if (!Array.isArray(items) || !items.length) return false;
  return items.every(p => p?.verificationStatus === "Verified" && p.approvalStatus === "Approved" &&
    !p.sourceMissingFromMasterSheet && !!p.propertyCode?.trim() &&
    (!confirmedCodes || confirmedCodes.has(p.propertyCode)));
}
export const paths = ["/","/manifest.webmanifest","/sw.js","/pwa/icon-192.png","/pwa/icon-512.png","/api/properties/public","/api/projects","/api/admin/users","/api/admin/traffic?days=7","/api/properties/reverification"];
export async function run(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash || !(/^(?:www\.)?theleasingcompany\.in$/.test(url.hostname) || /^tlc2-web-preview-[a-z0-9-]+-tlc-a161\.vercel\.app$/.test(url.hostname))) throw new Error('Use an exact TLC HTTPS origin.');
  const results=[];
  for(const path of paths) {
    try {
      const res=await fetch(new URL(path,url),{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(20000)});
      const headers=Object.fromEntries(res.headers);
      const type=headers['content-type']||'';
      let body;
      if(res.status===200 && path.startsWith('/pwa/')) body=Array.from(new Uint8Array(await res.arrayBuffer()).slice(0,8));
      else if(res.status===200 && type.includes('json')) body=await res.json();
      else if(res.status===200 && (path==='/'||path==='/sw.js')) body=await res.text();
      const result=validateEndpoint(path,res.status,headers,body);
      if(result.ok && path==="/api/properties/public" && !validatePublication(body.items))
        results.push({path,ok:false,reason:"unverified or unapproved inventory"});
      else results.push(result);
    } catch { results.push({path,ok:false,reason:'request or parse failed'}); }
  }
  return results;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const results=await run(process.argv[2]);
    console.log(JSON.stringify(results,null,2));
    if(results.some(r=>!r.ok))process.exitCode=1;
  } catch { console.error('Invalid TLC origin or release gate invocation.');process.exitCode=1; }
}
