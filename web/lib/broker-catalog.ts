import {createHash} from "node:crypto";
import {approvalAllows,publicPayloadDigest,type PublicationApproval} from "./publication-approval";
import type {PublicListing} from "./public-inventory";

export type BrokerCategory="office"|"retail"|"restaurant"|"warehouse"|"residential"|"commercial";
export type BrokerListing={ref:string;project:string;location:string;category:BrokerCategory;transaction:"lease"|"sale";carpet:number|null;saleable:number|null;price:number;fitout:string|null;underConstruction:boolean;reportedRent:number|null;grossYield:number|null;loading:number|null;carpetRate:number|null;saleableRate:number|null};
const positive=(x:unknown,max=1e12):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=max;
const text=(v:unknown):string|null=>typeof v==="string"&&v.trim().length>0&&v.length<=120&&!/[@<>{}\r\n]|https?:|www\.|(?:\d[\s()+.-]*){10,}|(?:unit|office|shop|flat)\s*(?:no\.?|#)\s*\w+/i.test(v)?v.trim():null;
const category=(p:PublicListing):BrokerCategory=>{if(p.type==="residential")return "residential";const a=(p.assetType||"").toLowerCase();if(/restaurant|f&b|cafe|food/.test(a))return "restaurant";if(/shop|showroom|retail/.test(a))return "retail";if(/warehouse|industrial|godown/.test(a))return "warehouse";if(/office|workspace|co-working|coworking/.test(a))return "office";return "commercial";};
const fit=(v:unknown):string|null=>{if(typeof v!=="string")return null;const s=v.toLowerCase().trim().replace(/[-_]/g," ");if(["fully furnished","furnished","plug and play","plug & play"].includes(s))return "Furnished";if(["warm shell","warm shell office"].includes(s))return "Warm shell";if(["bare shell","unfurnished"].includes(s))return "Unfurnished";if(["semi furnished","partly furnished"].includes(s))return "Semi-furnished";return null;};
function projectBrokerFields(p:PublicListing,digest:string):BrokerListing|null{
 if(!positive(p.priceInr)||p.priceIsStandard||p.areaIsStandard||!["lease","sale"].includes(p.transaction)||!["lease","resale","residential"].includes(p.type))return null;
 if(!/^(Commercial Lease Inventory|Commercial Resale Inventory|Residential Under Construction|Residential Resale|Residential Rentals):[A-Za-z0-9_-]{1,64}$/.test(p.id)||/:TEST[-_]/i.test(p.id))return null;
 if((p.type==="lease"&&p.transaction!=="lease")||(p.type==="resale"&&p.transaction!=="sale"))return null;
 const project=text(p.projectName||p.title),location=text(p.location);if(!project||!location)return null;
 const carpet=positive(p.areaSqFt,1e8)&&!p.carpetEstimated?p.areaSqFt:null;
 const saleable=positive(p.builtUpSqFt,1e8)&&!p.builtUpEstimated?p.builtUpSqFt:null;
 if(carpet===null&&saleable===null)return null;
 const reportedRent=p.transaction==="sale"&&p.isPreLeased===true&&positive(p.currentRentInr)?p.currentRentInr:null;
 // Digest-bound reference deliberately changes if the approved payload changes; never expose the source ID.
 const ref="b-"+createHash("sha256").update("tlc-broker-v1:"+digest).digest("hex").slice(0,32);
 return {ref,project,location,category:category(p),transaction:p.transaction,carpet,saleable,price:p.priceInr,fitout:p.furnishingIsStandard?null:fit(p.furnishing),underConstruction:p.isUnderConstruction===true,reportedRent,grossYield:reportedRent===null?null:reportedRent*1200/p.priceInr,loading:carpet!==null&&saleable!==null&&saleable>=carpet?(saleable/carpet-1)*100:null,carpetRate:carpet===null?null:p.priceInr/carpet,saleableRate:saleable===null?null:p.priceInr/saleable};
}
// Candidate review is not a publication decision. Keep the review result server/operator-only.
export function reviewBrokerCandidate(p:PublicListing){
 const digest=publicPayloadDigest(p);
 const projection=projectBrokerFields(p,digest);
 if(!projection)return null;
 return {propertyKey:p.id,payloadDigest:digest,reviewStatus:"requires_explicit_external_share_approval" as const,projection};
}
export function toBrokerListing(p:PublicListing,a:PublicationApproval|undefined,now=Date.now()):BrokerListing|null{
 if(!a||!approvalAllows(p,a,now))return null;
 return projectBrokerFields(p,a.payload_sha256);
}
export function brokerCatalog(rows:PublicListing[],approvals:PublicationApproval[],now=Date.now()):BrokerListing[]{
 const map=new Map<string,PublicationApproval>();const duplicate=new Set<string>();
 for(const a of approvals){if(map.has(a.property_key))duplicate.add(a.property_key);map.set(a.property_key,a);}
 const refs=new Set<string>();const result:BrokerListing[]=[];
 for(const p of rows){if(duplicate.has(p.id))continue;const b=toBrokerListing(p,map.get(p.id),now);if(b&&!refs.has(b.ref)){refs.add(b.ref);result.push(b);}}
 return result.sort((a,b)=>a.project.localeCompare(b.project,"en")||a.ref.localeCompare(b.ref));
}
