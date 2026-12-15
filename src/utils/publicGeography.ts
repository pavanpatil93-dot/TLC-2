import { AvailabilityStatus, VerificationStatus, type PropertyItem, type DirectoryProject } from '../types/tlc.js';
import { CANONICAL_PUNE_LOCATIONS, canonicalizeLocation } from './matching.js';
import { isPublicDiscoveryRow } from './publicPropertySearch.js';
import { uniqueShortlistInventory } from './publicShortlist.js';

export interface RecordedCoordinates { latitude:number; longitude:number; }
type MapEvidence={kind:'recorded-coordinate';coordinates:RecordedCoordinates;url:string}|{kind:'opaque'|'unsupported'|'missing'};
const MAP_HOSTS=new Set(['www.google.com','google.com','maps.google.com','www.google.co.in','google.co.in','maps.google.co.in']);
const COORD=/^([+-]?\d{1,3}(?:\.\d{1,8})?)\s*,\s*([+-]?\d{1,3}(?:\.\d{1,8})?)$/;
export function parseRecordedMap(raw:unknown):MapEvidence{
  if(typeof raw!=='string'||!raw.trim())return {kind:'missing'};
  if(raw.length>2048)return {kind:'unsupported'};
  let u:URL;try{u=new URL(raw.trim());}catch{return {kind:'unsupported'};}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return {kind:'unsupported'};
  if((u.hostname==='maps.app.goo.gl'&&/^\/[a-zA-Z0-9]+\/?$/.test(u.pathname))||(u.hostname==='goo.gl'&&/^\/maps\/[a-zA-Z0-9]+\/?$/.test(u.pathname)))return {kind:'opaque'};
  if(!MAP_HOSTS.has(u.hostname)||!/^\/maps(?:\/search)?\/?$/.test(u.pathname))return {kind:'unsupported'};
  // Only explicit numeric destination parameters. @lat,lng is a viewport,
  // and place text, shortened URLs, paths and redirects are not evidence.
  const q=u.searchParams.getAll('query'), legacy=u.searchParams.getAll('q');
  if(q.length+legacy.length!==1)return {kind:'unsupported'};
  const m=COORD.exec(q[0]??legacy[0]??'');
  if(!m)return {kind:'unsupported'};
  const latitude=Number(m[1]),longitude=Number(m[2]);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||(latitude===0&&longitude===0))return {kind:'unsupported'};
  // Broad Pune-region plausibility guard, not a verification or precise boundary.
  if(latitude<17.5||latitude>19.5||longitude<72.5||longitude>75.5)return {kind:'unsupported'};
  // Rebuild a clean link, never forward the original query/identifiers.
  return {kind:'recorded-coordinate',coordinates:{latitude,longitude},url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(latitude+','+longitude)};
}
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
function publicLabel(s:unknown):string|null{
  if(typeof s!=='string'||!s.trim()||s.length>160||/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s)||/(?:\+?91[\s-]*)?[6-9](?:[\s-]*\d){9}(?!\d)/.test(s)||/\b(?:owner|broker|tenant)\s*(?:name|phone|contact|mobile)\b|\b(?:unit|door)\s*(?:no\.?|number)\b/i.test(s))return null;
  return s.trim();
}
export interface GeographyGroup{
  key:string;name:string;market:string;items:PropertyItem[];
  locationStatus:'recorded'|'missing'|'conflicting'|'unreviewed';
  coordinates?:RecordedCoordinates;mapUrl?:string;
}
export interface GeographySummary{market:string;listingCount:number;verifiedAvailableCount:number;projectGroupCount:number;recordedLocationCount:number;}
/** Only current filtered public inventory, never directory-only entries.
 * Canonical association requires unique commercial directory ID AND exact
 * public name/alias AND market agreement. Otherwise group by literal public
 * name and market, not inferred tower/campus aliases.
 */
