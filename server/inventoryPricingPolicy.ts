/** Pure policy for server-owned commercial asking amounts. No mutation or API wiring. */
export type CommercialPriceKind = 'lease'|'sale'|'pre-leased';
type Amounts = {priceOrRent:number;priceSale:number|null;rent:number|null;askingPriceUnit:'INR'};
export type PriceDecision = {ok:true;amounts:Amounts}|{ok:false;reason:string};
type Input = Record<string,unknown>;
const owns=(o:Input,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER;
const kinds:readonly CommercialPriceKind[]=['lease','sale','pre-leased'];
export function isWithinRoundingTolerance(
  a: number,
  b: number,
  toleranceRatio = 0.02
): boolean {
  if (!positive(a) || !positive(b)) return false;
  return Math.abs(a - b) / Math.max(a, b) <= toleranceRatio;
}
// kind and unitEvidence must be resolved from trusted server context, never a client marker.
// This policy treats INR inputs as literal rupees, and never guesses lakhs/crores.
export function validateCommercialAskingPrice(kind:CommercialPriceKind,raw:unknown,unitEvidence:'INR'|'unresolved'):PriceDecision {
  const reject=(reason:string):PriceDecision=>({ok:false,reason});
  if(!kinds.includes(kind)||!raw||typeof raw!=='object'||Array.isArray(raw))return reject('invalid-input');
  if(unitEvidence!=='INR')return reject('unresolved-unit');
  const input=raw as Input;
  // Marker is server owned; a forged or echoed client value is not evidence.
  if(owns(input,'askingPriceUnit'))return reject('client-unit-marker');
  const primary=kind==='lease'?'rent':'priceSale';
  const secondary=kind==='lease'?'priceSale':'rent';
  if(!positive(input.priceOrRent))return reject('invalid-primary-amount');
  const amount=input.priceOrRent;
  if(owns(input,primary)&&(!positive(input[primary])||!isWithinRoundingTolerance(input[primary],amount,0.02)))return reject('conflicting-primary-amount');
  if(owns(input,'areaSqFt')&&owns(input,'psf')&&positive(input.areaSqFt)&&positive(input.psf)){
    if(!isWithinRoundingTolerance(input.areaSqFt*input.psf,amount,0.02))return reject('conflicting-psf-amount');
  }
  if(kind!=='pre-leased'&&owns(input,secondary)&&input[secondary]!==null)return reject('unexpected-secondary-amount');
  let monthlyRent:number|null=null;
  if(kind==='pre-leased'&&owns(input,'rent')&&input.rent!==null){
    if(!positive(input.rent))return reject('invalid-existing-rent');
    monthlyRent=input.rent;
  }
  return {ok:true,amounts:{priceOrRent:amount,priceSale:kind==='lease'?null:amount,
    rent:kind==='lease'?amount:monthlyRent,askingPriceUnit:'INR'}};
}
export type BudgetDecision = 'within-budget'|'outside-budget'|'unknown-price'|'invalid-budget'|'transaction-mismatch';
export function evaluateCommercialBudget(requestKind:CommercialPriceKind,propertyKind:CommercialPriceKind,
  trustedAmounts:PriceDecision,min:number|null,max:number|null):BudgetDecision {
  if(!kinds.includes(requestKind)||!kinds.includes(propertyKind)||requestKind!==propertyKind)return 'transaction-mismatch';
  if((min!==null&&!positive(min))||(max!==null&&!positive(max))||
      (min!==null&&max!==null&&min>max)||(min===null&&max===null))return 'invalid-budget';
  if(!trustedAmounts.ok)return 'unknown-price';
  const {priceOrRent,priceSale,rent,askingPriceUnit}=trustedAmounts.amounts;
  if(askingPriceUnit!=='INR'||!positive(priceOrRent)||
      (propertyKind==='lease'?(rent!==priceOrRent||priceSale!==null):
        (priceSale!==priceOrRent||(propertyKind==='sale'&&rent!==null)||
         (propertyKind==='pre-leased'&&rent!==null&&!positive(rent)))))return 'unknown-price';
  return (min===null||priceOrRent>=min)&&(max===null||priceOrRent<=max)?'within-budget':'outside-budget';
}
