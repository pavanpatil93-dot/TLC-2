import React,{useMemo,useState} from 'react';
import type {PropertyItem,DirectoryProject} from '../types/tlc';
import {buildPublicGeography,type GeographyGroup} from '../utils/publicGeography';
import {GROUP_PAGE_SIZE,GROUP_LISTING_PAGE_SIZE} from '../utils/publicPagination';
import {useBoundedPage} from '../utils/useBoundedPage';
import {PublicPagination} from './PublicPagination';

interface Props{scope:string;filtered:readonly PropertyItem[];inventory:readonly PropertyItem[];projects:readonly DirectoryProject[];inventoryLoadError:unknown;onOpenProperty:(p:PropertyItem)=>void;}
export const GeographicDiscovery:React.FC<Props>=({scope,filtered,inventory,projects,inventoryLoadError,onOpenProperty})=>{
  const data=useMemo(()=>buildPublicGeography(filtered,inventory,projects),[filtered,inventory,projects]);
  const [market,setMarket]=useState('All');
  const [viewMode,setViewMode]=useState<'corridor'|'list'>('corridor');
  const selected=data.markets.some(m=>m.market===market)?market:'All';
  const groups=data.groups.filter(g=>selected==='All'||g.market===selected);
  const groupPage=useBoundedPage(groups,JSON.stringify([scope,selected]),GROUP_PAGE_SIZE);
  return <section aria-label="Geographic property discovery" className="space-y-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5">
    <div className="space-y-1"><h2 className="text-base font-semibold">Explore by location</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Project groups from your current search. Recorded map links are not independently verified building locations.</p></div>
    {inventoryLoadError?<p role="alert" className="text-xs text-[#92400E] dark:text-[#FCD34D]">Location summaries unavailable until inventory refresh succeeds.</p>:<>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.groups.length}</strong>Project groups</div>
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.markets.length}</strong>Location groups</div>
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.recordedCount}</strong>Groups with recorded coordinates</div>
      </div>
      {data.markets.length > 0 && <div role="group" aria-label="Geographic discovery view" className="flex flex-wrap gap-2">{(['corridor','list'] as const).map(mode=><button key={mode} type="button" aria-pressed={viewMode===mode} onClick={()=>setViewMode(mode)} className={`min-h-11 rounded-lg border px-3 text-xs font-semibold ${viewMode===mode?'bg-[#202629] text-white':'bg-white text-[#202629]'}`}>{mode==='corridor'?'Corridor Map':'List View'}</button>)}</div>}
      {data.markets.length > 0 && viewMode==='corridor' && (
        <div className="rounded-xl border border-[#E6E3DD] bg-[#FCFBF9] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#202629]">Micro-market corridor (schematic, not a geographic map)</span>
            <span className="text-[#646D72]">Select a location to filter</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {data.markets.slice(0, 8).map((m) => (
              <button
                key={`pin-${m.market}`}
                type="button"
                onClick={() => setMarket(m.market)}
                className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                  selected === m.market
                    ? 'bg-[#E96932] border-[#E96932] text-[#121619] font-semibold'
                    : 'bg-white border-[#DCD8D0] text-[#202629] hover:border-[#E96932]'
                }`}
              >
                <span className="truncate">{m.market}</span>
                <span className="ml-1.5 rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-bold">
                  {m.listingCount}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {data.markets.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Interactive micro-market map filter">
          <button
            type="button"
            onClick={() => setMarket('All')}
            className={`min-h-9 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              selected === 'All'
                ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                : 'bg-[#F8F7F4] border-[#DCD8D0] text-[#202629] hover:border-[#202629]'
            }`}
          >
            All Locations ({data.groups.length})
          </button>
          {data.markets.slice(0, 12).map((m) => (
            <button
              key={m.market}
              type="button"
              onClick={() => setMarket(m.market)}
              className={`min-h-9 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                selected === m.market
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white border-[#DCD8D0] text-[#202629] hover:border-[#E96932]'
              }`}
            >
              {m.market} · {m.listingCount}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-1"><label htmlFor="geo-market" className="text-xs font-semibold">Micro-market summary</label><select id="geo-market" value={selected} onChange={e=>{setMarket(e.target.value);}} className="w-full min-h-11 rounded-lg border bg-transparent px-3 text-sm"><option value="All">All matching locations</option>{data.markets.map(m=><option key={m.market} value={m.market}>{m.market} ({m.listingCount} listings)</option>)}</select></div>
      {data.markets.length>0&&<div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col" className="p-2">Micro-market</th><th scope="col" className="p-2">Listings</th><th scope="col" className="p-2">Verified &amp; available</th><th scope="col" className="p-2">Project groups</th></tr></thead><tbody>{data.markets.filter(m=>selected==='All'||m.market===selected).map(m=><tr key={m.market} className="border-t"><th scope="row" className="p-2 font-medium">{m.market}</th><td className="p-2">{m.listingCount}</td><td className="p-2">{m.verifiedAvailableCount}</td><td className="p-2">{m.projectGroupCount}</td></tr>)}</tbody></table></div>}
      {data.excludedCount>0&&<p role="status" className="text-xs">Some matching records were excluded because their public identity could not be safely resolved.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{groupPage.items.map(g=><article key={g.key} className="min-w-0 rounded-lg border p-3 space-y-2">
        <h3 className="font-semibold text-sm break-words">{g.name}</h3><p className="text-xs">{g.market} · {g.items.length} matching listings</p>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{g.locationStatus==='recorded'?'Recorded coordinates — not independently verified':g.locationStatus==='conflicting'?'Conflicting map references — location withheld':g.locationStatus==='unreviewed'?'Location evidence requires review':'Map location not provided'}</p>
        {g.mapUrl&&<a href={g.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold">Open recorded location in Google Maps</a>}
        <GroupListings group={g} scope={scope} onOpenProperty={onOpenProperty}/>
      </article>)}</div>
      {groups.length===0&&<p role="status" className="text-xs">No eligible geographic groups for this search.</p>}
      {groupPage.total>0&&<PublicPagination label="Project groups" {...groupPage} onPage={groupPage.setPage}/>}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No map pins are invented. External maps open only when requested. Location review and approved building-level coordinates are required before an embedded map can be enabled.</p>
    </>}
  </section>;
};

const GroupListings:React.FC<{group:GeographyGroup;scope:string;onOpenProperty:(p:PropertyItem)=>void}>=({group,scope,onOpenProperty})=>{
  const [open,setOpen]=useState(false);
  const page=useBoundedPage(group.items,JSON.stringify([scope,group.key]),GROUP_LISTING_PAGE_SIZE);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary className="cursor-pointer min-h-11 py-3 text-xs font-semibold">View matching listings</summary>{open&&<div className="space-y-1">{page.items.map(p=><button key={p.id} type="button" onClick={()=>onOpenProperty(p)} className="block w-full min-h-11 text-left rounded-lg border px-3 text-xs">{p.propertyCode} · {p.propertyType} · {p.transactionType}</button>)}<PublicPagination label={'Listings in '+group.name} {...page} onPage={page.setPage}/></div>}</details>;
};
