import {AvailabilityStatus,InventoryTab,type PropertyItem} from '../types/tlc.js';
import {canonicalizeLocation} from './matching.js';
import {isPublicDiscoveryRow} from './publicPropertySearch.js';
import {uniqueShortlistInventory} from './publicShortlist.js';

export const PROPERTY_TYPES=['All','Office','Shop','Showroom'] as const;
export const TRANSACTIONS=['All','Lease','Sale','Prelease'] as const;
export type PropertyType=typeof PROPERTY_TYPES[number];
export type Transaction=typeof TRANSACTIONS[number];
export type FitOut='Bare Shell'|'Warm Shell'|'Fully Furnished'|'Co-working'|'Basic Fit-out'|'Ready-to-move'|'Ready with Glass Facade'|'Customized Interior';
export type Cascade={type:PropertyType|null;transaction:Transaction|null;location:string|null;furnishing:FitOut|'All'|null};
export const EMPTY_CASCADE:Cascade={type:null,transaction:null,location:null,furnishing:null};
export const FIT_OUTS={
 Office:['Bare Shell','Warm Shell','Fully Furnished','Co-working'],
 Shop:['Bare Shell','Basic Fit-out','Ready-to-move'],
 Showroom:['Bare Shell','Ready with Glass Facade','Customized Interior']
} as const satisfies Record<Exclude<PropertyType,'All'>,readonly FitOut[]>;
type Option<T extends string>={value:T;count:number};
const normalize=(value:unknown)=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

export function publicAvailableRows(rows:readonly PropertyItem[]){
 return uniqueShortlistInventory(rows.filter(p=>isPublicDiscoveryRow(p)&&p.availabilityStatus===AvailabilityStatus.AVAILABLE));
}
export function propertyTypeOf(p:PropertyItem):Exclude<PropertyType,'All'>|null{
 const type=normalize(p.propertyType);
 if(/\bshowroom\b/.test(type))return 'Showroom';
 if(/\b(shop|retail)\b/.test(type))return 'Shop';
 if(/\b(office|coworking|co working|managed workspace)\b/.test(type))return 'Office';
 return null;
}
export function transactionOf(p:PropertyItem):Exclude<Transaction,'All'>|null{
 if(p.tab===InventoryTab.PRE_LEASED)return 'Prelease';
 if(p.tab===InventoryTab.OFFICE_LEASE||p.tab===InventoryTab.SHOP_LEASE)return 'Lease';
 if(p.tab===InventoryTab.OFFICE_OUTRIGHT||p.tab===InventoryTab.SHOP_OUTRIGHT)return 'Sale';
 return null;
}
export function fitOutOf(p:PropertyItem):FitOut|null{
 const kind=propertyTypeOf(p);
 if(!kind)return null;
 const fit=normalize(p.furnishing);
 // Co-working requires an explicit classification; Plug & Play alone is not co-working.
 if(kind==='Office'&&[normalize(p.propertyType),normalize(p.subType),fit].some(v=>/\b(co working|coworking)\b/.test(v)))return 'Co-working';
 if(fit==='bare shell')return 'Bare Shell';
 if(kind==='Office'){
  if(fit==='warm shell')return 'Warm Shell';
  if(['furnished','fully furnished','plug play','plug and play'].includes(fit))return 'Fully Furnished';
 }
 if(kind==='Shop'){
  if(fit==='basic fit out'||fit==='basic fitout')return 'Basic Fit-out';
  if(fit==='ready to move')return 'Ready-to-move';
 }
 if(kind==='Showroom'){
  if(fit==='ready with glass facade')return 'Ready with Glass Facade';
  if(fit==='customized interior'||fit==='customised interior')return 'Customized Interior';
 }
 return null; // Do not guess from semi-furnished, generic furnished retail or remarks.
}
const locationOf=(p:PropertyItem)=>canonicalizeLocation(p.location);
const countOptions=<T extends string>(values:readonly T[],rows:readonly PropertyItem[],matches:(p:PropertyItem,v:T)=>boolean):Option<T>[]=>values.map(value=>({value,count:rows.filter(p=>matches(p,value)).length}));
const positive=<T extends string>(options:Option<T>[])=>options.filter(o=>o.count>0);
const includes=<T extends string>(options:Option<T>[],value:T|null):value is T=>value!==null&&options.some(o=>o.value===value&&o.count>0);

/** All downstream choices are derived from the same candidate rows as the results. */
export function deriveCascade(rows:readonly PropertyItem[],requested:Cascade){
 const types=countOptions(PROPERTY_TYPES,rows,(p,v)=>v==='All'||propertyTypeOf(p)===v);
 const type=includes(types,requested.type)?requested.type:null;
 const typeRows=type?rows.filter(p=>type==='All'||propertyTypeOf(p)===type):rows;
 const transactions=type?positive(countOptions(TRANSACTIONS,typeRows,(p,v)=>v==='All'||transactionOf(p)===v)):[];
 const transaction=includes(transactions,requested.transaction)?requested.transaction:null;
 const txRows=transaction?typeRows.filter(p=>transaction==='All'||transactionOf(p)===transaction):typeRows;
 const localityMap=new Map<string,{value:string;count:number}>();
 if(transaction)for(const p of txRows){const loc=locationOf(p);if(!loc)continue;const key=loc.toLowerCase();const old=localityMap.get(key);localityMap.set(key,{value:old?.value??loc,count:(old?.count??0)+1});}
 const locations=transaction?[{value:'All',count:txRows.length},...Array.from(localityMap.values()).sort((a,b)=>b.count-a.count||a.value.localeCompare(b.value))]:[];
 const location=includes(locations,requested.location)?requested.location:null;
 const locationRows=location?txRows.filter(p=>location==='All'||locationOf(p).toLowerCase()===location.toLowerCase()):txRows;
 const taxonomy:readonly FitOut[]=type==='All'?[...new Set(Object.values(FIT_OUTS).flat())]:type?FIT_OUTS[type]:[];
 const furnishingOptions=location?positive(countOptions<FitOut|'All'>(['All',...taxonomy],locationRows,(p,v)=>v==='All'||fitOutOf(p)===v)):[];
 const furnishing=includes(furnishingOptions,requested.furnishing)?requested.furnishing:null;
 const results=furnishing&&furnishing!=='All'?locationRows.filter(p=>fitOutOf(p)===furnishing):locationRows;
 return {selection:{type,transaction,location,furnishing} satisfies Cascade,types,transactions,locations,furnishingOptions,results};
}
export function chooseType(type:PropertyType|null):Cascade{return {...EMPTY_CASCADE,type};}
export function chooseTransaction(s:Cascade,transaction:Transaction|null):Cascade{return {...s,transaction,location:null,furnishing:null};}
export function chooseLocation(s:Cascade,location:string|null):Cascade{return {...s,location,furnishing:null};}
