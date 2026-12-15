import { ArchiveStatus, AvailabilityStatus, InventoryTab, UserRole, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { isVerifiedPublicAvailable } from './projections.js';
import { canonicalShortlistCode, COMBINED_SHORTLIST_LIMIT, uniqueShortlistInventory } from '../src/utils/publicShortlist.js';
const COMMERCIAL_TABS=new Set([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
export type CombinedSelectionKind='Site Visit'|'Property Enquiry';
type TrustedReferral={refToken:string;brokerId:string};
export interface CombinedSelectionContext{
  /** Supplied by authenticated middleware, never from request JSON. */
  principal:AuthenticatedPrincipal|null;
  /** Supplied by existing server referral verification, not client claims. */
  referral:TrustedReferral|null;
  /** Authoritative current inventory from the server repository, including duplicates. */
  inventory:readonly PropertyItem[];
}
type Target={propertyId:string;propertyCode:string;projectId:string|null;ownerAccountId:string|null};
type Result={ok:true;kind:CombinedSelectionKind;requesterAccountId:string|null;referringBrokerId:string|null;targets:Target[]}|{ok:false;code:'INVALID_SELECTION'|'CONSENT_REQUIRED'|'UNAUTHORIZED'|'REFERRAL_INVALID'|'INELIGIBLE_SELECTION'};
const invalid=(code:Extract<Result,{ok:false}>['code']):Result=>({ok:false,code});
/** Pure validation of the selection envelope, not a full enquiry DTO or route.
 * Caller must separately validate contact details, enforce rate limiting and
 * recheck eligibility within the atomic persistence boundary. No writes here.
 * For GIA, the caller additionally applies the existing mandate selector.
 */
export function validateCombinedShortlistSelection(input:unknown,ctx:CombinedSelectionContext):Result{
  if(!input||typeof input!=='object'||Array.isArray(input))return invalid('INVALID_SELECTION');
  const body=input as Record<string,unknown>;
  if(Object.keys(body).some(k=>!['kind','propertyIds','contactConsent','refToken'].includes(k)))return invalid('INVALID_SELECTION');
  if(body.contactConsent!==true)return invalid('CONSENT_REQUIRED');
  if(body.kind!=='Site Visit'&&body.kind!=='Property Enquiry')return invalid('INVALID_SELECTION');
  if(ctx.principal&&(ctx.principal.tokenVerified!==true||ctx.principal.status!=='Active'||!ctx.principal.id||ctx.principal.role===UserRole.READ_ONLY||ctx.principal.role===UserRole.GUEST||/^(?:PUBLIC-WEB|REF:)/i.test(ctx.principal.id)))return invalid('UNAUTHORIZED');
  if(body.refToken!==undefined&&(typeof body.refToken!=='string'||!body.refToken||body.refToken.length>4096||!ctx.referral||ctx.referral.refToken!==body.refToken||!ctx.referral.brokerId))return invalid('REFERRAL_INVALID');
  const raw=body.propertyIds;
  if(!Array.isArray(raw)||raw.length<2||raw.length>COMBINED_SHORTLIST_LIMIT||raw.some(id=>typeof id!=='string'||!id.trim()||id!==id.trim()||id.length>128))return invalid('INVALID_SELECTION');
  const ids=raw as string[];
  if(new Set(ids).size!==ids.length)return invalid('INVALID_SELECTION');
  const byId=new Map(uniqueShortlistInventory(ctx.inventory).map(p=>[p.id,p]));
  const targets:Target[]=[];
  for(const id of ids){
    const p=byId.get(id);
    if(!p||!COMMERCIAL_TABS.has(p.tab)||p.archiveStatus!==ArchiveStatus.ACTIVE||p.verificationStatus!==VerificationStatus.VERIFIED||p.availabilityStatus!==AvailabilityStatus.AVAILABLE||!isVerifiedPublicAvailable(p)||!Number.isFinite(p.priceOrRent)||![p.carpetAreaSqFt,p.builtUpAreaSqFt,p.saleableAreaSqFt].some(a=>typeof a==='number'&&Number.isFinite(a)&&a>0))return invalid('INELIGIBLE_SELECTION');
    targets.push({propertyId:p.id,propertyCode:canonicalShortlistCode(p.propertyCode)!,projectId:p.projectId||null,ownerAccountId:p.submittedById||null});
  }
  return {ok:true,kind:body.kind,requesterAccountId:ctx.principal?.id??null,referringBrokerId:body.refToken===undefined?null:ctx.referral!.brokerId,targets};
}
