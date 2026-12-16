import React, { useState, useRef } from 'react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi, apiRequest } from '../lib/apiClient';
import { parseBrokerMessage } from '../utils/brokerMessageParser';
import { Sparkles, ShieldCheck, ClipboardPaste, Camera } from 'lucide-react';
import { ArchiveStatus, AvailabilityStatus, FurnishingType, InventoryTab, PropertyItem, PropertyMediaItem, UserRole, VerificationStatus } from '../types/tlc';
import { computeDetailedCompleteness, generateNextPropertyCode, minimumRequiredMissingFields } from '../utils/calculations';
import { canSubmitUpload } from '../utils/permissions';
import { compressImageFileToDataUrl } from '../utils/propertyIntake';

const money = (v: number) => '₹' + v.toLocaleString('en-IN');
const number = (s: string) => Number(s.replace(/,/g, '').trim());
function parseAmount(s: string) {
  const m = s.trim().replace(/[,₹]/g, '').match(/^(\d+(?:\.\d+)?)\s*(k|l|lac|lacs|lakh|lakhs|cr|crore|crores)?$/i);
  if (!m) return 0;
  const unit = (m[2] || '').toLowerCase();
  return Number(m[1]) * (unit === 'k' ? 1000 : unit.startsWith('l') ? 100000 : unit.startsWith('cr') ? 10000000 : 1);
}
type Answers = Record<string,string>;
type Question = { key:string; label:string; options?:string[]; optional?:boolean; valid?:(v:string)=>boolean };
const categories = ['Office','Shop / Showroom','Commercial Building','Warehouse / Industrial'];
const transaction = ['Lease','Sale','Pre-Leased Sale'];
const furnishing = Object.values(FurnishingType);
const fieldClass = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-slate-900';
const buttonClass = 'rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-40';
const positive = (v:string) => Number.isFinite(number(v)) && number(v)>0;
const amountValid = (v:string) => Number.isFinite(parseAmount(v)) && parseAmount(v)>0;
function questions(a:Answers):Question[] {
  return [
    {key:'type',label:'What type of commercial property is it?',options:categories},
    {key:'transaction',label:'Is it for rent, sale or pre-leased sale?',options:transaction},
    {key:'project',label:'What is the exact building or project name?'},
    {key:'location',label:'Which locality / micro-market is it in?'},
    {key:'unit',label:'What is the unit number? For an independent building, enter Independent building.'},
    {key:'floor',label:'Which floor is the property on?',optional:true},
    {key:'carpet',label:'What is the confirmed carpet area in sq.ft.?',valid:positive},
    {key:'built',label:'What is the built-up area in sq.ft.? (If unknown, skip.)',optional:true,valid:positive},
    {key:'amount',label:a.transaction==='Lease'?'What is the total monthly rent? (e.g. 50k or 50000)':'What is the total asking price? (e.g. 90 lakh or 2 cr)',valid:amountValid},
    ...(a.transaction==='Lease'?[{key:'deposit',label:'What is the security deposit? (Amount or months of rent)'}]:[]),
    ...(a.transaction==='Pre-Leased Sale'?[{key:'rent',label:'What is the current monthly rental income?',valid:amountValid},{key:'tenant',label:'What is the tenant name?',optional:true}]:[]),
    {key:'furnishing',label:'What is the furnishing condition?',options:furnishing},
    {key:'possession',label:'When is possession available?'},
    {key:'available',label:'Is the property currently available for this transaction?',options:['Available','Not confirmed']},
    {key:'parking',label:'How many parking spaces are included?',optional:true},
    {key:'maintenance',label:'What are the maintenance charges?',optional:true},
    ...(a.transaction!=='Sale'?[{key:'lockin',label:'What is the lock-in period in months?',optional:true,valid:(v:string)=>Number.isFinite(number(v))&&number(v)>=0},{key:'escalation',label:'What is the rent escalation?',optional:true},{key:'leaseTenure',label:'What is the agreement tenure in months?',optional:true,valid:positive},{key:'fitout',label:'How many rent-free fit-out days are offered?',optional:true,valid:(v:string)=>Number.isInteger(number(v))&&number(v)>=0}]:[]),
    ...(a.type==='Office'?[{key:'seats',label:'How many workstations are provided?',optional:true,valid:(v:string)=>Number.isInteger(number(v))&&number(v)>=0},{key:'cabins',label:'How many cabins?',optional:true,valid:(v:string)=>Number.isInteger(number(v))&&number(v)>=0},{key:'conference',label:'How many conference rooms?',optional:true,valid:(v:string)=>Number.isInteger(number(v))&&number(v)>=0}]:[]),
  ];
}
function suggestions(raw:string):Answers {
  const a:Answers={};
  // Extract only explicitly labelled fields; no guessed location, area basis, or commercial terms.
  const labels:Record<string,string>={project:'project|building',location:'location|locality|micro-market',unit:'unit(?: no)?|office no|shop no',floor:'floor',carpet:'carpet(?: area)?',built:'built.up(?: area)?',parking:'parking',deposit:'deposit|security deposit',maintenance:'maintenance',possession:'possession',tenant:'tenant'};
  for(const [key,label] of Object.entries(labels)){
    const match=raw.match(new RegExp('(?:^|\\n)\\s*'+label+'\\s*[:=-]\\s*([^\\n]+)','i'));
    if(match){const v=match[1].trim();if(key==='carpet'||key==='built'){const n=v.match(/^([\\d,.]+)\\s*(?:sq\\.?\\s*ft\\.?|sqft)?$/i);if(n&&positive(n[1]))a[key]=n[1];}else a[key]=v;}
  }
  const rent=raw.match(/(?:^|\n)\s*(?:monthly rent|rent)\s*[:=-]\s*([^\n]+)/i);
  const price=raw.match(/(?:^|\n)\s*(?:asking price|sale price|price)\s*[:=-]\s*([^\n]+)/i);
  if(rent&&amountValid(rent[1])&&!price){a.transaction='Lease';a.amount=rent[1];}
  if(price&&amountValid(price[1])&&!rent){a.transaction='Sale';a.amount=price[1];}
  if(price&&rent&&amountValid(price[1])&&amountValid(rent[1])&&/pre[- ]?leased/i.test(raw)){a.transaction='Pre-Leased Sale';a.amount=price[1];a.rent=rent[1];}
  return a;
}
export function PrivatePropertyAssistant(){
  const {activeAccount,isAuthenticated,openAuthModal,properties,upsertProperty}=useTlcStore();
  const [raw,setRaw]=useState(''); const [started,setStarted]=useState(false);
  const [aiConsent,setAiConsent]=useState(false);const [extracting,setExtracting]=useState(false);const [extractionNote,setExtractionNote]=useState('');
  const [answers,setAnswers]=useState<Answers>({});const [skipped,setSkipped]=useState<string[]>([]);
  const [value,setValue]=useState('');const [error,setError]=useState('');
  const [photos,setPhotos]=useState<PropertyMediaItem[]>([]);const [busy,setBusy]=useState(false);
  const [consent,setConsent]=useState(false);const [saved,setSaved]=useState<PropertyItem|null>(null);
  const [track,setTrack]=useState('');const [liveLink,setLiveLink]=useState('');const [trackMessage,setTrackMessage]=useState('');
  const [checking,setChecking]=useState(false);const lock=useRef(false);
  const qs=questions(answers);const q=qs.find(x=>!answers[x.key]&&!skipped.includes(x.key));
  const authorized=isAuthenticated&&canSubmitUpload(activeAccount.role,activeAccount.status);
  async function begin(useAI:boolean){
    if(extracting)return;
    setError('');setExtractionNote('');
    if(/\b(?:\d+(?:\.\d+)?\s*bhk|residential apartment|residential flat)\b/i.test(raw)){setError('This assistant accepts commercial property only. Please paste one commercial listing.');return;}
    const initial={...suggestions(raw),...parseBrokerMessage(raw)};
    let detected=initial;
    if(useAI){
      if(!authorized||!aiConsent||!raw.trim())return;
      setExtracting(true);
      try{
        const result=await apiRequest<{answers?:Answers;classification?:string}>('/api/property-intake/extract',{method:'POST',body:JSON.stringify({text:raw,consent:true})});
        if(result.ok&&result.data?.answers){
          if(result.data.classification==='residential'||result.data.classification==='multiple'){setError(result.data.classification==='multiple'?'Please submit one property at a time.':'Only commercial properties are accepted.');return;}
          if(result.data.classification==='commercial'){detected=result.data.answers;setExtractionNote('AI extracted the suggested details. Review and edit anything that is incorrect.');}
          else setExtractionNote('The AI could not confidently classify this message. Review local suggestions and complete missing details.');
        }else setExtractionNote('AI unavailable or disabled. Local extraction used instead.');
      }finally{setExtracting(false);}
    }else setExtractionNote('Local extraction used. Review suggestions before submitting.');
    const checked:Answers={};
    for(const q of questions(detected)){
      const v=detected[q.key]?.trim();
      if(v&&v.length<=200&&(!q.options||q.options.includes(v))&&(!q.valid||q.valid(v)))checked[q.key]=v;
    }
    setAnswers(checked);setStarted(true);setRaw('');
  }
  function answer(v:string){if(!q)return;const clean=v.trim();if(!clean||(q.valid&&!q.valid(clean))){setError('Please enter a valid value.');return;}setAnswers(p=>({...p,[q.key]:clean}));setValue('');setError('');}
  function edit(key:string){setAnswers(p=>{const next={...p};delete next[key];if(key==='transaction'){delete next.amount;delete next.rent;}return next;});setSkipped(p=>p.filter(x=>x!==key));setValue('');setError('');setConsent(false);}
  const isLease=answers.transaction==='Lease', pre=answers.transaction==='Pre-Leased Sale', shop=answers.type==='Shop / Showroom';
  const tab=pre?InventoryTab.PRE_LEASED:shop?(isLease?InventoryTab.SHOP_LEASE:InventoryTab.SHOP_OUTRIGHT):(isLease?InventoryTab.OFFICE_LEASE:InventoryTab.OFFICE_OUTRIGHT);
  const total=parseAmount(answers.amount||''), rent=isLease?total:pre?parseAmount(answers.rent||''):0;
  const date=new Date().toISOString().slice(0,10);
  const item:PropertyItem={id:'assistant-preview',propertyCode:generateNextPropertyCode(tab,properties),dateAdded:date,tab,portfolio:'Commercial',
    transactionType:answers.transaction||'',projectName:answers.project||'',location:answers.location||'',unitNumber:answers.unit||'',floor:answers.floor||'',propertyType:answers.type||'',subType:tab,
    carpetAreaSqFt:number(answers.carpet||'')||0,builtUpAreaSqFt:answers.built?number(answers.built):null,priceOrRent:total,priceSale:isLease?null:total,rent:rent||null,deposit:null,depositText:answers.deposit||undefined,
    roiPercent:pre&&total&&rent?rent*12/total*100:null,tenantName:answers.tenant||undefined,possession:answers.possession||'',furnishing:(answers.furnishing||FurnishingType.UNFURNISHED) as FurnishingType,
    availabilityStatus:answers.available==='Available'?AvailabilityStatus.AVAILABLE:AvailabilityStatus.NOT_CONFIRMED,verificationStatus:VerificationStatus.PENDING,archiveStatus:ArchiveStatus.ACTIVE,lastVerifiedDate:'',verifiedBy:'',
    ownerName:activeAccount.role===UserRole.OWNER?activeAccount.name:'',ownerPhone:activeAccount.role===UserRole.OWNER?activeAccount.phone:'',
    brokerName:activeAccount.role===UserRole.BROKER?activeAccount.name:undefined,brokerPhone:activeAccount.role!==UserRole.OWNER?activeAccount.phone:undefined,
    source:activeAccount.role===UserRole.OWNER?'Direct Owner':activeAccount.role===UserRole.BROKER?'Broker ('+activeAccount.name+')':activeAccount.role+' ('+activeAccount.name+')',
    remarks:'',parking:answers.parking||undefined,maintenanceText:answers.maintenance||undefined,lockInMonths:answers.lockin?number(answers.lockin):undefined,escalationText:answers.escalation||undefined,workstations:answers.seats?number(answers.seats):undefined,cabins:answers.cabins?number(answers.cabins):undefined,conferenceRooms:answers.conference?number(answers.conference):undefined,leaseTenureMonths:answers.leaseTenure?number(answers.leaseTenure):null,rentFreeDays:answers.fitout?number(answers.fitout):null,images:[],mediaItems:photos,approvalStatus:'Pending Review',
    submittedById:activeAccount.id,submittedByName:activeAccount.name,submittedByRole:activeAccount.role,lastUpdated:date};
  const completeness=computeDetailedCompleteness(item);
  async function addPhotos(files:FileList|null){
    if(!files||lock.current)return;lock.current=true;setBusy(true);setError('');
    const next=[...photos];try{
      for(const file of Array.from(files).slice(0,Math.max(0,3-next.length))){
        if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10*1024*1024){setError('Use JPEG, PNG or WebP images up to 10 MB each.');continue;}
        const p=await compressImageFileToDataUrl(file,1000,0.72);
        if(next.some(x=>x.checksum===p.checksum))continue;
        if(next.reduce((sum,x)=>sum+x.url.length,0)+p.url.length>2000000){setError('Combined photo size is too large. Remove a photo and retry.');continue;}
        next.push({id:crypto.randomUUID(),url:p.url,category:'Interior',scope:'UNIT',approvedForPublic:false,approvalStatus:'Pending Review',watermarked:false,isCover:next.length===0,displayOrder:next.length,addedAt:date,fileName:file.name,sizeBytes:p.sizeBytes,checksum:p.checksum});
      }
      setPhotos(next);
    }catch{setError('A photo could not be read. Please retry.');}finally{lock.current=false;setBusy(false);}
  }
  async function submit(){
    if(lock.current||saved||q||!consent||!authorized)return;
    const missing=minimumRequiredMissingFields(item);
    if(missing.length||completeness.percent<70){setError('Please complete the missing details: '+[...new Set([...missing,...(completeness.percent<70?completeness.missingFields:[])])].join(', '));return;}
    lock.current=true;setBusy(true);setError('');
    try{const id='prop-'+crypto.randomUUID();const result=await upsertProperty({...item,id,mediaItems:photos.map(p=>({...p,propertyId:id,propertyCode:item.propertyCode,projectName:item.projectName,uploadedBy:activeAccount.name,uploadedByRole:activeAccount.role}))});
      if(!result){setError('Submission not confirmed. Check My Listings before trying again.');return;}
      setSaved(result);setTrack(result.propertyCode);setRaw('');setPhotos([]);
    }catch{setError('Submission not confirmed. Check My Listings before trying again.');}finally{lock.current=false;setBusy(false);}
  }
  async function check(){
    if(!track.trim()||checking)return;setChecking(true);setLiveLink('');setTrackMessage('');
    try{const res=await tlcApi.getPublicPropertyDetail(track.trim());const p=res.data?.property;
      if(res.ok&&p&&p.verificationStatus===VerificationStatus.VERIFIED&&p.approvalStatus==='Approved'&&p.archiveStatus===ArchiveStatus.ACTIVE&&p.availabilityStatus===AvailabilityStatus.AVAILABLE){setLiveLink('/properties/'+encodeURIComponent(p.propertyCode));setTrackMessage('Published and publicly available.');}else{setTrackMessage('A public listing could not be confirmed yet. Sign in to My Listings for your submission status.');}
    }catch{setTrackMessage('Unable to check publication right now.');}finally{setChecking(false);}
  }
  return <main className="min-h-screen bg-[#f4f6f8] text-slate-900">
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <header className="mb-6 flex items-center justify-between gap-3"><a href="/" className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-900 text-sm font-bold text-white">TLC</span><span className="text-sm font-bold tracking-wide">THE LEASING COMPANY<br/><span className="text-xs font-normal text-slate-500">Pune · Commercial real estate</span></span></a><a href="/" className="text-sm underline">Website</a></header>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-slate-500"><Sparkles size={16}/> SMART PROPERTY INTAKE</div><h1 className="mt-2 text-3xl font-bold tracking-tight">List your commercial property</h1><p className="mt-2 text-sm text-slate-600">Paste a WhatsApp message, check extracted details, add photos and submit for TLC verification.</p><div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-xs text-slate-700"><ShieldCheck size={18} className="shrink-0"/> Private submission · Free listing · No shared conversation history</div><div className="mt-5 grid grid-cols-3 gap-2 text-xs font-semibold"><span className="rounded-lg bg-slate-900 p-2 text-center text-white">1 · Details</span><span className="rounded-lg bg-slate-100 p-2 text-center">2 · Review</span><span className="rounded-lg bg-slate-100 p-2 text-center">3 · Submit</span></div>
        {!started&&!saved&&<div className="mt-5 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold"><ClipboardPaste size={18}/> Paste WhatsApp property details</label>
          <textarea maxLength={8000} rows={5} className={fieldClass} value={raw} onChange={e=>setRaw(e.target.value)} placeholder="Project: ...&#10;Location: ...&#10;Carpet: ...&#10;Rent: ..."/>
          <p className="text-xs text-slate-500">Paste one property only. Local extraction recognizes common Pune locations, rental terms, area units and Indian price formats. Do not paste identity documents or third-party private information.</p>
          <div className="rounded-xl border border-slate-200 p-3 space-y-3"><label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" checked={aiConsent} onChange={e=>setAiConsent(e.target.checked)}/>I agree to send this property text to the AI provider for extraction. Do not include personal or confidential details.</label>{authorized?<button className={buttonClass+' w-full flex items-center justify-center gap-2'} disabled={!raw.trim()||!aiConsent||extracting} onClick={()=>void begin(true)}><Sparkles size={18}/>{extracting?'Analyzing property…':'Extract with AI'}</button>:<button className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold" disabled={!raw.trim()||extracting} onClick={()=>openAuthModal('signin')}>Sign in to use AI extraction</button>}<button className="w-full rounded-xl border border-slate-300 px-4 py-3 font-semibold" disabled={extracting} onClick={()=>void begin(false)}>{raw.trim()?'Extract locally (no AI)':'Enter property manually'}</button></div>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>}
        {started&&!saved&&<div className="mt-5 space-y-4">
          <div className="rounded-xl bg-slate-100 p-3 text-sm"><div className="flex justify-between gap-2"><span>Property details</span><strong>{qs.filter(x=>answers[x.key]||skipped.includes(x.key)).length} / {qs.length}</strong></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-slate-900" style={{width:(100*qs.filter(x=>answers[x.key]||skipped.includes(x.key)).length/Math.max(1,qs.length))+'%'}}/></div></div>{extractionNote&&<div className="rounded-xl border border-slate-200 p-3 text-sm text-slate-600">{extractionNote}</div>}
          {q&&<div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-500"><Sparkles size={16}/> TLC ASSISTANT</div><p className="mb-3 text-lg font-semibold">{q.label}</p>
            {q.options?<div className="grid gap-2">{q.options.map(o=><button key={o} className="rounded-xl border border-slate-300 px-4 py-3 text-left hover:bg-slate-100" onClick={()=>answer(o)}>{o}</button>)}</div>:<form onSubmit={e=>{e.preventDefault();answer(value);}} className="flex flex-col gap-2"><input className={fieldClass} maxLength={200} value={value} onChange={e=>setValue(e.target.value)} placeholder="Your answer"/><button className={buttonClass} type="submit">Continue</button></form>}
            {q.optional&&<button className="mt-3 text-sm underline" onClick={()=>{setSkipped(p=>[...p,q.key]);setValue('');setError('');}}>Skip for now</button>}
          </div>}
          {!!Object.keys(answers).length&&<details open={!q} className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-semibold">Review detected / entered details</summary><div className="mt-3 divide-y">{qs.filter(x=>answers[x.key]).map(x=><div key={x.key} className="flex items-center justify-between gap-2 py-2 text-sm"><span>{x.key}: <strong className="break-all">{answers[x.key]}</strong></span><button onClick={()=>edit(x.key)} className="underline">Edit</button></div>)}</div>{pre&&item.roiPercent&&<p className="mt-2 text-sm">Gross annual yield: {item.roiPercent.toFixed(2)}%</p>}{total>0&&<p className="text-sm">Total: {money(total)}{isLease?' / month':''}</p>}</details>}
          {!q&&<><div><label className="flex items-center gap-2 font-semibold"><Camera size={18}/> Property photographs (up to 3)</label><input className="mt-2 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||photos.length>=3} onChange={e=>{void addPhotos(e.target.files);e.target.value='';}}/><div className="mt-2 grid grid-cols-3 gap-2">{photos.map(p=><div key={p.id}><img src={p.url} alt="Property preview" className="aspect-square w-full rounded-lg object-cover"/><button className="text-sm underline" onClick={()=>setPhotos(old=>old.filter(x=>x.id!==p.id))}>Remove</button></div>)}</div></div>
          <p className="text-sm">Data completeness: {completeness.percent}% (minimum 70%). Publication is subject to verification.</p>
          {!authorized?<div className="space-y-2"><p className="text-sm">Sign in or register as owner, broker or developer to submit securely.</p><button className={buttonClass+' w-full'} onClick={()=>openAuthModal('register')}>Sign in / register</button><button className="w-full text-sm underline" onClick={()=>openAuthModal('signin')}>Already registered? Sign in</button></div>:<><p className="text-sm">Submitting as {activeAccount.name} ({activeAccount.role}).</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I have reviewed all detected and entered details, confirm they are accurate, am authorized to submit this property and photographs, and agree that TLC may contact me for verification.</label><button className={buttonClass+' w-full'} disabled={!consent||busy||completeness.percent<70} onClick={()=>void submit()}>{busy?'Processing…':'Submit for TLC verification'}</button></>}
          </>}
          {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>}
        {saved&&<div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4"><h2 className="font-bold">Submission received</h2><p className="mt-2">Reference: <strong>{saved.propertyCode}</strong></p><p className="mt-1 text-sm">Current status: {saved.approvalStatus||'Pending Review'}. This is not a live listing. Save the reference to check publication below.</p><button className="mt-3 underline" onClick={()=>{setSaved(null);setStarted(false);setAnswers({});setSkipped([]);setConsent(false);setError('');}}>Submit another property</button></div>}
      </section>
      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Check publication status</h2><form className="mt-3 flex gap-2" onSubmit={e=>{e.preventDefault();void check();}}><input className={fieldClass} value={track} onChange={e=>{setTrack(e.target.value);setLiveLink('');setTrackMessage('');}} placeholder="Property reference"/><button className={buttonClass} disabled={checking||!track.trim()}>Check</button></form>{trackMessage&&<p className="mt-3 text-sm">{trackMessage}</p>}{liveLink&&<a className="mt-2 block font-semibold underline" href={liveLink}>View published property</a>}</section>
      <p className="mt-5 text-center text-xs text-slate-500">The Leasing Company • Commercial property submissions</p>
    </div>
  </main>;
}
