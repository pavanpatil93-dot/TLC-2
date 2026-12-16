// Server-side adapter: visibility must come from trusted publication policy.
export function publicPrice(amount: number, builtUp: number | null, visibility: unknown) {
  if (visibility === 'on-request') return { priceMode: 'on-request', priceOrRent: null, builtUpPsf: null };
  if (visibility !== 'public' || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) return null;
  return { priceMode: 'public', priceOrRent: amount, builtUpPsf: typeof builtUp === 'number' && Number.isFinite(builtUp) && builtUp > 0 && Number.isFinite(amount/builtUp) ? amount/builtUp : null };
}
export function matchesBudget(price: ReturnType<typeof publicPrice>, min:number|null=null, max:number|null=null) {
  if (!price) return false;
  if ([min,max].some(v=>v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0)) || (min!==null&&max!==null&&min>max)) return false;
  if(min===null&&max===null) return true;
  return price.priceMode==='public' && price.priceOrRent!==null && (min===null||price.priceOrRent>=min) && (max===null||price.priceOrRent<=max);
}
export function priceLabel(price: ReturnType<typeof publicPrice>) {
  if (!price) return null;
  return price.priceMode==='on-request'||price.priceOrRent===null?'Price on Request':`₹${new Intl.NumberFormat('en-IN').format(price.priceOrRent)}`;
}

// Only pre-policy records default to public. An unrecognised policy never exposes amounts.
export function isPricePrivate(item:{priceMode?:unknown}):boolean {
  return Object.hasOwn(item,'priceMode') && item.priceMode!=='public';
}
