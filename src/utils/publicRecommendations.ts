import {AvailabilityStatus,VerificationStatus,InventoryTab,FurnishingType,type PropertyItem} from '../types/tlc.js';
import {CANONICAL_PUNE_LOCATIONS,canonicalizeLocation,classifyLocationMatch} from './matching.js';
import {isPublicDiscoveryRow} from './publicPropertySearch.js';
import {uniqueShortlistInventory} from './publicShortlist.js';

export const REQUIREMENT_TRANSACTIONS=['Lease','Sale','Pre-Leased'] as const;
export const REQUIREMENT_TYPES=['All','Office','Shop','Showroom','Commercial Building','Land / Plot','Warehouse'] as const;
type Transaction=typeof REQUIREMENT_TRANSACTIONS[number];
type PropertyType=typeof REQUIREMENT_TYPES[number];
type Priority='Required'|'Preferred';
export interface PublicRequirement{
  transaction:Transaction;propertyType:PropertyType;locations:string[];allowNearby:boolean;locationPriority:Priority;
  maxBudget:number|null;minArea:number|null;maxArea:number|null;furnishing:FurnishingType|'All';furnishingPriority:Priority;
  minWorkstations:number|null;workstationsPriority:Priority;
}
export interface MatchCriterion{label:string;priority:Priority;status:'matched'|'nearby'|'mismatch'|'unknown';points:number;weight:number;detail:string;}
export interface PublicRecommendation{property:PropertyItem;score:number;askingAmount:number;criteria:MatchCriterion[];}
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER;
const choices=(v:unknown,a:readonly string[])=>typeof v==='string'&&a.includes(v);
const bound=(v:unknown,max:number)=>v===null||(positive(v)&&Number.isInteger(v)&&v<=max);
const priorities=['Required','Preferred'];
const markets=new Set<string>(CANONICAL_PUNE_LOCATIONS);
export function validatePublicRequirement(value:unknown):value is PublicRequirement{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const r=value as PublicRequirement;
  return Object.keys(r).length===12&&Object.keys(r).every(k=>['transaction','propertyType','locations','allowNearby','locationPriority','maxBudget','minArea','maxArea','furnishing','furnishingPriority','minWorkstations','workstationsPriority'].includes(k))&&
    choices(r.transaction,REQUIREMENT_TRANSACTIONS)&&choices(r.propertyType,REQUIREMENT_TYPES)&&Array.isArray(r.locations)&&r.locations.length<=markets.size&&r.locations.every(l=>markets.has(l))&&new Set(r.locations).size===r.locations.length&&typeof r.allowNearby==='boolean'&&choices(r.locationPriority,priorities)&&
    bound(r.maxBudget,100000000000)&&bound(r.minArea,10000000)&&bound(r.maxArea,10000000)&&!(r.minArea!==null&&r.maxArea!==null&&r.minArea>r.maxArea)&&choices(r.furnishing,['All',...Object.values(FurnishingType)])&&choices(r.furnishingPriority,priorities)&&bound(r.minWorkstations,100000)&&choices(r.workstationsPriority,priorities)&&
    (r.locations.length>0||r.propertyType!=='All'||r.maxBudget!==null||r.minArea!==null||r.maxArea!==null||r.furnishing!=='All'||r.minWorkstations!==null);
}
function transactionOf(p:PropertyItem):Transaction|null{
  const tx=String(p.transactionType||'').trim().toLowerCase().replace(/\s*[-–]\s*/g,'-').replace(/\s+/g,' ');
  if((p.tab===InventoryTab.OFFICE_LEASE||p.tab===InventoryTab.SHOP_LEASE)&&['lease','rent','rental','office lease','shop lease'].includes(tx))return 'Lease';
  if((p.tab===InventoryTab.OFFICE_OUTRIGHT||p.tab===InventoryTab.SHOP_OUTRIGHT)&&['sale','outright','resale','office sale','shop sale'].includes(tx))return 'Sale';
  if(p.tab===InventoryTab.PRE_LEASED&&['pre-leased','pre leased','pre-leased sale','pre leased sale'].includes(tx))return 'Pre-Leased';
  return null;
}
/** Literal INR only; never invoke the legacy guessed crore multiplier.
 * Require explicit transaction-specific amount agreement with primary record.
 * Unit provenance still belongs to server publication policy.
 */
