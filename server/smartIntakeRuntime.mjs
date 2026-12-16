import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {validateDraft,missingQuestions,builtUpPsf,duplicateFingerprint} from './smartIntakeCore.mjs';
import {parsePrivateIntakeText} from './smartIntakePrivateText.mjs';
const roles=new Set(['Registered Client','Property Owner','Broker','Developer','Admin','Super Administrator','Sales Executive','Inventory Manager','Commercial Manager']);
const kinds=new Set(['listing','requirement','project','contact']);
export function canUseIntake(p,kind){
 if(!p||p.tokenVerified!==true||p.status!=='Active'||typeof p.id!=='string'||!p.id||!roles.has(p.role)||p.division==='Residential')return false;
 if(kind===undefined)return true;
 if(!kinds.has(kind))return false;
 if(p.role==='Registered Client')return kind==='requirement';
 if(p.role==='Property Owner')return kind==='listing'||kind==='requirement';
 if(p.role==='Developer')return kind==='project'||kind==='listing';
 return true;
}
const mimeKinds={'image/jpeg':'image','image/png':'image','image/webp':'image','application/pdf':'pdf','audio/mpeg':'audio','audio/wav':'audio','audio/ogg':'audio','audio/mp4':'audio'};
export function validateFiles(files){
 if(!Array.isArray(files)||files.length>8)throw Error('Maximum eight attachments');
 let total=0;const ids=new Set();
 return files.map(f=>{
  if(!f||typeof f.id!=='string'||!/^file-[0-9]{1,3}$/.test(f.id)||ids.has(f.id)||typeof f.name!=='string'||!f.name.trim()||f.name.length>180||/[\x00-\x1f/\\]/.test(f.name)||!Object.hasOwn(mimeKinds,f.mime)||typeof f.base64!=='string'||f.base64.length>2800000||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(f.base64))throw Error('Invalid attachment');
  const b=Buffer.from(f.base64,'base64');if(!b.length||b.toString('base64')!==f.base64)throw Error('Invalid file encoding');
  total+=b.length;if(total>2000000)throw Error('Attachment total exceeds 2 MB');
  const ascii=(a,z)=>b.subarray(a,z).toString('ascii');
  const valid={'image/jpeg':()=>b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255,'image/png':()=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'image/webp':()=>ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP','application/pdf':()=>ascii(0,5)==='%PDF-','audio/mpeg':()=>ascii(0,3)==='ID3'||(b.length>=2&&b[0]===255&&(b[1]&224)===224),'audio/wav':()=>ascii(0,4)==='RIFF'&&ascii(8,12)==='WAVE','audio/ogg':()=>ascii(0,4)==='OggS','audio/mp4':()=>ascii(4,8)==='ftyp'}[f.mime]();
  if(!valid)throw Error('File type does not match its contents');
  ids.add(f.id);return {id:f.id,name:f.name,mime:f.mime,kind:mimeKinds[f.mime],size:b.length,sha256:createHash('sha256').update(b).digest('hex')};
 });
}
function keyFrom(secret){if(typeof secret!=='string'||!/^[a-fA-F0-9]{64}$/.test(secret))throw Error('Draft recovery not configured');return Buffer.from(secret,'hex');}
export function sealDraft(draft,account,secret,now=Date.now()){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyFrom(secret),iv);
 cipher.setAAD(Buffer.from('tlc-intake-v1:'+account));
 const bytes=Buffer.concat([cipher.update(JSON.stringify({draft,expires:now+86400000}),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url');
}
export function openDraft(token,account,secret,now=Date.now()){
 if(typeof token!=='string'||token.length>300000||!/^[A-Za-z0-9_-]+$/.test(token))throw Error('Invalid draft');
 const buf=Buffer.from(token,'base64url');if(buf.length<29)throw Error('Invalid draft');
 const cipher=createDecipheriv('aes-256-gcm',keyFrom(secret),buf.subarray(0,12));cipher.setAAD(Buffer.from('tlc-intake-v1:'+account));cipher.setAuthTag(buf.subarray(12,28));
 const result=JSON.parse(Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]).toString('utf8'));
 if(!Number.isFinite(result.expires)||result.expires<=now||!result.draft)throw Error('Draft expired');
 return result.draft;
}
export function parseIntake(body,p){
 if(!body||typeof body!=='object'||!canUseIntake(p,body.kind)||typeof body.text!=='string'||body.text.length>12000||Object.keys(body).some(k=>!['kind','text','files'].includes(k)))throw Error('Invalid intake request');
 const files=validateFiles(body.files??[]);
 if(!body.text.trim()&&!files.length)throw Error('Add details or an attachment');
 const parsed=body.text.trim()?parsePrivateIntakeText(body.text,body.kind):{raw:{records:[{kind:body.kind,vertical:'Commercial',fields:{}}]},sources:[]};
 const records=validateDraft(parsed.raw,parsed.sources);
 return {records,files,mode:'local',status:'draft_only',notice:files.length?'Attachments checked for format only. Reattach before future submission; content has not been extracted or stored.':'Review locally extracted details. Nothing has been submitted.'};
}
export function reviewIntake(draft,edits,p){
 if(!Array.isArray(edits)||edits.length!==draft.records.length)throw Error('Invalid edits');
 const records=draft.records.map((r,i)=>{
  if(!canUseIntake(p,r.kind))throw Error('Permission changed');
  const patch=edits[i];if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!Object.hasOwn(r.fields,k)))throw Error('Invalid field');
  const fields={...r.fields,...patch};const evidence={...r.evidence};
  const sources=[];const supplied={};
  for(const [k,v] of Object.entries(fields)){
   if(v===null||v==='')continue;
   const id='confirm-'+k;const quote=String(v);
   sources.push({id,kind:'text',text:quote});
   supplied[k]={sourceId:id,quote};
  }
  // Validate in batches to respect the original source limit.
  const checked={...r.fields};
  for(const k of Object.keys(fields)){
   if(fields[k]===null||fields[k]===''){checked[k]=null;continue;}
   const e=supplied[k];
   checked[k]=validateDraft({records:[{kind:r.kind,vertical:'Commercial',fields:{[k]:fields[k]},evidence:{[k]:e}}]},[{id:e.sourceId,kind:'text',text:e.quote}])[0].fields[k];
   if(!Object.is(checked[k],r.fields[k]))evidence[k]={verification:'user_confirmed',sourceId:null,quote:null};
  }
  for(const k of Object.keys(fields))if(checked[k]===null)delete evidence[k];
  if(checked.minArea!==null&&checked.maxArea!==null&&checked.minArea>checked.maxArea)throw Error('Reversed area range');
  if(checked.minBudget!==null&&checked.maxBudget!==null&&checked.minBudget>checked.maxBudget)throw Error('Reversed budget range');
  const updated={...r,fields:checked,evidence,missing:missingQuestions(r.kind,checked),builtUpPsf:builtUpPsf(checked)};
  return {...updated,duplicateFingerprint:duplicateFingerprint(updated)};
 });
 return {...draft,records,status:'draft_only'};
}
