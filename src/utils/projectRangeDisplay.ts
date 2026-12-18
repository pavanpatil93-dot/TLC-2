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
  const match=text.match(/^([\d,.]+)\s*(?:[-–—]|to)\s*([\d,.]+)\s*(sq\.?\s*ft\.?|sqft)?$/i);
  if(match){
    const a=Number(match[1].replace(/,/g,'')), b=Number(match[2].replace(/,/g,''));
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0||a>b)return 'Area on Request';
    if(a===b)return a.toLocaleString('en-IN')+' sq.ft.';
  }
  if(/^0(?:\.0+)?\s*(?:sq\.?\s*ft\.?|sqft)?$/i.test(text))return 'Area on Request';
  return text;
}
