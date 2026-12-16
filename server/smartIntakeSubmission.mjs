// DEV07 submission candidate: pending review only. No external writes or publication.
import {createCipheriv,createDecipheriv,randomBytes,createHmac,randomUUID} from 'node:crypto';
import {canUseIntake,openDraft,reviewIntake,validateFiles} from './smartIntakeRuntime.mjs';
import {duplicateFingerprint} from './smartIntakeCore.mjs';
export const AUTHORIZED_SHEET='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const normalized=v=>typeof v==='string'?v.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'';
const phone=v=>typeof v==='string'?v.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,''):'';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=(v,secret)=>createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(stable(v))).digest('hex');
export class IntakeSubmissionError extends Error{constructor(code,status=422){super(code);this.code=code;this.status=status;}}
const reject=(code,status)=>{throw new IntakeSubmissionError(code,status);};
function listingKey(f){return duplicateFingerprint({kind:'listing',fields:f});}
function transaction(v){return ['sale','outright','resale'].includes(normalized(v))?'Resale':['pre-leased','pre-leased sale'].includes(normalized(v))?'Pre-Leased':normalized(v)==='lease'?'Lease':null;}
export function canonicalCandidates(records,canonical){
 if(!canonical||!['properties','projects','requirements','contacts'].every(k=>Array.isArray(canonical[k])))reject('CANONICAL_READ_UNAVAILABLE',503);
 return records.map(r=>{
  const f=r.fields;
  if(r.kind==='listing'){
   const k=listingKey(f);
   return canonical.properties.some(p=>p.portfolio==='Commercial'&&k&&listingKey({project:p.projectName,location:p.location,unitNo:p.unitNumber,transaction:transaction(p.transactionType)})===k);
  }
  if(r.kind==='project')return canonical.projects.some(p=>p.division==='Commercial'&&[p.officialName,p.alternateName,p.projectName,p.name].some(n=>normalized(n)===normalized(f.project))&&normalized(p.locality??p.location)===normalized(f.location));
  // Existing contacts may legitimately post another requirement: flag for review, never merge.
  if(r.kind==='contact'||r.kind==='requirement')return canonical.contacts.some(p=>[p.phone,p.contactPhone,p.ownerPhone,p.brokerPhone,p.builderPocPhone].some(n=>phone(n)===phone(f.contactPhone))&&phone(f.contactPhone).length===10)||canonical.requirements.some(p=>phone(p.contactPhone)===phone(f.contactPhone)&&phone(f.contactPhone).length===10);
  return false;
 });
}
// Durable queue encryption is separate from expiring browser draft tokens.
export function encryptQueuePayload(payload,actor,secret){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(secret,'hex'),iv);
 cipher.setAAD(Buffer.from('tlc-intake-queue-v1:'+actor));
 const bytes=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url');
}
export function decryptQueuePayload(token,actor,secret){
 const b=Buffer.from(token,'base64url'),cipher=createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),b.subarray(0,12));
 cipher.setAAD(Buffer.from('tlc-intake-queue-v1:'+actor));cipher.setAuthTag(b.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString('utf8'));
}
export function prepareSubmission(body,p,secret,now=Date.now()){
 if(!canUseIntake(p))reject('FORBIDDEN',403);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['token','requestKey','files','associations'].includes(k))||!/^[-_a-zA-Z0-9]{16,100}$/.test(body.requestKey??''))reject('INVALID_REQUEST');
 let draft;try{draft=openDraft(body.token,p.id,secret,now);}catch{reject('INVALID_DRAFT');}
 const checked=reviewIntake(draft,draft.records.map(()=>({})),p);
 if(checked.records.some(r=>r.missing.length))reject('MISSING_REQUIRED_FIELDS');
 const files=validateFiles(body.files??[]);
 if(files.length!==draft.files.length||files.some(f=>!draft.files.some(d=>d.id===f.id&&d.sha256===f.sha256&&d.mime===f.mime&&d.name===f.name)))reject('ATTACHMENT_MISMATCH');
 const associations=body.associations??[];
 if(!Array.isArray(associations)||associations.length!==files.length)reject('ATTACHMENT_ASSOCIATION_REQUIRED');
 const seen=new Set();const covers=new Set();
 const categories=new Set(['Cover','Cabins','Workstations','Conference Room','Reception','Pantry','Washroom','Showroom Frontage','Building Elevation','Floor Plan','Brochure','Voice Note','Other']);
 for(const a of associations){
  const file=files.find(f=>f.id===a?.fileId);
  if(!file||seen.has(a.fileId)||!Number.isInteger(a.recordIndex)||a.recordIndex<0||a.recordIndex>=checked.records.length||!categories.has(a.category)||typeof a.isCover!=='boolean'||(a.isCover&&(file.kind!=='image'||covers.has(a.recordIndex)))||(file.kind==='audio'&&a.category!=='Voice Note')||(file.kind==='pdf'&&!['Brochure','Floor Plan','Other'].includes(a.category)))reject('INVALID_MEDIA_ASSOCIATION');
  seen.add(a.fileId);if(a.isCover)covers.add(a.recordIndex);
 }
 const payload={records:checked.records,files,associations:associations.map(a=>({fileId:a.fileId,recordIndex:a.recordIndex,category:a.category,isCover:a.isCover,approval:'pending'})).sort((a,b)=>a.fileId.localeCompare(b.fileId))};
 const fingerprint=digest(payload,secret);
 // Attachments remain encrypted in the private queue; never return original bytes.
 const encryptedPayload=encryptQueuePayload({...payload,attachmentBytes:(body.files??[]).map(f=>({id:f.id,base64:f.base64}))},p.id,secret);
 const recordKeys=checked.records.map(r=>{
  const f=r.fields;let k=duplicateFingerprint(r);
  if(!k&&r.kind==='contact')k=JSON.stringify(['contact',phone(f.contactPhone),normalized(f.contactType)]);
  if(!k&&r.kind==='requirement')k=JSON.stringify(['requirement',phone(f.contactPhone),normalized(f.location),f.assetType,f.transaction,f.minArea,f.maxArea,f.carpetArea,f.builtUpArea,f.minBudget,f.maxBudget,f.rent,f.salePrice]);
  return k?digest(k,secret):null;
 });
 if(recordKeys.filter(Boolean).length!==new Set(recordKeys.filter(Boolean)).size)reject('DUPLICATE_WITHIN_SUBMISSION',409);
 return {actor:p.id,requestKey:body.requestKey,fingerprint,encryptedPayload,recordKeys,records:checked.records,mediaCount:files.length,createdAt:now};
}
export function createSubmissionService({store,readCanonical,secret,sheetId}){
 if(sheetId!==AUTHORIZED_SHEET||!/^[a-fA-F0-9]{64}$/.test(secret??''))throw Error('Unauthorized intake configuration');
 return {
  async submit(body,p,now=Date.now()){
   const input=prepareSubmission(body,p,secret,now);
   // Replays should not depend on a second external read.
   const prior=await store.find(input.actor,input.requestKey);
   if(prior){if(prior.fingerprint!==input.fingerprint)reject('IDEMPOTENCY_CONFLICT',409);return prior.receipt;}
   const duplicates=canonicalCandidates(input.records,await readCanonical());
   return store.insert({...input,id:'INT-'+randomUUID(),duplicates});
  },
  async recoverRequest(requestKey,p){
   if(!canUseIntake(p))reject('FORBIDDEN',403);
   if(typeof requestKey!=='string'||!/^[-_a-zA-Z0-9]{16,100}$/.test(requestKey))reject('INVALID_REQUEST');
   const r=await store.find(p.id,requestKey);if(!r)reject('NOT_FOUND',404);return r.receipt;
  },
  async status(id,p){
   if(!canUseIntake(p))reject('FORBIDDEN',403);
   if(typeof id!=='string'||!/^INT-[a-f0-9-]{36}$/.test(id))reject('INVALID_RECEIPT');
   const r=await store.status(p.id,id);if(!r)reject('NOT_FOUND',404);return r;
  }
 };
}
