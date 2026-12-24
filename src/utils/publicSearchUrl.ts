import { AreaRateBasis, FurnishingType, InventoryTab, type SmartFilterCriteria } from '../types/tlc.js';
import { CANONICAL_PUNE_LOCATIONS } from './matching.js';

const TYPES = ['All','Office','Coworking / Flex','Shop','Showroom','Commercial Building','Land / Plot','Warehouse','Industrial','Hospitality','Food & Beverage','Healthcare','Education'] as const;
const TRANSACTIONS = ['All','Lease','Sale','Pre-Leased'] as const;
const TABS = ['All',InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED] as const;
const FURNISHING = ['All',...Object.values(FurnishingType)] as const;
const SORTS = ['Newest','PriceLowHigh','PriceHighLow','AreaHighLow'] as const;
const TOLERANCES = [0,5,10,15,25,50,100] as const;
export type PublicSearchTransaction = typeof TRANSACTIONS[number];
type PublicType = typeof TYPES[number];
type PublicFilters = Pick<SmartFilterCriteria,'tab'|'locations'|'includeNearby'|'minAreaSqFt'|'maxAreaSqFt'|'minBudget'|'maxBudget'|'tolerancePercent'|'furnishing'|'sortBy'>;
export interface PublicSearchSnapshot { propertyType: PublicType; transaction: PublicSearchTransaction; filters: PublicFilters; }
export const PUBLIC_SEARCH_ORIGIN = 'https://www.theleasingcompany.in';
const MAX_FRAGMENT = 2048;

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && allowed.includes(value as T) ? value as T : fallback;
}
function numberWithin(value: unknown, max: number): number | null {
  if (typeof value === 'string' && !/^[1-9][0-9]{0,11}$/.test(value)) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null;
}
function range(min: unknown, max: unknown, bound: number): [number|null,number|null] {
  const a = numberWithin(min,bound), b = numberWithin(max,bound);
  return a !== null && b !== null && a > b ? [null,null] : [a,b];
}
export function makePublicSearchSnapshot(filter: Partial<SmartFilterCriteria>, propertyType: unknown, transaction: unknown): PublicSearchSnapshot {
  const tab = pick(filter.tab,TABS,'All');
  const tx = pick(transaction,TRANSACTIONS,'All');
  const tabTransaction = tab === InventoryTab.PRE_LEASED ? 'Pre-Leased' : tab === InventoryTab.OFFICE_LEASE || tab === InventoryTab.SHOP_LEASE ? 'Lease' : tab === 'All' ? 'All' : 'Sale';
  // A non-All tab already constrains the transaction; normalize contradictory state.
  const effectiveTx = tab === 'All' ? tx : 'All';
  const budgetMode = tabTransaction !== 'All' ? tabTransaction : effectiveTx;
  const [minAreaSqFt,maxAreaSqFt] = range(filter.minAreaSqFt,filter.maxAreaSqFt,10000000);
  const [minBudget,maxBudget] = budgetMode === 'All' ? [null,null] : range(filter.minBudget,filter.maxBudget,100000000000);
  const locations = CANONICAL_PUNE_LOCATIONS.filter(loc => Array.isArray(filter.locations) && filter.locations.includes(loc));
  return {propertyType:pick(propertyType,TYPES,'All'),transaction:effectiveTx,filters:{
    tab,locations,includeNearby:filter.includeNearby !== false,
    minAreaSqFt,maxAreaSqFt,minBudget,maxBudget,
    tolerancePercent:TOLERANCES.includes(filter.tolerancePercent as typeof TOLERANCES[number]) ? filter.tolerancePercent! : 15,
    furnishing:pick(filter.furnishing,FURNISHING,'All'),sortBy:pick(filter.sortBy,SORTS,'Newest')
  }};
}
export function serializePublicSearch(snapshot: PublicSearchSnapshot): string {
  const s=makePublicSearchSnapshot(snapshot.filters,snapshot.propertyType,snapshot.transaction);
  const f=s.filters, p=new URLSearchParams();
  p.set('tlc-search','1');
  if(s.propertyType!=='All')p.set('category',s.propertyType);
  if(s.transaction!=='All')p.set('transaction',s.transaction);
  if(f.tab!=='All')p.set('tab',f.tab);
  for(const loc of f.locations)p.append('location',loc);
  if(!f.includeNearby)p.set('nearby','0');
  if(f.tolerancePercent!==15)p.set('tolerance',String(f.tolerancePercent));
  if(f.furnishing!=='All')p.set('furnishing',f.furnishing);
  if(f.sortBy!=='Newest')p.set('sort',f.sortBy);
  for(const [key,value] of [['areaMin',f.minAreaSqFt],['areaMax',f.maxAreaSqFt],['budgetMin',f.minBudget],['budgetMax',f.maxBudget]] as const)
    if(value!==null)p.set(key,String(value));
  return '#'+p.toString();
}
export function readPublicSearch(hash: string): PublicSearchSnapshot | null {
  if(hash.length>MAX_FRAGMENT || !hash.startsWith('#'))return null;
  const p=new URLSearchParams(hash.slice(1));
  const one=(key:string)=>p.getAll(key).length===1?p.get(key):null;
  if(one('tlc-search')!=='1')return null;
  const tolerance=one('tolerance');
  return makePublicSearchSnapshot({
    tab:pick(one('tab'),TABS,'All'),locations:p.getAll('location'),includeNearby:one('nearby')!=='0',
    tolerancePercent:tolerance===null?15:Number(tolerance),
    furnishing:pick(one('furnishing'),FURNISHING,'All'),sortBy:pick(one('sort'),SORTS,'Newest'),
    minAreaSqFt:numberWithin(one('areaMin'),10000000),maxAreaSqFt:numberWithin(one('areaMax'),10000000),
    minBudget:numberWithin(one('budgetMin'),100000000000),maxBudget:numberWithin(one('budgetMax'),100000000000)
  },one('category'),one('transaction'));
}
export function restoredPublicFilter(snapshot: PublicSearchSnapshot): SmartFilterCriteria {
  const s=makePublicSearchSnapshot(snapshot.filters,snapshot.propertyType,snapshot.transaction);
  return {...s.filters,query:'',portfolio:'Commercial',verificationFilter:'All Active',availability:'All',areaBasis:AreaRateBasis.BUILT_UP};
}
export function publicSearchLink(snapshot: PublicSearchSnapshot): string {
  return PUBLIC_SEARCH_ORIGIN+'/properties'+serializePublicSearch(snapshot);
}
export function isPublicSearchPath(path: string): boolean {return /^\/properties\/?$/i.test(path);}
export function mayUpdatePublicSearchHash(path: string,hash: string): boolean {
  return isPublicSearchPath(path) && (!hash || readPublicSearch(hash)!==null);
}

