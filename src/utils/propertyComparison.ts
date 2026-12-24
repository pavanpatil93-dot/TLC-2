import { isPricePrivate } from './publicPrice.js';
import { InventoryTab, VerificationStatus, AvailabilityStatus, type PropertyItem } from '../types/tlc.js';
import { calculateGrossYield, formatIndianCurrencyFull, formatNumber, formatRateValue, primaryAmountForProperty } from './calculations.js';
import { isPublicDiscoveryRow } from './publicPropertySearch.js';
import { uniqueShortlistInventory } from './publicShortlist.js';
import { buildPropertySeoPath } from './seoUrls.js';

export const MISSING = 'Not provided';
export const NOT_APPLICABLE = 'Not applicable';
export const COMPARISON_LIMIT = 3;
export interface ComparisonCell { text: string; status: 'recorded'|'missing'|'unverified'|'na'; }
export interface ComparisonRow { label: string; cells: ComparisonCell[]; }
type Transaction = 'Lease'|'Sale'|'Pre-Leased'|'Unclear';
const positive = (v:unknown):v is number => typeof v==='number' && Number.isFinite(v) && v>0;
const recorded=(text:string):ComparisonCell=>({text,status:'recorded'});
const missing=():ComparisonCell=>({text:MISSING,status:'missing'});
const na=():ComparisonCell=>({text:NOT_APPLICABLE,status:'na'});
const unverified=(text:string):ComparisonCell=>({text,status:'unverified'});
const numberCell=(v:unknown,suffix:string):ComparisonCell=>positive(v)?recorded(formatNumber(v)+suffix):missing();
const moneyCell=(v:unknown,suffix=''):ComparisonCell=>positive(v)?recorded(formatIndianCurrencyFull(v)+suffix):missing();
// Recorded public commercial terms may be free text. They are not exported in comparison shares.
const textCell=(v:unknown):ComparisonCell=>{
  if(typeof v!=='string'||!v.trim()||/^(?:-|n\/?a|unknown|not provided|not available|on request)$/i.test(v.trim()))return missing();
  // Reject obvious contact details and confidential-field labels in free-text
  // public terms. This is not a substitute for upstream content moderation.
  if(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(v)||/(?:\+?91[\s-]*)?[6-9](?:[\s-]*\d){9}(?!\d)/.test(v)||/\b(?:owner|broker|tenant)\s*(?:name|phone|contact|mobile)\b|\b(?:unit|door)\s*(?:no\.?|number)\b/i.test(v))return unverified('Requires TLC review');
  return recorded(v.trim());
};

