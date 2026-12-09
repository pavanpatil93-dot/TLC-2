import "server-only";
import { floors, furnishingOptions, parseListingAmount, unitPattern, validPossessionDate, zones } from "../listing-intake";
export type PropertyDraft={projectId:string|null;propertyCode:string|null;unitNumber:string|null;assetType:string;transactionType:string;carpetSqFt:number|null;builtupSqFt:number|null;askingRentInr:number|null;askingPriceInr:number|null;furnishing:string|null};
export const residentialAssets = ["apartment", "penthouse", "villa", "bungalow", "residential_plot"];
export function safeText(v:unknown,max=200){return typeof v==="string"?v.trim().slice(0,max):"";}
export function safeAmount(v:unknown,max=100000000000){if(v===null||v===undefined||v==="")return null;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=max?Math.round(n*100)/100:null;}
export function propertyDraft(raw:unknown):{value?:PropertyDraft;error?:string}{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {error:"INVALID_BODY"};
 const x=raw as Record<string,unknown>;
 const assetType=safeText(x.assetType,40).toLowerCase(),transactionType=safeText(x.transactionType,30).toLowerCase();
 if(!["office","shop","showroom","warehouse","commercial_land","other"].includes(assetType))return {error:"INVALID_ASSET_TYPE"};
 if(!["lease","sale","pre_leased_sale"].includes(transactionType))return {error:"INVALID_TRANSACTION_TYPE"};
 const code=safeText(x.propertyCode,80);const projectId=safeText(x.projectId,40);
 if(projectId&&!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(projectId))return {error:"INVALID_PROJECT_ID"};
 for(const field of ["carpetSqFt","builtupSqFt","askingRentInr","askingPriceInr"]){if(x[field]!==null&&x[field]!==undefined&&x[field]!==""&&safeAmount(x[field])===null)return {error:"INVALID_"+field.toUpperCase()};}
 if(!code||code.length>80)return {error:"PROPERTY_CODE_REQUIRED"};
 const carpetSqFt=safeAmount(x.carpetSqFt);const builtupSqFt=safeAmount(x.builtupSqFt);
 if((carpetSqFt!==null&&carpetSqFt<=0)||(builtupSqFt!==null&&builtupSqFt<=0))return {error:"INVALID_AREA"};
 const value={projectId:projectId||null,propertyCode:code,unitNumber:safeText(x.unitNumber,60)||null,assetType,transactionType,carpetSqFt,builtupSqFt,askingRentInr:safeAmount(x.askingRentInr),askingPriceInr:safeAmount(x.askingPriceInr),furnishing:safeText(x.furnishing,120)||null};
 if(transactionType==="lease"&&value.askingPriceInr!==null)return {error:"LEASE_PRICE_NOT_APPLICABLE"};
 return {value};
}
export function submissionDraft(raw:unknown, strict = false):{value?:Record<string,unknown>;error?:string}{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {error:"INVALID_BODY"};
 const x=raw as Record<string,unknown>;
 const projectName=safeText(x.projectName,180),location=safeText(x.location,150),assetType=safeText(x.assetType,40).toLowerCase(),transactionType=safeText(x.transactionType,30).toLowerCase();
 if(projectName.length<3||location.length<3)return {error:"PROJECT_AND_LOCATION_REQUIRED"};
 const residential = residentialAssets.includes(assetType);
 if(!residential&&!["office","shop","showroom","warehouse","commercial_land","other"].includes(assetType))return {error:"INVALID_ASSET_TYPE"};
 if(!["lease","sale","pre_leased_sale"].includes(transactionType)||(residential&&transactionType==="pre_leased_sale"))return {error:"INVALID_TRANSACTION"};
 const configuration=safeText(x.configuration,60);
 if(residential&&!configuration)return {error:"CONFIGURATION_REQUIRED"};
 for(const k of ["carpetSqFt","builtupSqFt","askingRentInr","askingPriceInr"]){if(x[k]!==null&&x[k]!==undefined&&x[k]!==""&&parseListingAmount(x[k])===null)return {error:"INVALID_"+k.toUpperCase()};}
 const value={projectName,location,assetType,transactionType,configuration,unitNumber:safeText(x.unitNumber,60),floor:safeText(x.floor,60),carpetSqFt:parseListingAmount(x.carpetSqFt),builtupSqFt:parseListingAmount(x.builtupSqFt),askingRentInr:parseListingAmount(x.askingRentInr),askingPriceInr:parseListingAmount(x.askingPriceInr),description:safeText(x.description,1000),ownerContactConsent:x.ownerContactConsent===true};
 const office = assetType === "office";
 const retail = ["shop", "showroom"].includes(assetType);
 const lease = transactionType === "lease";
 const preLeased = transactionType === "pre_leased_sale";
 const keys = ["zone","furnishing","parking","availability",
  ...(office ? ["workstations","cabins","conferenceRooms","powerBackup","washrooms"] : []),
  ...(retail ? ["frontage"] : []),
  ...(lease || preLeased ? ["maintenance","deposit"] : []),
  ...(preLeased ? ["tenantProfile","tenantRent","leaseTerm","lockIn","escalation"] : [])];
 const details = Object.fromEntries(keys.map(key => [key, typeof x[key] === "number" ? String(x[key]) : safeText(x[key], 120)]));
 if (strict) {
  if (x.unitNumber && (typeof x.unitNumber !== "string" || !new RegExp("^" + unitPattern + "$").test(x.unitNumber.trim()))) return {error:"Enter a valid private unit number using letters, numbers, spaces, hyphens or slashes."};
  if (value.floor && !floors.includes(value.floor)) return {error:"Select a floor from the list."};
  if (details.zone && !zones.some(zone => zone === details.zone)) return {error:"Select a valid Pune zone."};
  if (details.availability && !validPossessionDate(details.availability)) return {error:"Select a valid possession date."};
  if (details.furnishing && !furnishingOptions(assetType).includes(details.furnishing)) return {error:"Select a fit-out for this property type."};
  for (const key of ["parking","workstations","cabins","conferenceRooms","washrooms"]) {
   if (details[key] && !/^\d{1,5}$/.test(details[key])) return {error:"Enter whole numbers for parking and office room counts."};
  }
  if (details.frontage && !(Number(details.frontage) > 0 && parseListingAmount(details.frontage))) return {error:"Enter frontage in feet as a number greater than zero."};
  for (const [key, label] of [["tenantRent", "current monthly rent"], ["maintenance", "monthly maintenance"], ["deposit", "total security deposit"]]) {
   if (details[key] && parseListingAmount(details[key]) === null) return {error:`Enter the ${label} in rupees.`};
  }
 }
 if (!(value.carpetSqFt && value.carpetSqFt > 0) && !(value.builtupSqFt && value.builtupSqFt > 0)) return {error:"AREA_REQUIRED"};
 const asking = transactionType === "lease" ? value.askingRentInr : value.askingPriceInr;
 if (!asking || asking <= 0) return {error:"ASKING_AMOUNT_REQUIRED"};
 if(!value.ownerContactConsent)return {error:"OWNER_AUTHORITY_CONFIRMATION_REQUIRED"};
 return {value:{...value,...details}};
}