export function buildPublicGeography(filtered:readonly PropertyItem[],allRows:readonly PropertyItem[],projects:readonly DirectoryProject[]){
  const authoritativeRows=uniqueShortlistInventory(allRows).filter(isPublicDiscoveryRow);
  const allowed=new Map(authoritativeRows.map(p=>[p.id,p]));
  const rows=uniqueShortlistInventory(filtered).flatMap(p=>{const current=allowed.get(p.id);return current&&isPublicDiscoveryRow(p)&&p.propertyCode===current.propertyCode?[current]:[];});
  const projectIds=new Map<string,DirectoryProject[]>();
  for(const p of projects)projectIds.set(p.id,[...(projectIds.get(p.id)||[]),p]);
  const groups=new Map<string,GeographyGroup>();
  const known=new Set<string>(CANONICAL_PUNE_LOCATIONS);
  const identity=(p:PropertyItem)=>{
    const name=publicLabel(p.projectName)??'Project name requires review';
    const canonical=canonicalizeLocation(p.location);
    const market=known.has(canonical)?canonical:'Location requires review';
    const candidates=projectIds.get(p.projectId||'')??[];
    const d=candidates.length===1?candidates[0]:undefined;
    const confirmedAssociation=!!d&&d.division==='Commercial'&&d.verificationStatus!=='Needs Review'&&name!=='Project name requires review'&&market!=='Location requires review'&&[d.officialName,d.alternateName].some(n=>typeof n==='string'&&norm(n)===norm(name))&&canonicalizeLocation(d.locality)===market;
    // Keep canonical IDs internal. The public name stays from eligible inventory.
    const key=(name==='Project name requires review'?'unresolved:'+p.id:confirmedAssociation?'canonical:'+d!.id:'literal:'+norm(name))+':'+market;
    return {key,name,market};
  };
  const evidenceGroups=new Map<string,PropertyItem[]>();
  for(const p of authoritativeRows){const {key}=identity(p);const list=evidenceGroups.get(key)??[];list.push(p);evidenceGroups.set(key,list);}
  for(const p of rows){
    const {key,name,market}=identity(p);
    const g=groups.get(key)??{key,name,market,items:[],locationStatus:'missing' as const};
    g.items.push(p);groups.set(key,g);
  }
  for(const g of groups.values()){
    // Evidence is checked across the entire eligible group, not only the
    // current filters: filtering cannot hide a conflicting sibling location.
    const evidenceRows=evidenceGroups.get(g.key)??[];
    const parsed=evidenceRows.map(p=>parseRecordedMap(p.googleMapsUrl));
    const evidence=parsed.filter((p):p is Extract<MapEvidence,{kind:'recorded-coordinate'}>=>p.kind==='recorded-coordinate');
    const distinct=new Set(evidence.map(e=>e.url));
    // A map link in a verified listing is still not independently verified geo
    // evidence. Never use opaque or conflicting evidence as a plotted point.
    if(distinct.size>1){g.locationStatus='conflicting';continue;}
    if(g.market==='Location requires review'||g.name==='Project name requires review'||evidenceRows.some(p=>p.verificationStatus!==VerificationStatus.VERIFIED)||parsed.some(p=>p.kind==='unsupported'||p.kind==='opaque')){g.locationStatus='unreviewed';continue;}
    if(evidence.length===evidenceRows.length&&evidence.length>0){g.locationStatus='recorded';g.coordinates=evidence[0].coordinates;g.mapUrl=evidence[0].url;}
    else if(evidence.length>0){g.locationStatus='unreviewed';}
  }
  const summaries=new Map<string,GeographySummary>();
  for(const g of groups.values()){
    const m=summaries.get(g.market)??{market:g.market,listingCount:0,verifiedAvailableCount:0,projectGroupCount:0,recordedLocationCount:0};
    m.listingCount+=g.items.length;m.verifiedAvailableCount+=g.items.filter(p=>p.verificationStatus===VerificationStatus.VERIFIED&&p.availabilityStatus===AvailabilityStatus.AVAILABLE).length;
    m.projectGroupCount++;if(g.locationStatus==='recorded')m.recordedLocationCount++;
    summaries.set(g.market,m);
  }
  return {groups:[...groups.values()],markets:[...summaries.values()].sort((a,b)=>b.listingCount-a.listingCount||a.market.localeCompare(b.market,'en')),excludedCount:Math.max(0,filtered.length-rows.length),recordedCount:[...groups.values()].filter(g=>g.locationStatus==='recorded').length};
}