export function comparisonSelection(rows: readonly PropertyItem[], ids: readonly string[]): PropertyItem[] {
  // Check all inventory rows, including restricted rows, for ambiguous IDs
  // and canonical codes before selecting any public record.
  const byId=new Map(uniqueShortlistInventory(rows).filter(isPublicDiscoveryRow).map(p=>[p.id,p]));
  return [...new Set(ids)].flatMap(id=>{const p=byId.get(id);return p?[p]:[];}).slice(0,COMPARISON_LIMIT);
}
export function comparisonTransaction(p:PropertyItem):Transaction{
  const tabTx=p.tab===InventoryTab.PRE_LEASED?'Pre-Leased':p.tab===InventoryTab.OFFICE_LEASE||p.tab===InventoryTab.SHOP_LEASE?'Lease':p.tab===InventoryTab.OFFICE_OUTRIGHT||p.tab===InventoryTab.SHOP_OUTRIGHT?'Sale':'Unclear';
  // Reject explicit conflicting transaction words rather than treating rent as sale price.
  const raw=String(p.transactionType||'').toLowerCase().trim();
  const pre=/pre[\s-]*leased/.test(raw);
  const lease=!pre && /\b(?:lease|rent|rental)\b/.test(raw);
  const sale=/\b(?:sale|sell|outright|resale)\b/.test(raw);
  if(tabTx==='Unclear'||(tabTx==='Lease'&&(pre||sale))||(tabTx==='Sale'&&(pre||lease))||(tabTx==='Pre-Leased'&&lease))return 'Unclear';
  return tabTx;
}
export function comparisonEconomics(p:PropertyItem){
  const transaction=comparisonTransaction(p);
  const amount=transaction==='Unclear'?null:primaryAmountForProperty(p);
  const askingRent=transaction==='Lease'&&positive(amount)?amount:null;
  const askingSale=(transaction==='Sale'||transaction==='Pre-Leased')&&positive(amount)?amount:null;
  const builtUp=positive(p.builtUpAreaSqFt)?p.builtUpAreaSqFt:null;
  const leasePsf=askingRent&&builtUp?askingRent/builtUp:null;
  const salePsf=askingSale&&builtUp?askingSale/builtUp:null;
  const rentalIncome=!isPricePrivate(p)&&transaction==='Pre-Leased'&&positive(p.rent)?p.rent:null;
  // No independent rent-roll or yield evidence field exists in PropertyItem.
  // Only show an indicative gross calculation on a verified available listing
  // with explicit recorded rent AND sale price; never trust roiPercent as verified.
  const explicitSale=!isPricePrivate(p)&&positive(p.priceSale)&&p.priceSale===askingSale?p.priceSale:null;
  const indicativeGrossYield=transaction==='Pre-Leased'&&isPublicDiscoveryRow(p)&&p.verificationStatus===VerificationStatus.VERIFIED&&p.availabilityStatus===AvailabilityStatus.AVAILABLE&&positive(rentalIncome)&&positive(explicitSale)
    ?calculateGrossYield(rentalIncome,explicitSale):null;
  return {transaction,askingRent,askingSale,leasePsf,salePsf,rentalIncome,indicativeGrossYield};
}
export function comparisonRows(items:readonly PropertyItem[]):ComparisonRow[]{
  const economics=items.map(comparisonEconomics);
  const row=(label:string,fn:(p:PropertyItem,e:ReturnType<typeof comparisonEconomics>)=>ComparisonCell):ComparisonRow=>({label,cells:items.map((p,i)=>fn(p,economics[i]))});
  const lease=(e:ReturnType<typeof comparisonEconomics>)=>e.transaction==='Lease';
  const sale=(e:ReturnType<typeof comparisonEconomics>)=>e.transaction==='Sale'||e.transaction==='Pre-Leased';
  const investment=(e:ReturnType<typeof comparisonEconomics>)=>e.transaction==='Pre-Leased';
  const rate=(v:number|null,suffix:string)=>positive(v)?recorded(formatRateValue(v)+suffix):missing();
  return [
    row('Category',p=>textCell(p.propertyType)),
    row('Transaction',(_,e)=>e.transaction==='Unclear'?unverified('Conflicting transaction data'):recorded(e.transaction)),
    row('Location',p=>textCell(p.location)),
    row('Asking rent / month',(_,e)=>lease(e)?moneyCell(e.askingRent,' / month'):e.transaction==='Unclear'?missing():na()),
    row('Asking sale price',(_,e)=>sale(e)?moneyCell(e.askingSale):e.transaction==='Unclear'?missing():na()),
    row('Carpet area',p=>numberCell(p.carpetAreaSqFt,' sq.ft.')),
    row('Built-up area',p=>numberCell(p.builtUpAreaSqFt,' sq.ft.')),
    row('Lease rate / built-up sq.ft. / month',(_,e)=>lease(e)?rate(e.leasePsf,' / sq.ft. / month'):e.transaction==='Unclear'?missing():na()),
    row('Sale rate / built-up sq.ft.',(_,e)=>sale(e)?rate(e.salePsf,' / sq.ft.'):e.transaction==='Unclear'?missing():na()),
    row('Furnishing',p=>textCell(p.furnishing)),
    row('Workstations',p=>numberCell(p.workstations,'')),
    row('Cabins',p=>numberCell(p.cabins,'')),
    row('Conference rooms',p=>numberCell(p.conferenceRooms,'')),
    row('Floor',p=>textCell(p.floor)),
    row('Parking',p=>textCell(p.parking)),
    row('Building grade',p=>textCell(p.buildingGrade)),
    row('Power load',p=>numberCell(p.powerLoadKw,' kW')),
    row('Maintenance / CAM',p=>isPricePrivate(p)?missing():textCell(p.maintenanceText)),
    row('GST applicability',p=>{
      if(typeof p.gstApplicable!=='boolean')return missing();
      if(!p.gstApplicable)return recorded('Recorded as not applicable');
      if(isPricePrivate(p))return recorded('Applicable; inclusion on request');
      if(p.gstIncluded===true)return recorded('Applicable (Included in asking amount)');
      if(p.gstIncluded===false)return recorded('Applicable (Extra / Plus GST)');
      return recorded('Applicable; inclusion not confirmed');
    }),
    row('Security deposit',(p,e)=>isPricePrivate(p)?missing():lease(e)||investment(e)?positive(p.deposit)?moneyCell(p.deposit):textCell(p.depositText):na()),
    row('Lease tenure',(p,e)=>lease(e)||investment(e)?numberCell(p.leaseTenureMonths,' months'):na()),
    row('Lock-in',(p,e)=>lease(e)||investment(e)?numberCell(p.lockInMonths,' months'):na()),
    row('Escalation',(p,e)=>lease(e)||investment(e)?textCell(p.escalationText):na()),
    row('Notice period',(p,e)=>lease(e)||investment(e)?numberCell(p.noticePeriodMonths,' months'):na()),
    row('Rent-free period',(p,e)=>lease(e)?numberCell(p.rentFreeDays,' days'):na()),
    row('Possession',p=>textCell(p.possession)),
    row('Recorded rental income / month',(_,e)=>investment(e)?moneyCell(e.rentalIncome,' / month'):na()),
    row('Indicative gross yield',(_,e)=>investment(e)?positive(e.indicativeGrossYield)?unverified(e.indicativeGrossYield.toFixed(2)+'% p.a. (indicative)'):unverified('Insufficient verified listing inputs'):na()),
    row('Independently verified rental yield',(_,e)=>investment(e)?unverified('Not independently verified'):na()),
    row('Availability',p=>p.verificationStatus===VerificationStatus.VERIFIED&&p.availabilityStatus===AvailabilityStatus.AVAILABLE?recorded('Available (recorded)'):unverified('Availability requires confirmation')),
    row('Listing verification',p=>p.verificationStatus===VerificationStatus.VERIFIED?recorded('TLC verified listing'):unverified('Listing verification pending')),
  ];
}
export function comparisonDifferences(rows:readonly ComparisonRow[],onlyDifferences:boolean):ComparisonRow[]{
  return rows.filter(r=>!onlyDifferences||new Set(r.cells.map(c=>c.status+':'+c.text)).size>1||r.cells.some(c=>c.status==='missing'||c.status==='unverified'));
}
/** Share only public canonical codes and numeric, explicitly labeled economics.
 * Never include free-text terms, names, owner/broker contacts, unit IDs or reported ROI.
 * The caller owns trusted referral token acquisition; raw account IDs are not accepted.
 */
