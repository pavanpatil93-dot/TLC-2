import type { PropertyItem } from '../src/types/tlc.js';
import { randomUUID } from 'node:crypto';

const opposite = {
  'Off Lease':'Off Out', 'Off Out':'Off Lease',
  'Shop Lease':'Shop Out', 'Shop Out':'Shop Lease'
} as const;

// Only terms for the opposite transaction come from the second panel.
// Identity, actor, location, physical specifications and media come from the reviewed input.
export function pairedListing(first:PropertyItem, input:unknown):PropertyItem|null {
  if(!input || typeof input!=='object' || Array.isArray(input) ||
    first.portfolio!=='Commercial' || !Object.hasOwn(opposite,first.tab) ||
    first.approvalStatus!=='Pending Review' || !(first.priceOrRent>0)) return null;
  const tab=opposite[first.tab as keyof typeof opposite] as PropertyItem['tab'];
  const sale=tab==='Off Out'||tab==='Shop Out';
  if(first.transactionType!==(sale?'Lease':'Sale')) return null;
  const terms=input as Record<string,unknown>;
  const amount=terms.amount;
  const keys=sale ? ['amount','possession','negotiable','parkingIncluded','maintenanceIncluded','notes']
    : ['amount','possession','depositText','lockInMonths','escalationText','notes'];
  if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<=(sale?500:0)) return null;
  for(const [key,value] of Object.entries(terms)){
    if(!keys.includes(key)) return null;
    if(key==='amount') continue;
    if(typeof value!=='string'||value.length>400||/[\x00-\x1f]/.test(value)) return null;
    if(['negotiable','parkingIncluded','maintenanceIncluded'].includes(key)&&!['Yes','No'].includes(value)) return null;
    if(key==='lockInMonths'&&!/^\d{1,3}$/.test(value))return null;
  }
  const id='prop-'+randomUUID();
  const propertyCode=first.propertyCode.slice(0,-1)+(sale?'S':'L');
  const notes=[['Negotiable',terms.negotiable],['Parking included',terms.parkingIncluded],
    ['Maintenance included',terms.maintenanceIncluded]].filter(([,v])=>v).map(([k,v])=>k+': '+v);
  if(terms.notes)notes.push(String(terms.notes));
  return {...first,id,propertyCode,tab,subType:tab,transactionType:sale?'Sale':'Lease',
    priceOrRent:amount,priceSale:sale?amount:null,rent:sale?null:amount,
    askingPriceUnit:'INR',deposit:null,depositText:terms.depositText as string|undefined,
    lockInMonths:terms.lockInMonths?Number(terms.lockInMonths):undefined,
    escalationText:terms.escalationText as string|undefined,leaseTenureMonths:null,
    rentFreeDays:null,noticePeriodMonths:undefined,stampDutyPercent:null,
    agreementValue:undefined,tenantName:undefined,roiPercent:null,maintenanceText:undefined,
    gstApplicable:undefined,gstIncluded:undefined,maintenanceBasis:undefined,maintenanceAmount:undefined,remarks:notes.join(' · '),possession:String(terms.possession??''),
    images:[],mediaItems:first.mediaItems?.map(m=>({...m,id:'media-'+randomUUID(),
      propertyId:id,propertyCode,approvedForPublic:false,approvalStatus:'Pending Review' as const}))};
}
