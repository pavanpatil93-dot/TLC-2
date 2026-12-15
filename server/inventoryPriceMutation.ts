import { validateCommercialAskingPrice, type CommercialPriceKind, type PriceDecision } from './inventoryPricingPolicy.js';
type Input=Record<string,unknown>;
const own=(o:Input,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=(v:unknown):v is Input=>!!v&&typeof v==='object'&&!Array.isArray(v);
const priceKeys=['priceOrRent','priceSale','rent'] as const;
export interface StoredPriceIdentity {
  id:string; propertyCode:string; version:string; kind:CommercialPriceKind;
  priceOrRent:number; priceSale:number|null; rent:number|null;
  askingPriceUnit?:'INR';
}
export interface TrustedPriceContext {
  // From authenticated route/account and controlled INR form or verified evidence.
  // Never populated using raw body provenance/role/identity fields.
  active:boolean; canEdit:boolean; canReverify:boolean;
  kind:CommercialPriceKind; explicitINR:boolean;
}
export type MutationResult={ok:true;price:Extract<PriceDecision,{ok:true}>;expectedVersion?:string;id?:string;propertyCode?:string}|{ok:false;reason:string};
const reject=(reason:string):MutationResult=>({ok:false,reason});
function priceOnly(raw:unknown):raw is Input {
  return obj(raw)&&Object.keys(raw).every(k=>priceKeys.includes(k as typeof priceKeys[number]));
}
export function preparePriceSubmission(ctx:TrustedPriceContext,raw:unknown):MutationResult{
  if(!ctx.active||!ctx.canEdit)return reject('forbidden');
  if(!priceOnly(raw))return reject('untrusted-or-unknown-field');
  const price=validateCommercialAskingPrice(ctx.kind,raw,ctx.explicitINR?'INR':'unresolved');
  return price.ok?{ok:true,price}:reject(price.reason);
}
// Isolated price slice; callers must handle non-price fields using other allowlists.
// A primary-only patch updates its mirror instead of retaining a stale value.
export function preparePricePatch(ctx:TrustedPriceContext,current:StoredPriceIdentity,expectedVersion:string,
  raw:unknown,mode:'edit'|'reverify'):MutationResult{
  if(!ctx.active||!ctx.canEdit||(mode==='reverify'&&!ctx.canReverify))return reject('forbidden');
  if(!current.id||!current.propertyCode||!expectedVersion||current.version!==expectedVersion||current.kind!==ctx.kind)
    return reject('identity-or-version-conflict');
  if(!priceOnly(raw))return reject('untrusted-or-unknown-field');
  const changed=Object.keys(raw).length>0;
  if(changed&&!ctx.explicitINR)return reject('unresolved-unit');
  const primary=ctx.kind==='lease'?'rent':'priceSale';
  // Changing mirror alone is not a price update. Require explicit primary input.
  if(own(raw,primary)&&!own(raw,'priceOrRent'))return reject('primary-amount-required');
  if(!own(raw,'priceOrRent')&&current.askingPriceUnit!=='INR')return reject('unresolved-existing-unit');
  const next:Input={priceOrRent:own(raw,'priceOrRent')?raw.priceOrRent:current.priceOrRent};
  next[primary]=own(raw,primary)?raw[primary]:own(raw,'priceOrRent')?raw.priceOrRent:current[primary];
  const secondary=ctx.kind==='lease'?'priceSale':'rent';
  next[secondary]=own(raw,secondary)?raw[secondary]:current[secondary];
  const price=validateCommercialAskingPrice(ctx.kind,next,'INR');
  return price.ok?{ok:true,price,expectedVersion,id:current.id,propertyCode:current.propertyCode}:reject(price.reason);
}
export function confirmsPersistedPrice(proposal:Extract<MutationResult,{ok:true}>,saved:StoredPriceIdentity,expectedKind:CommercialPriceKind):boolean{
  const a=proposal.price.amounts;
  return (!proposal.id||saved.id===proposal.id)&&(!proposal.propertyCode||saved.propertyCode===proposal.propertyCode)&&saved.kind===expectedKind&&
    (!proposal.expectedVersion||Boolean(saved.version)&&saved.version!==proposal.expectedVersion)&&
    saved.priceOrRent===a.priceOrRent&&saved.priceSale===a.priceSale&&saved.rent===a.rent&&saved.askingPriceUnit==='INR';
}
