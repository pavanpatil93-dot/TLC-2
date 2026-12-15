import React,{useMemo,useState} from 'react';
import type {PropertyItem,DirectoryProject} from '../types/tlc';
import {buildPublicGeography} from '../utils/publicGeography';

interface Props{filtered:readonly PropertyItem[];inventory:readonly PropertyItem[];projects:readonly DirectoryProject[];inventoryLoadError:unknown;onOpenProperty:(p:PropertyItem)=>void;}
export const GeographicDiscovery:React.FC<Props>=({filtered,inventory,projects,inventoryLoadError,onOpenProperty})=>{
  const data=useMemo(()=>buildPublicGeography(filtered,inventory,projects),[filtered,inventory,projects]);
  const [market,setMarket]=useState('All');
  const selected=data.markets.some(m=>m.market===market)?market:'All';
  const groups=data.groups.filter(g=>selected==='All'||g.market===selected);
  const [visibleCount,setVisibleCount]=useState(24);
  return <section aria-label="Geographic property discovery" className="space-y-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5">
    <div className="space-y-1"><h2 className="text-base font-semibold">Explore by location</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Project groups from your current search. Recorded map links are not independently verified building locations.</p></div>
    {inventoryLoadError?<p role="alert" className="text-xs text-[#92400E] dark:text-[#FCD34D]">Location summaries unavailable until inventory refresh succeeds.</p>:<>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.groups.length}</strong>Project groups</div>
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.markets.length}</strong>Location groups</div>
        <div className="rounded-lg border p-3"><strong className="block text-lg">{data.recordedCount}</strong>Groups with recorded coordinates</div>
      </div>
      <div className="space-y-1"><label htmlFor="geo-market" className="text-xs font-semibold">Micro-market summary</label><select id="geo-market" value={selected} onChange={e=>{setMarket(e.target.value);setVisibleCount(24);}} className="w-full min-h-11 rounded-lg border bg-transparent px-3 text-sm"><option value="All">All matching locations</option>{data.markets.map(m=><option key={m.market} value={m.market}>{m.market} ({m.listingCount} listings)</option>)}</select></div>
      {data.markets.length>0&&<div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col" className="p-2">Micro-market</th><th scope="col" className="p-2">Listings</th><th scope="col" className="p-2">Verified &amp; available</th><th scope="col" className="p-2">Project groups</th></tr></thead><tbody>{data.markets.filter(m=>selected==='All'||m.market===selected).map(m=><tr key={m.market} className="border-t"><th scope="row" className="p-2 font-medium">{m.market}</th><td className="p-2">{m.listingCount}</td><td className="p-2">{m.verifiedAvailableCount}</td><td className="p-2">{m.projectGroupCount}</td></tr>)}</tbody></table></div>}
      {data.excludedCount>0&&<p role="status" className="text-xs">Some matching records were excluded because their public identity could not be safely resolved.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{groups.slice(0,visibleCount).map(g=><article key={g.key} className="min-w-0 rounded-lg border p-3 space-y-2">
        <h3 className="font-semibold text-sm break-words">{g.name}</h3><p className="text-xs">{g.market} · {g.items.length} matching listings</p>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{g.locationStatus==='recorded'?'Recorded coordinates — not independently verified':g.locationStatus==='conflicting'?'Conflicting map references — location withheld':g.locationStatus==='unreviewed'?'Location evidence requires review':'Map location not provided'}</p>
        {g.mapUrl&&<a href={g.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold">Open recorded location in Google Maps</a>}
        <details><summary className="cursor-pointer min-h-11 py-3 text-xs font-semibold">View matching listings</summary><div className="space-y-1">{g.items.map(p=><button key={p.id} type="button" onClick={()=>onOpenProperty(p)} className="block w-full min-h-11 text-left rounded-lg border px-3 text-xs">{p.propertyCode} · {p.propertyType} · {p.transactionType}</button>)}</div></details>
      </article>)}</div>
      {groups.length===0&&<p role="status" className="text-xs">No eligible geographic groups for this search.</p>}
      {groups.length>visibleCount&&<button type="button" onClick={()=>setVisibleCount(n=>n+24)} className="min-h-11 rounded-lg border px-4 text-xs font-semibold">Show more project groups</button>}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No map pins are invented. External maps open only when requested. Location review and approved building-level coordinates are required before an embedded map can be enabled.</p>
    </>}
  </section>;
};