const COMMERCIAL_SEO_ASSETS: Readonly<Record<string, { propertyType: PublicType; transactionOverride?: PublicSearchTransaction }>> = {
  office: { propertyType: 'Office' },
  'retail-shop': { propertyType: 'Shop' },
  showroom: { propertyType: 'Showroom' },
  'pre-leased-office': { propertyType: 'Office', transactionOverride: 'Pre-Leased' },
};

const COMMERCIAL_SEO_LOCALITIES: Readonly<Record<string, string>> = {
  kharadi: 'Kharadi',
  'viman-nagar': 'Viman Nagar',
  baner: 'Baner',
  hinjawadi: 'Hinjewadi',
  magarpatta: 'Magarpatta',
  'kalyani-nagar': 'Kalyani Nagar',
  'koregaon-park': 'Koregaon Park',
  wakad: 'Wakad',
  balewadi: 'Balewadi',
  mundhwa: 'Mundhwa',
};

export interface CommercialSeoFilterPreset {
  propertyType: PublicType;
  transaction: PublicSearchTransaction;
  location: string;
}

/** Parse `/commercial/{asset}-for-{lease|sale}-in-{locality}-pune` into Explore filters. */
export function parseCommercialSeoPath(pathname: string): CommercialSeoFilterPreset | null {
  const clean = String(pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
  const match = clean.match(/^\/commercial\/([a-z-]+)-for-(lease|sale)-in-([a-z-]+)-pune$/);
  if (!match) return null;
  const [, rawAsset, rawTx, rawLocality] = match;
  const asset = COMMERCIAL_SEO_ASSETS[rawAsset];
  const location = COMMERCIAL_SEO_LOCALITIES[rawLocality];
  if (!asset || !location) return null;
  if (rawAsset === 'pre-leased-office' && rawTx !== 'sale') return null;
  const transaction: PublicSearchTransaction = asset.transactionOverride ?? (rawTx === 'lease' ? 'Lease' : 'Sale');
  return {
    propertyType: asset.propertyType,
    transaction,
    location,
  };
}
