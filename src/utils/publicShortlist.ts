import { AvailabilityStatus, VerificationStatus, type PropertyItem } from '../types/tlc.js';
import { isPublicDiscoveryRow } from './publicPropertySearch.js';
import { buildPropertySeoPath } from './seoUrls.js';
export const COMBINED_SHORTLIST_LIMIT=20;
export function canonicalShortlistCode(value:unknown):string|null{
  if(typeof value!=='string')return null;
  const code=value.trim().toLowerCase();
  return /^[a-z]{2,12}-[a-z0-9-]{1,48}$/.test(code)?code:null;
}
/** Quarantine ambiguous IDs and codes across the entire supplied inventory,
 * including restricted rows. Never use a duplicate to substitute a listing. */
export function uniqueShortlistInventory(rows:readonly PropertyItem[]):PropertyItem[]{
  const ids=new Map<string,number>(),codes=new Map<string,number>();
  for(const p of rows){
    ids.set(p.id,(ids.get(p.id)||0)+1);
    const code=canonicalShortlistCode(p.propertyCode);
    if(code)codes.set(code,(codes.get(code)||0)+1);
  }
  return rows.filter(p=>{
    const code=canonicalShortlistCode(p.propertyCode);
    return Boolean(p.id&&code&&ids.get(p.id)===1&&codes.get(code!)===1);
  });
}
export function selectPublicShortlist(rows:readonly PropertyItem[], ids:readonly string[]){
  const byId=new Map(uniqueShortlistInventory(rows).filter(isPublicDiscoveryRow).map(p=>[p.id,p]));
  const unique=[...new Set(ids.filter(id=>typeof id==='string'&&id.trim().length>0))];
  const items=unique.flatMap(id=>{const item=byId.get(id);return item?[item]:[]});
  return {items,unavailableIds:unique.filter(id=>!byId.has(id))};
}
export function isVisitCandidate(p:PropertyItem):boolean{
  return isPublicDiscoveryRow(p)&&p.verificationStatus===VerificationStatus.VERIFIED&&p.availabilityStatus===AvailabilityStatus.AVAILABLE;
}
/** Preview only; a future server handler MUST re-resolve every ID. */
export function shortlistVisitPreview(items:readonly PropertyItem[],inventoryLoadError:unknown):{ready:boolean;count:number;reason:string}{
  if(inventoryLoadError)return {ready:false,count:0,reason:'Refresh inventory before requesting a visit.'};
  if(items.length<2||items.length>COMBINED_SHORTLIST_LIMIT)return {ready:false,count:0,reason:'Choose 2–20 properties.'};
  if(selectPublicShortlist(items,items.map(p=>p.id)).items.length!==items.length||items.some(p=>!isVisitCandidate(p)))return {ready:false,count:0,reason:'Every selected property must be verified and available.'};
  return {ready:true,count:items.length,reason:'Eligible for server revalidation; visit not booked.'};
}
/** Only canonical links, no free-text details or raw account identifiers.
 * Token is supplied by the caller's existing server-verified attribution path. */
export function shortlistShareMessage(items:readonly PropertyItem[],verifiedReferralToken?:string):string|null{
  if(!items.length||items.length>COMBINED_SHORTLIST_LIMIT||selectPublicShortlist(items,items.map(p=>p.id)).items.length!==items.length)return null;
  const lines=['TLC | Commercial property shortlist','Availability and commercial terms subject to confirmation.'];
  for(const p of items){
    const code=canonicalShortlistCode(p.propertyCode)!;
    lines.push(code.toUpperCase()+': https://www.theleasingcompany.in'+buildPropertySeoPath(p)+(verifiedReferralToken?'?ref='+encodeURIComponent(verifiedReferralToken):''));
  }
  return lines.join('\n');
}
