import {VerificationStatus,type PropertyItem,type SmartFilterCriteria} from '../types/tlc.js';
import {primaryAmountForProperty} from './calculations.js';
export const PUBLIC_PAGE_SIZE=24;
export const RECOMMENDATION_PAGE_SIZE=12;
export const GROUP_PAGE_SIZE=12;
export const GROUP_LISTING_PAGE_SIZE=12;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
export function paginate<T>(items:readonly T[],requested:number,size:number=PUBLIC_PAGE_SIZE){
  const pageSize=Number.isSafeInteger(size)&&size>=1&&size<=PUBLIC_PAGE_SIZE?size:PUBLIC_PAGE_SIZE;
  const total=items.length,pages=Math.max(1,Math.ceil(total/pageSize));
  const page=Math.min(pages,Math.max(1,Number.isSafeInteger(requested)?requested:1));
  const offset=(page-1)*pageSize;
  return {page,pages,total,first:total?offset+1:0,last:Math.min(total,offset+pageSize),items:items.slice(offset,offset+pageSize)};
}
export interface PageCursor {scope:string;page:number;}
export function pageForScope(cursor:PageCursor,scope:string):number{return cursor.scope===scope?cursor.page:1;}
/** In-memory scope only: never serialized to URLs, storage, analytics or logs. */
export function searchPageScope(filter:SmartFilterCriteria,type:string,tx:string,view:string,account:string):string{
  return JSON.stringify([account,view,type,tx,filter.query,filter.portfolio,filter.verificationFilter,filter.tab,[...new Set(filter.locations)].sort(compare),filter.includeNearby,filter.minAreaSqFt,filter.maxAreaSqFt,filter.minBudget,filter.maxBudget,filter.tolerancePercent,filter.furnishing,filter.availability,filter.areaBasis,filter.sortBy]);
}
const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
function numericOrder(a:number|null,b:number|null,descending:boolean):number{
  if(a===null)return b===null?0:1;
  if(b===null)return -1;
  return descending?b-a:a-b;
}
/** Decorate once, then sort; explicit sorts stay ahead of relevance. */
export function sortPublicResults(rows:readonly PropertyItem[],sort:SmartFilterCriteria['sortBy'],query:string,scores:ReadonlyMap<string,number|null>):PropertyItem[]{
  const decorated=rows.map(p=>{
    const amount=sort==='PriceLowHigh'||sort==='PriceHighLow'?primaryAmountForProperty(p):null;
    return {p,amount:valid(amount)?amount:null,area:valid(p.builtUpAreaSqFt)?p.builtUpAreaSqFt:null,score:query?scores.get(p.id)??0:0,verified:p.verificationStatus===VerificationStatus.VERIFIED?1:0,date:String(p.lastUpdated??'')};
  });
  decorated.sort((a,b)=>{
    const explicit=sort==='PriceLowHigh'||sort==='PriceHighLow'?numericOrder(a.amount,b.amount,sort==='PriceHighLow'):sort==='AreaHighLow'?numericOrder(a.area,b.area,true):0;
    return explicit || ((sort==='Newest'||sort==='Completeness')?b.score-a.score:0) || b.verified-a.verified || compare(b.date,a.date)||compare(String(a.p.propertyCode),String(b.p.propertyCode))||compare(a.p.id,b.p.id);
  });
  return decorated.map(e=>e.p);
}
