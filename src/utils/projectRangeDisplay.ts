import { isSuspiciousBuiltUpRate } from './rateValidation.js';
// Presentation only: do not change the source inventory.
export function positiveRange(values: readonly number[], format: (n:number)=>string): string|null {
  const positive=values.filter(v=>Number.isFinite(v)&&v>0);
  if(!positive.length)return null;
  const low=Math.min(...positive),high=Math.max(...positive);
  return low===high?format(low):format(low)+' – '+format(high);
}
export function projectAreaDisplay(value: string|undefined):string {
  const text=value?.trim()||'';
  if(!text)return 'Area on Request';
  const bare=text.match(/^([\d,.]+)\s*(?:sq\.?\s*ft\.?|sqft)?$/i);
  if(bare){
    const n=Number(bare[1].replace(/,/g,''));
    if(!Number.isFinite(n)||n<50)return 'Area on Request';
  }
  const match=text.match(/^([\d,.]+)\s*(?:[-–—]|to)\s*([\d,.]+)\s*(sq\.?\s*ft\.?|sqft)?$/i);
  if(match){
    const a=Number(match[1].replace(/,/g,'')), b=Number(match[2].replace(/,/g,''));
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0||a>b||b<50)return 'Area on Request';
    if(a===b)return a.toLocaleString('en-IN')+' sq.ft.';
  }
  if(/^0(?:\.0+)?\s*(?:sq\.?\s*ft\.?|sqft)?$/i.test(text))return 'Area on Request';
  return text;
}

// A mixed or extreme asking-rate range must never be presented as a reliable rate.
// Keep the underlying inventory unchanged; staff must confirm the original rate/area.
export function projectLeaseRateDisplay(values: readonly number[]): string | null {
  if (values.some(rate=>isSuspiciousBuiltUpRate(rate,true))) return 'Rate pending verification';
  const range=positiveRange(values,n=>'₹'+Math.round(n).toLocaleString('en-IN'));
  return range ? range+'/sq.ft. (Built-up)' : null;
}
