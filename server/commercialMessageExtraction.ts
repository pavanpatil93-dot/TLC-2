// Local deterministic draft extraction. No network, contact extraction, inferred
// availability, approval, owner identity, project mapping or publication.
export type DraftField='type'|'transaction'|'carpetSqFt'|'builtUpSqFt'|'saleableSqFt'|'monthlyRentInr'|'salePriceInr'|'depositInr';
export interface DraftEvidence {field:DraftField;value:string|number;line:number;rule:string}
export interface MessageDraft {classification:'commercial'|'residential'|'multiple-or-conflicting'|'requirement'|'unclear';fields:Partial<Record<DraftField,string|number>>;evidence:DraftEvidence[];missing:DraftField[];warnings:string[];requiresReview:true}
const digits=(s:string)=>s.replace(/[०-९]/g,c=>String('०१२३४५६७८९'.indexOf(c)));
const normalize=(s:string)=>digits(s).replace(/[*_~]/g,'').trim();
const types:[string,RegExp][]=[['Office',/^(?:office|ऑफिस|कार्यालय)$/iu],['Shop / Showroom',/^(?:shop|showroom|दुकान|शोरूम)$/iu],['Warehouse / Industrial',/^(?:warehouse|godown|गोदाम)$/iu],['Commercial Building',/^(?:commercial building|व्यावसायिक इमारत|वाणिज्यिक भवन)$/iu]];
const transactions:[string,RegExp][]=[['Lease',/^(?:lease|for rent|for lease|rent|भाड्याने|किराये पर|किराए पर)$/iu],['Sale',/^(?:sale|for sale|resale|विक्री|बिक्री)$/iu],['Pre-Leased Sale',/^(?:pre[- ]?leased sale|pre[- ]?leased|प्री लीज्ड)$/iu]];
const num='(?:\\d{1,3}(?:,\\d{2})*,\\d{3}|\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
const area=new RegExp('^('+num+')\\s*(?:sq\\.?\\s*ft\\.?|sqft|sft|चौ\\.?\\s*फुट|वर्ग\\s*फुट|वर्ग\\s*फीट)$','iu');
const money=new RegExp('^(?:₹|inr|rs\\.?|रु\\.?|रुपये)?\\s*('+num+')\\s*(lakh|lakhs|lac|lacs|लाख|crore|crores|cr|करोड़|करोड|कोटी|k|हजार)?\\s*(?:रुपये|रु\\.?)?$','iu');
function quantity(raw:string,kind:'area'|'money'):number|null{
  const m=raw.match(kind==='area'?area:money);if(!m)return null;
  const n=Number(m[1].replace(/,/g,'')),scale=(m[2]||'').toLowerCase();
  const factor=['lakh','lakhs','lac','lacs','लाख'].includes(scale)?100000:['crore','crores','cr','करोड़','करोड','कोटी'].includes(scale)?10000000:['k','हजार'].includes(scale)?1000:1;
  const v=n*factor;return Number.isFinite(v)&&v>0&&v<=1e12&&(kind==='area'||Number.isSafeInteger(v))?v:null;
}
const rules:[DraftField,RegExp,'area'|'money'][]=[
  ['carpetSqFt',/^(?:carpet(?: area)?|कार्पेट(?: एरिया)?|चटई क्षेत्रफळ)$/iu,'area'],
  ['builtUpSqFt',/^(?:built[- ]?up(?: area)?|bua|बिल्ट अप)$/iu,'area'],
  ['saleableSqFt',/^(?:saleable(?: area)?|सेलेबल)$/iu,'area'],
  ['monthlyRentInr',/^(?:monthly rent|rent per month|मासिक भाडे|मासिक किराया)$/iu,'money'],
  ['salePriceInr',/^(?:sale price|asking sale price|विक्री किंमत|बिक्री कीमत)$/iu,'money'],
  ['depositInr',/^(?:deposit|security deposit|अनामत|डिपॉझिट|जमा राशि)$/iu,'money']
];
export function extractCommercialMessage(raw:string):MessageDraft{
  const out:MessageDraft={classification:'unclear',fields:{},evidence:[],missing:[],warnings:[],requiresReview:true};
  if(typeof raw!=='string'||raw.length>12000){out.warnings.push('input_unavailable_or_too_long');return out;}
  const lines=raw.split(/\r?\n/).map(normalize);
  const combined=lines.join('\n');
  // Conservative exclusion: mixed scope and requirements are never listing drafts.
  if(/\b(?:required|requirement|looking for|wanted|need office|need shop)\b|पाहिजे|हवे आहे|चाहिए|जरूरत/iu.test(combined)){out.classification='requirement';return out;}
  const residential=/\b(?:flat|apartment|villa|bungalow|[12345]\s*bhk|residential)\b|फ्लॅट|फ्लैट|निवासी/iu.test(combined);
  const candidates:DraftEvidence[]=[];
  const blocks=lines.filter(l=>/^(?:property|listing|option|प्रॉपर्टी|पर्याय)\s*\d+\b/iu.test(l));
  function add(field:DraftField,value:string|number,line:number,rule:string){candidates.push({field,value,line,rule});}
  for(let i=0;i<lines.length;i++){
    const line=lines[i],m=line.match(/^([^:=]{1,45})\s*[:=]\s*(.+)$/u);
    const label=m?.[1].trim()||'',value=m?.[2].trim()||line;
    if(!m||/^(?:type|property type|प्रकार|संपत्ति प्रकार)$/iu.test(label))for(const [v,r] of types)if(r.test(value))add('type',v,i+1,'explicit_type');
    if(!m||/^(?:transaction|purpose|व्यवहार|उद्देश)$/iu.test(label))for(const [v,r] of transactions)if(r.test(value))add('transaction',v,i+1,'explicit_transaction');
    if(m)for(const [field,r,kind] of rules)if(r.test(label)){const n=quantity(value,kind);if(n===null)out.warnings.push('ambiguous_or_invalid_'+field);else add(field,n,i+1,'explicit_'+kind);}
  }
  const hasCommercial=candidates.some(c=>c.field==='type');
  if(residential){out.classification=hasCommercial?'multiple-or-conflicting':'residential';return out;}
  const conflict=candidates.some(c=>candidates.some(d=>d.field===c.field&&d.value!==c.value));
  const repeatedIdentity=['type','transaction'].some(f=>candidates.filter(c=>c.field===f).length>1);
  if(blocks.length>1||conflict||repeatedIdentity){out.classification='multiple-or-conflicting';out.warnings.push('split_or_resolve_source');return out;}
  if(!hasCommercial){out.warnings.push('commercial_type_not_explicit');return out;}
  out.classification='commercial';
  for(const c of candidates){out.fields[c.field]=c.value;out.evidence.push(c);}
  const required:DraftField[]=['type','transaction'];
  if(!out.fields.carpetSqFt&&!out.fields.builtUpSqFt&&!out.fields.saleableSqFt)out.warnings.push('explicit_area_basis_missing');
  if(out.fields.transaction==='Lease')required.push('monthlyRentInr');
  if(out.fields.transaction==='Sale'||out.fields.transaction==='Pre-Leased Sale')required.push('salePriceInr');
  if(out.fields.transaction==='Pre-Leased Sale')required.push('monthlyRentInr');
  if(out.fields.transaction==='Lease'&&out.fields.salePriceInr||out.fields.transaction==='Sale'&&out.fields.monthlyRentInr){out.warnings.push('price_transaction_conflict');out.classification='multiple-or-conflicting';out.fields={};out.evidence=[];return out;}
  out.missing=required.filter(f=>out.fields[f]===undefined);
  // Evidence is a line locator and normalized value, not a raw line/contact.
  return out;
}
