import {createHash} from 'node:crypto';
import {extractCommercialMessage,type DraftField,type MessageDraft} from './commercialMessageExtraction.js';

export type IntakeField=DraftField|'project'|'locality'|'furnishing'|'workstations'|'cabins'|'conferenceRooms'|'carParking'|'twoWheelerParking'|'maintenanceMonthlyInr'|'maintenanceBuiltUpPsf'|'maintenanceCarpetPsf'|'depositMonths'|'lockInMonths'|'escalationAnnualPct';
export interface IntakeEvidence {field:IntakeField;value:string|number;line:number;segment:number;rule:string}
export interface IntakeDraft {classification:MessageDraft['classification'];fields:Partial<Record<IntakeField,string|number>>;evidence:IntakeEvidence[];warnings:string[];completeness:{present:number;required:number;percent:number;missing:string[]};requiresReview:true}
export interface IntakeResult {status:'single'|'separated'|'review-required';drafts:IntakeDraft[];warnings:string[]}
type Fragment={text:string;line:number;segment:number};
const clean=(s:string)=>s.replace(/[०-९]/g,c=>String('०१२३४५६७८९'.indexOf(c))).replace(/[*_~]/g,'').trim();
const marker=/^(?:property|listing|option|प्रॉपर्टी|पर्याय)\s+(\d+)\s*:?\s*$/iu;
const requirement=/\b(?:required|requirement|looking for|wanted|need office|need shop)\b|पाहिजे|हवे आहे|चाहिए|जरूरत/iu;
const residential=/\b(?:flat|apartment|villa|bungalow|[12345]\s*bhk|residential)\b|फ्लॅट|फ्लैट|निवासी/iu;
const header=/^(office|shop|showroom|warehouse|godown|ऑफिस|कार्यालय|दुकान|शोरूम|गोदाम)\s+(for rent|for lease|for sale|resale|pre[- ]?leased sale|भाड्याने|किराये पर|किराए पर|विक्री|बिक्री)$/iu;
const safeLabel=(s:string)=>s.length>=2&&s.length<=100&&!/[@<>\/\\]|https?:|www\.|wa\.me|(?:\+?\d[\s().-]*){7,}|[\u0000-\u001f\u007f]/iu.test(s)&&/^[\p{L}\p{M}\p{N} .,&()'-]+$/u.test(s);
const furn:[string,RegExp][]=[['Fully Furnished',/^(?:fully furnished|furnished|पूर्ण सुसज्ज|पूर्ण फर्निश्ड|फुल्ली फर्निश्ड)$/iu],['Semi-Furnished',/^(?:semi[- ]furnished|अर्ध सुसज्ज|सेमी फर्निश्ड)$/iu],['Bare Shell',/^(?:bare shell|बेअर शेल)$/iu],['Warm Shell',/^warm shell$/iu],['Unfurnished',/^(?:unfurnished|अनफर्निश्ड)$/iu],['Plug & Play',/^plug\s*(?:&|and|n)\s*play$/iu]];
const int=(s:string)=>/^\d{1,5}$/.test(s)&&Number(s)<=10000?Number(s):null;
const duration=(s:string)=>{const m=s.match(/^(\d{1,3})\s*(months?|mths?|years?|yrs?|महिने|महीने|माह|वर्ष|साल)$/iu);if(!m)return null;const v=Number(m[1])*(/^(?:years?|yrs?|वर्ष|साल)$/iu.test(m[2])?12:1);return v>0&&v<=600?v:null;};
const amount=(s:string)=>{const r=extractCommercialMessage('Office\nLease\nMonthly rent: '+s);return typeof r.fields.monthlyRentInr==='number'?r.fields.monthlyRentInr:null;};
// Decimal INR maintenance values are kept in the explicit source basis.
function maintenanceAmount(s:string):number|null{
  const m=s.match(/^(?:₹|inr|rs\.?)?\s*(\d{1,9})(?:\.(\d{1,2}))?$/iu);
  if(m){const paise=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));return paise>0&&Number.isSafeInteger(paise)?paise/100:null;}
  return amount(s);
}
function assess(fields:IntakeDraft['fields'],classification:IntakeDraft['classification']){
  const keys=[['type',fields.type],['transaction',fields.transaction],['project',fields.project],['locality',fields.locality],['area',fields.carpetSqFt??fields.builtUpSqFt??fields.saleableSqFt],['primaryAmount',fields.transaction==='Lease'?fields.monthlyRentInr:fields.transaction==='Sale'||fields.transaction==='Pre-Leased Sale'?fields.salePriceInr:undefined]];
  if(fields.transaction==='Pre-Leased Sale')keys.push(['monthlyRentalIncome',fields.monthlyRentInr]);
  const missing=keys.filter(k=>k[1]===undefined).map(k=>String(k[0]));
  const present=classification==='commercial'?keys.length-missing.length:0;
  return {present,required:keys.length,percent:Math.round(present/keys.length*100),missing};
}
function draft(block:Fragment[]):IntakeDraft{
  const original=block.map(x=>x.text).join('\n');
  const normalized:string[]=[],map:Fragment[]=[];
  const extras:IntakeEvidence[]=[],warnings:string[]=[];
  const add=(f:Fragment,field:IntakeField,value:string|number,rule:string)=>extras.push({field,value,line:f.line,segment:f.segment,rule});
  const push=(f:Fragment,s:string)=>{normalized.push(s);map.push(f);};
  for(const f of block){
    const h=f.text.match(header);
    if(h){push(f,h[1]);push(f,h[2]);continue;}
    const m=f.text.match(/^([^:=]{1,45})\s*[:=]\s*(.+)$/u);
    const label=m?.[1].trim()||'',v=m?.[2].trim()||f.text;
    if(/^(?:project|building name|प्रकल्प|प्रोजेक्ट|परियोजना)$/iu.test(label)||/^(?:location|locality|micro-market|ठिकाण|लोकेशन|स्थान|इलाका)$/iu.test(label)){
      const field=/^(?:project|building name|प्रकल्प|प्रोजेक्ट|परियोजना)$/iu.test(label)?'project':'locality';
      if(safeLabel(v))add(f,field,v,'explicit_label');else warnings.push('invalid_'+field);
      continue;
    }
    const furniture=furn.find(([,r])=>r.test(v));
    if((!m||/^(?:furnishing|furniture|फर्निशिंग|सजावट)$/iu.test(label))&&furniture){add(f,'furnishing',furniture[0],'explicit_furnishing');continue;}
    const counts:[IntakeField,RegExp][]=[['workstations',/^(?:workstations?|seats?|ws|वर्कस्टेशन्स?|सीटें|सीट्स)$/iu],['cabins',/^(?:cabins?|केबिन|कॅबिन)$/iu],['conferenceRooms',/^(?:conference rooms?|meeting rooms?|कॉन्फरन्स रूम|कॉन्फ्रेंस रूम)$/iu],['carParking',/^(?:car parking|car parks?|कार पार्किंग)$/iu],['twoWheelerParking',/^(?:two[- ]wheeler parking|bike parking|दुचाकी पार्किंग)$/iu]];
    let recognized=false;
    for(const [field,r] of counts){
      const a=!m?f.text.match(/^(\d{1,5})\s+(.+)$/u):null;
      if((m&&r.test(label))||(a&&r.test(a[2]))){const n=int(m?v:a![1]);if(n!==null)add(f,field,n,'explicit_count');else warnings.push('invalid_'+field);recognized=true;break;}
    }
    if(recognized)continue;
    if(/^(?:lock[- ]?in|लॉक इन|लॉक-इन)$/iu.test(label)){const n=duration(v);if(n!==null)add(f,'lockInMonths',n,'explicit_duration');else warnings.push('invalid_lockInMonths');continue;}
    if(/^(?:deposit|security deposit|अनामत|डिपॉझिट|जमा राशि)$/iu.test(label)&&duration(v)!==null){add(f,'depositMonths',duration(v)!,'explicit_duration');continue;}
    if(/^(?:escalation|rent escalation|भाडेवाढ|किराया वृद्धि)$/iu.test(label)){
      const a=v.match(/^(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:per year|annually|annual|yearly|दरवर्षी|प्रतिवर्ष|सालाना)$/iu);if(a&&Number(a[1])<=50)add(f,'escalationAnnualPct',Number(a[1]),'explicit_annual_percent');else warnings.push('ambiguous_escalation');continue;
    }
    if(/^(?:maintenance|cam|देखभाल|मेंटेनन्स|मेंटेनेंस)$/iu.test(label)){
      const a=v.match(/^(.+?)\s*(?:\/|per)\s*(month|built[- ]?up\s+sqft|carpet\s+sqft)$/iu);
      if(a){const n=maintenanceAmount(a[1]),field=a[2].toLowerCase()==='month'?'maintenanceMonthlyInr':/^built/i.test(a[2])?'maintenanceBuiltUpPsf':'maintenanceCarpetPsf';if(n!==null)add(f,field,n,'explicit_maintenance_basis');else warnings.push('invalid_maintenance');}else warnings.push('ambiguous_maintenance_basis');continue;
    }
    // Common exact shorthand with explicit time or area basis only.
    if(m&&/^(?:rent|भाडे|किराया)$/iu.test(label)&&/\s*(?:\/|per)\s*(?:month|महिना|महीना)$/iu.test(v)){push(f,'Monthly rent: '+v.replace(/\s*(?:\/|per)\s*(?:month|महिना|महीना)$/iu,''));continue;}
    const areaSuffix=!m?f.text.match(/^(.+?\s+(?:sq\.?\s*ft\.?|sqft|sft|चौ\.?\s*फुट|वर्ग\s*फुट|वर्ग\s*फीट))\s+(carpet|built[- ]?up|saleable|कार्पेट)$/iu):null;
    if(areaSuffix){push(f,areaSuffix[2]+': '+areaSuffix[1]);continue;}
    push(f,f.text);
  }
  const base=extractCommercialMessage(normalized.join('\n'));
  let classification=base.classification;
  if(requirement.test(original))classification='requirement';
  else if(residential.test(original))classification=base.classification==='commercial'?'multiple-or-conflicting':'residential';
  const evidence:IntakeEvidence[]=[...base.evidence.map(e=>({...e,line:map[e.line-1].line,segment:map[e.line-1].segment})),...extras];
  const conflict=evidence.some(e=>evidence.some(x=>x.field===e.field&&x.value!==e.value));
  const repeatedProject=evidence.filter(e=>e.field==='project').length>1;
  if(conflict||repeatedProject)classification='multiple-or-conflicting';
  const fields:IntakeDraft['fields']={};
  if(classification==='commercial')for(const e of evidence)fields[e.field]=e.value;
  return {classification,fields,evidence:classification==='commercial'?evidence:[],warnings:[...new Set([...base.warnings,...warnings,...(conflict||repeatedProject?['split_or_resolve_source']:[])])],completeness:assess(fields,classification),requiresReview:true};
}
export function extractWhatsAppDrafts(raw:string):IntakeResult{
  if(typeof raw!=='string'||raw.length>12000)return {status:'review-required',drafts:[],warnings:['invalid_input']};
  const blocks:Fragment[][]=[];let current:Fragment[]=[];const seen=new Set<string>();let ambiguous=false,marked=false;
  for(const [i,line] of raw.split(/\r?\n/).entries()){
    for(const [j,part] of line.split(/[;|]/u).entries()){
      const text=clean(part);if(!text)continue;const m=text.match(marker);
      if(m){if(seen.has(m[1])||(!marked&&current.length)||marked&&!current.length)ambiguous=true;seen.add(m[1]);if(current.length)blocks.push(current);current=[];marked=true;continue;}
      current.push({text,line:i+1,segment:j+1});
    }
  }
  if(current.length)blocks.push(current);else if(marked)ambiguous=true;
  if(ambiguous||!blocks.length||blocks.length>20)return {status:'review-required',drafts:[],warnings:['ambiguous_or_excessive_blocks']};
  const drafts=blocks.map(draft);
  return {status:drafts.every(d=>d.classification==='commercial')?(drafts.length===1?'single':'separated'):'review-required',drafts,warnings:[]};
}
// Account-scoped trusted source reader. Does not create, approve or publish listings.
export interface IntakeSource {id:string;accountId:string;version:string;raw:string}
export interface IntakeReader {readOwnedSource(accountId:string,id:string):Promise<IntakeSource|null>}
export interface IntakeActor {accountId:string;active:boolean;tokenVerified:boolean;canReviewCommercialDrafts:boolean}
const token=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
export async function reviewOwnedIntake(reader:IntakeReader,actor:IntakeActor,id:string){
  if(actor.active!==true||actor.tokenVerified!==true||actor.canReviewCommercialDrafts!==true||!token.test(actor.accountId)||!token.test(id))return null;
  const s=await reader.readOwnedSource(actor.accountId,id);
  if(!s||s.id!==id||s.accountId!==actor.accountId||!token.test(s.version))return null;
  const result=extractWhatsAppDrafts(s.raw);
  const fingerprint=createHash('sha256').update(JSON.stringify([actor.accountId,id,s.version,result])).digest('hex');
  return {sourceId:id,version:s.version,fingerprint,result};
}
export async function validateIntakeSelection(reader:IntakeReader,actor:IntakeActor,selection:{sourceId:string;version:string;fingerprint:string;draftIndex:number}){
  const review=await reviewOwnedIntake(reader,actor,selection.sourceId);
  if(!review||review.version!==selection.version||review.fingerprint!==selection.fingerprint||review.result.status==='review-required'||!Number.isSafeInteger(selection.draftIndex)||selection.draftIndex<0)return null;
  const selected=review.result.drafts[selection.draftIndex];
  return selected?.classification==='commercial'?{sourceId:review.sourceId,version:review.version,draft:selected,requiresReview:true as const}:null;
}
