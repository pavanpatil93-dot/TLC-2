/** Independent developer-stock and secondary-market routing. No project is
 * removed from discovery because primary developer stock is sold out.
 * Inputs must be from current verified server-side project/POC records;
 * never infer stock status from construction status or missing listings.
 */
export type StockState='available'|'sold_out'|'unknown';
export type Intent='developer_purchase'|'lease'|'resale'|'prelease'|'general';
type Project={id:string;division:string;discoverable:boolean;developerStock:StockState};
type Poc={contactId:string;projectId:string;active:boolean;verified:boolean;authorized:boolean;primary:boolean};
export function projectEnquiryRoute(project:Project,pocs:readonly Poc[],intent:Intent){
 if(project.division!=='Commercial'||project.discoverable!==true)return {destination:'unavailable' as const,representativeId:null};
 const tlc={destination:'tlc' as const,representativeId:null};
 if(intent!=='developer_purchase'||project.developerStock!=='available')return tlc;
 const eligible=pocs.filter(p=>p.projectId===project.id&&p.active===true&&p.verified===true&&p.authorized===true&&typeof p.contactId==='string'&&p.contactId.trim()===p.contactId&&p.contactId.length>0);
 const primary=eligible.filter(p=>p.primary===true);
 const selected=primary.length===1?primary[0]:primary.length===0&&eligible.length===1?eligible[0]:null;
 return selected?{destination:'developer_assisted' as const,representativeId:selected.contactId}:tlc;
}
// developer_assisted means TLC retains intake and broker attribution; no client
// data is disclosed without separate recipient/project-specific consent.
export function projectDiscoveryActions(project:Project){
 if(project.division!=='Commercial'||project.discoverable!==true)return [];
 return [...(project.developerStock==='available'?['Developer inventory']:project.developerStock==='unknown'?['Request developer availability']:[]),'Find lease inventory','Find resale inventory','Find pre-leased inventory','Request property from TLC'];
}
