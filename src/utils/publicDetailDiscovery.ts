import type {PropertyItem} from '../types/tlc.js';
import {CANONICAL_PUNE_LOCATIONS,canonicalizeLocation} from './matching.js';
import {canonicalShortlistCode,uniqueShortlistInventory,isVisitCandidate} from './publicShortlist.js';
import {isPublicDiscoveryRow} from './publicPropertySearch.js';
import {buildPublicGeography} from './publicGeography.js';
import {buildApproximateMapUrl} from './geoMap.js';

const markets=new Set<string>(CANONICAL_PUNE_LOCATIONS);
const marketOf=(p:PropertyItem)=>{const m=canonicalizeLocation(p.location);return markets.has(m)?m:null;};
const codeOf=(p:PropertyItem)=>canonicalShortlistCode(p.propertyCode);
/** Proposed DEV1 integration boundary; never substitutes a local row for an
 * unsuccessful authoritative detail API response. Caller supplies the result
 * of the server public-detail fetch, not a private/staff detail projection. */
export function selectPublicDetailResponse(response:PropertyItem|null|undefined,requestedCode:unknown):PropertyItem|null{
  const code=canonicalShortlistCode(requestedCode);
  if(!response||!code||!isPublicDiscoveryRow(response)||codeOf(response)!==code)return null;
  return response;
}
/** Strict available recommendations, not the browse-only WhatsApp/hold exception.
 * Entire supplied inventory participates in identity collision detection. */
export function selectRelatedPublicProperties(current:PropertyItem|null,inventory:readonly PropertyItem[],inventoryLoadError:unknown=null):PropertyItem[]{
  if(!current||inventoryLoadError||!isPublicDiscoveryRow(current)||!codeOf(current))return [];
  const market=marketOf(current);
  if(!market)return [];
  const rows=uniqueShortlistInventory(inventory);
  // A collision involving the currently open listing also invalidates related discovery.
  if(inventory.some(p=>p.id===current.id||codeOf(p)===codeOf(current))&&!rows.some(p=>p.id===current.id&&codeOf(p)===codeOf(current)&&isPublicDiscoveryRow(p)))return [];
  return rows.filter(p=>p.id!==current.id&&codeOf(p)!==codeOf(current)&&isVisitCandidate(p)&&p.tab===current.tab&&marketOf(p)===market)
    .sort((a,b)=>String(b.lastUpdated??'').localeCompare(String(a.lastUpdated??''),'en')||codeOf(a)!.localeCompare(codeOf(b)!,'en')).slice(0,4);
}
export type PublicDetailMap={kind:'recorded'|'micro-market';url:string;label:string};
/** Never forward raw URLs, unit text or private identifiers. Recorded locations
 * require the current public row and consistent full-group evidence. Otherwise
 * a canonical micro-market search is explicitly not a building pin. */
export function publicDetailMap(current:PropertyItem|null,inventory:readonly PropertyItem[],inventoryLoadError:unknown=null):PublicDetailMap|null{
  if(!current||inventoryLoadError||!isPublicDiscoveryRow(current)||!codeOf(current))return null;
  const market=marketOf(current);
  if(!market)return null;
  const candidates=inventory.filter(p=>p.id===current.id||codeOf(p)===codeOf(current));
  const match=candidates.length===1&&candidates[0].id===current.id&&codeOf(candidates[0])===codeOf(current)&&isPublicDiscoveryRow(candidates[0]);
  if(match){
    const group=buildPublicGeography([current],inventory,[]).groups[0];
    const approxUrl=group?buildApproximateMapUrl(group):null;
    if(approxUrl)return {kind:'recorded',url:approxUrl,label:'Approximate micro-market zone (~500m) — exact building shared after approved enquiry'};
  }
  return {kind:'micro-market',url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(market+' Pune'),label:'Search micro-market in Google Maps (not building location)'};
}
