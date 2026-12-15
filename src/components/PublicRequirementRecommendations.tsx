import React,{useMemo,useState} from 'react';
import {useBoundedPage} from '../utils/useBoundedPage';
import {RECOMMENDATION_PAGE_SIZE} from '../utils/publicPagination';
import {PublicPagination} from './PublicPagination';
import {FurnishingType,type PropertyItem} from '../types/tlc';
import {CANONICAL_PUNE_LOCATIONS} from '../utils/matching';
import {formatIndianCurrencyFull,formatNumber} from '../utils/calculations';
import {recommendPublicProperties,REQUIREMENT_TRANSACTIONS,REQUIREMENT_TYPES,type PublicRequirement} from '../utils/publicRecommendations';
interface Props{inventory:readonly PropertyItem[];inventoryLoadError:unknown;shortlistIds:readonly string[];onOpenProperty:(p:PropertyItem)=>void;onToggleShortlist:(id:string)=>void;}
const field='w-full min-h-11 rounded-lg border bg-transparent px-3 text-sm';
const initial:PublicRequirement={transaction:'Lease',propertyType:'All',locations:[],allowNearby:false,locationPriority:'Required',maxBudget:null,minArea:null,maxArea:null,furnishing:'All',furnishingPriority:'Preferred',minWorkstations:null,workstationsPriority:'Preferred'};
export const PublicRequirementRecommendations:React.FC<Props>=({inventory,inventoryLoadError,shortlistIds,onOpenProperty,onToggleShortlist})=>{
  const [draft,setDraft]=useState<PublicRequirement>(initial);
  const [submitted,setSubmitted]=useState<PublicRequirement|null>(null);
  const [submissionVersion,setSubmissionVersion]=useState(0);
  const update=<K extends keyof PublicRequirement>(key:K,value:PublicRequirement[K])=>{setDraft(d=>({...d,[key]:value}));setSubmitted(null);};
  const numeric=(key:'maxBudget'|'minArea'|'maxArea'|'minWorkstations',label:string,max:number)=><label className="space-y-1 text-xs font-medium">{label}<input className={field} type="number" min="1" max={max} step="1" value={draft[key]??''} onChange={e=>update(key,e.target.value===''?null:Number(e.target.value))}/></label>;
  const priority=(key:'locationPriority'|'furnishingPriority'|'workstationsPriority',label:string)=><label className="space-y-1 text-xs font-medium">{label}<select className={field} value={draft[key]} onChange={e=>update(key,e.target.value as 'Required'|'Preferred')}><option>Required</option><option>Preferred</option></select></label>;
  const result=useMemo(()=>submitted?recommendPublicProperties(inventory,submitted,inventoryLoadError):null,[inventory,submitted,inventoryLoadError]);
  const page=useBoundedPage(result?.matches??[],String(submissionVersion),RECOMMENDATION_PAGE_SIZE);
  return <section aria-label="Public requirement recommendations" className="space-y-4 rounded-xl border bg-white dark:bg-[#171C20] p-3 sm:p-5">
    <div><h2 className="font-semibold">Find properties that fit your requirement</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Separate from the search filters. Your criteria stay in this screen; no CRM record is created. Budget and built-up area are hard limits.</p></div>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();setSubmitted({...draft,locations:[...draft.locations]});setSubmissionVersion(v=>v+1);}}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs font-medium">Transaction<select className={field} value={draft.transaction} onChange={e=>{setDraft(d=>({...d,transaction:e.target.value as PublicRequirement['transaction'],maxBudget:null}));setSubmitted(null);}}>{REQUIREMENT_TRANSACTIONS.map(t=><option key={t}>{t}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium">Property type (required)<select className={field} value={draft.propertyType} onChange={e=>update('propertyType',e.target.value as PublicRequirement['propertyType'])}>{REQUIREMENT_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
        {numeric('maxBudget',draft.transaction==='Lease'?'Maximum asking rent (₹/month)':'Maximum asking sale price (₹)',100000000000)}
        {numeric('minArea','Minimum built-up area (sq.ft.)',10000000)}
        {numeric('maxArea','Maximum built-up area (sq.ft.)',10000000)}
        <label className="space-y-1 text-xs font-medium">Furnishing<select className={field} value={draft.furnishing} onChange={e=>update('furnishing',e.target.value as PublicRequirement['furnishing'])}>{['All',...Object.values(FurnishingType)].map(t=><option key={t}>{t}</option>)}</select></label>
        {priority('furnishingPriority','Furnishing priority')}
        {numeric('minWorkstations','Minimum workstations',100000)}
        {priority('workstationsPriority','Workstation priority')}
        {priority('locationPriority','Location priority')}
      </div>
      <fieldset className="space-y-2"><legend className="text-xs font-semibold">Preferred micro-markets</legend><div className="flex flex-wrap gap-1.5">{CANONICAL_PUNE_LOCATIONS.map(l=><button type="button" key={l} aria-pressed={draft.locations.includes(l)} onClick={()=>update('locations',draft.locations.includes(l)?draft.locations.filter(x=>x!==l):[...draft.locations,l])} className={'min-h-11 rounded-lg border px-3 text-xs '+(draft.locations.includes(l)?'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]':'')}>{l}</button>)}</div></fieldset>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.allowNearby} onChange={e=>update('allowNearby',e.target.checked)}/> Allow nearby micro-markets (not a travel-time estimate)</label>
      <div className="flex flex-wrap gap-2"><button type="submit" className="min-h-11 rounded-lg bg-[#E96932] px-4 text-sm font-semibold text-[#121619]">Find matching properties</button><button type="button" onClick={()=>{setDraft(initial);setSubmitted(null);}} className="min-h-11 rounded-lg border px-4 text-sm">Reset</button></div>
    </form>
    {result?.status==='invalid'&&<p role="alert" className="text-sm text-[#92400E] dark:text-[#FCD34D]">Choose at least one criterion and valid numeric limits. Minimum area must not exceed maximum area.</p>}
    {result?.status==='unavailable'&&<p role="alert" className="text-sm">Inventory refresh failed. Recommendations are withheld.</p>}
    {result?.status==='ready'&&<div className="space-y-3"><p role="status" className="text-sm font-medium">{result.matches.length} matching properties</p>
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Scores measure recorded criteria fit, not investment value or confirmed availability. Unspecified criteria do not contribute points.</p>
      {result.matches.length===0&&<p className="text-sm">No eligible match. Adjust your criteria explicitly; required limits are never relaxed automatically.</p>}
      <div className="grid gap-3 lg:grid-cols-2">{page.items.map(m=><article key={m.property.id} className="rounded-xl border p-3 space-y-2">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold break-words">{m.property.projectName}</h3><p className="text-xs">{m.property.propertyCode} · {m.property.location}</p></div><span className="shrink-0 font-semibold text-sm">{m.score}/100 fit</span></div>
        <p className="text-sm font-semibold">{formatIndianCurrencyFull(m.askingAmount)}{submitted?.transaction==='Lease'?' / month':''}</p><p className="text-xs">Built-up: {m.property.builtUpAreaSqFt&&Number.isFinite(m.property.builtUpAreaSqFt)&&m.property.builtUpAreaSqFt>0?formatNumber(m.property.builtUpAreaSqFt)+' sq.ft.':'Not provided'}</p>
        <dl className="space-y-1 text-xs">{m.criteria.map(c=><div key={c.label} className="rounded border p-2"><dt className="font-medium">{c.label} · {c.priority} · {c.points}/{c.weight}</dt><dd>{c.detail}</dd></div>)}</dl>
        <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg border px-3 text-xs" onClick={()=>onOpenProperty(m.property)}>View property</button><button type="button" aria-pressed={shortlistIds.includes(m.property.id)} onClick={()=>onToggleShortlist(m.property.id)} className="min-h-11 rounded-lg border px-3 text-xs">{shortlistIds.includes(m.property.id)?'Remove from shortlist':'Add to shortlist'}</button></div>
      </article>)}</div>
      {page.total>0&&<PublicPagination label="Requirement matches" {...page} onPage={page.setPage}/>}
    </div>}
  </section>;
};