function recordedAmount(p:PropertyItem,tx:Transaction):number|null{
  const primary=tx==='Lease'?p.rent:p.priceSale;
  if(!positive(primary)||!positive(p.priceOrRent)||primary!==p.priceOrRent)return null;
  if(tx!=='Lease'&&primary<=500)return null; // ambiguous legacy sale magnitude
  if(tx==='Lease'&&p.priceSale!=null)return null;
  if(tx==='Sale'&&p.rent!=null)return null;
  if(tx==='Pre-Leased'&&p.rent!=null&&!positive(p.rent))return null;
  return primary;
}
function typeMatches(p:PropertyItem,t:PropertyType):boolean{
  const v=String(p.propertyType||'').trim().toLowerCase();
  if(t==='All')return true;
  if(t==='Office')return /office|co.?work|managed workspace/.test(v);
  if(t==='Shop')return /shop|retail/.test(v)&&!/showroom/.test(v);
  if(t==='Showroom')return /showroom/.test(v);
  if(t==='Commercial Building')return /building|\bbts\b/.test(v);
  if(t==='Land / Plot')return /land|plot/.test(v);
  return /warehouse|industrial|godown/.test(v);
}
function furnishingOf(v:unknown):FurnishingType|null{
  if(typeof v!=='string')return null;
  const s=v.trim().toLowerCase().replace(/\s+/g,' ');
  if(s==='fully furnished')return FurnishingType.FURNISHED;
  if(s==='plug and play')return FurnishingType.PLUG_AND_PLAY;
  return Object.values(FurnishingType).find(f=>f.toLowerCase()===s)??null;
}
export function recommendPublicProperties(inventory:readonly PropertyItem[],request:unknown,inventoryLoadError:unknown=null):{status:'ready'|'invalid'|'unavailable';matches:PublicRecommendation[]}{
  if(inventoryLoadError)return {status:'unavailable',matches:[]};
  if(!validatePublicRequirement(request))return {status:'invalid',matches:[]};
  const r=request;const matches:PublicRecommendation[]=[];
  for(const p of uniqueShortlistInventory(inventory)){
    if(!isPublicDiscoveryRow(p)||p.verificationStatus!==VerificationStatus.VERIFIED||p.availabilityStatus!==AvailabilityStatus.AVAILABLE)continue;
    const tx=transactionOf(p);
    if(tx!==r.transaction||!typeMatches(p,r.propertyType))continue;
    const amount=recordedAmount(p,tx);
    if(amount===null)continue;
    const criteria:MatchCriterion[]=[];
    const add=(label:string,priority:Priority,status:MatchCriterion['status'],weight:number,detail:string)=>criteria.push({label,priority,status,weight,points:status==='matched'?weight:status==='nearby'?weight*0.6:0,detail});
    if(r.propertyType!=='All')add('Property type','Required','matched',10,'Matches selected property type');
    if(r.maxBudget!==null)add('Asking budget','Required',amount<=r.maxBudget?'matched':'mismatch',30,amount<=r.maxBudget?'Within asking budget; charges not confirmed':'Exceeds maximum asking budget');
    if(r.minArea!==null||r.maxArea!==null){
      const a=p.builtUpAreaSqFt;
      const status=!positive(a)?'unknown':(r.minArea===null||a>=r.minArea)&&(r.maxArea===null||a<=r.maxArea)?'matched':'mismatch';
      add('Built-up area','Required',status,25,status==='unknown'?'Built-up area missing; no carpet fallback':status==='matched'?'Within required built-up range':'Outside required built-up range');
    }
    if(r.locations.length){
      const loc=canonicalizeLocation(p.location);
      const match=markets.has(loc)?classifyLocationMatch(loc,r.locations,r.allowNearby):'MISSING';
      const status=match==='EXACT'?'matched':match==='NEARBY'?'nearby':match==='MISSING'?'unknown':'mismatch';
      add('Micro-market',r.locationPriority,status,25,status==='matched'?'Exact selected micro-market':status==='nearby'?'Nearby belt (not travel distance)':status==='unknown'?'Location requires review':'Outside selected micro-markets');
    }
    if(r.furnishing!=='All'){
      const actual=furnishingOf(p.furnishing);
      const status=actual===null?'unknown':actual===r.furnishing?'matched':'mismatch';
      add('Furnishing',r.furnishingPriority,status,10,status==='matched'?'Recorded furnishing matches':status==='unknown'?'Furnishing not established':'Different furnishing');
    }
    if(r.minWorkstations!==null){
      const actual=p.workstations;
      const status=!positive(actual)||!Number.isInteger(actual)?'unknown':actual>=r.minWorkstations?'matched':'mismatch';
      add('Workstations',r.workstationsPriority,status,10,status==='matched'?'Recorded capacity meets minimum':status==='unknown'?'Workstation count missing':'Below requested workstation count');
    }
    if(criteria.some(c=>c.priority==='Required'&&(c.status==='unknown'||c.status==='mismatch')))continue;
    const weight=criteria.reduce((n,c)=>n+c.weight,0);
    const score=weight?Math.round(100*criteria.reduce((n,c)=>n+c.points,0)/weight):0;
    // Do not recommend an entirely unmatched preferred-only brief.
    if(score===0)continue;
    matches.push({property:p,score,askingAmount:amount,criteria});
  }
  matches.sort((a,b)=>b.score-a.score||b.criteria.filter(c=>c.status==='matched').length-a.criteria.filter(c=>c.status==='matched').length||a.property.propertyCode.localeCompare(b.property.propertyCode,'en'));
  return {status:'ready',matches};
}