export function comparisonShareMessage(items:readonly PropertyItem[],verifiedReferralToken?:string):string|null{
  if(!items.length||items.length>COMPARISON_LIMIT||comparisonSelection(items,items.map(p=>p.id)).length!==items.length)return null;
  const codes=new Set<string>();
  const lines=['TLC | Commercial property comparison','Recorded asking amounts; availability and charges subject to confirmation.'];
  for(const p of items){
    const code=p.propertyCode.trim().toLowerCase();
    if(!/^[a-z]{2,12}-[a-z0-9-]{1,48}$/.test(code)||codes.has(code))return null;
    codes.add(code);
    const e=comparisonEconomics(p);
    if(e.transaction==='Unclear')return null;
    const amount=e.transaction==='Lease'?e.askingRent:e.askingSale;
    const psf=e.transaction==='Lease'?e.leasePsf:e.salePsf;
    const url='https://www.theleasingcompany.in'+buildPropertySeoPath(p)+(verifiedReferralToken?'?ref='+encodeURIComponent(verifiedReferralToken):'');
    lines.push('',e.transaction+' | '+code.toUpperCase());
    if(positive(amount))lines.push((e.transaction==='Lease'?'Asking monthly rent: ':'Asking sale price: ')+formatIndianCurrencyFull(amount));
    if(positive(p.builtUpAreaSqFt))lines.push('Built-up area: '+formatNumber(p.builtUpAreaSqFt)+' sq.ft.');
    if(positive(psf))lines.push('Built-up rate: '+formatRateValue(psf)+' / sq.ft.'+(e.transaction==='Lease'?' / month':''));
    lines.push(url);
  }
  return lines.join('\n');
}
