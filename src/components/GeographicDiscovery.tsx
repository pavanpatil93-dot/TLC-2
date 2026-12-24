import React,{useMemo,useState} from 'react';
import {AreaRateBasis,InventoryTab,type PropertyItem,type DirectoryProject} from '../types/tlc';
import {buildPublicGeography,type GeographyGroup} from '../utils/publicGeography';
import {GROUP_PAGE_SIZE,GROUP_LISTING_PAGE_SIZE} from '../utils/publicPagination';
import {useBoundedPage} from '../utils/useBoundedPage';
import {PublicPagination} from './PublicPagination';
import {buildApproximateMapUrl,buildRecordedPlot} from '../utils/geoMap';
import {calculateRateForBasis,formatRateValue,isRentalTab} from '../utils/calculations';
import {isPricePrivate} from '../utils/publicPrice';
import {SEED_METRO_STATIONS,SEED_MICRO_MARKETS} from '../data/seedPuneIntelligence';

interface Props{scope:string;filtered:readonly PropertyItem[];inventory:readonly PropertyItem[];projects:readonly DirectoryProject[];inventoryLoadError:unknown;onOpenProperty:(p:PropertyItem)=>void;}
export const GeographicDiscovery:React.FC<Props>=({scope,filtered,inventory,projects,inventoryLoadError,onOpenProperty})=>{
  const data=useMemo(()=>buildPublicGeography(filtered,inventory,projects),[filtered,inventory,projects]);
  const [market,setMarket]=useState('All');
  const [viewMode,setViewMode]=useState<'corridor'|'recorded'|'list'>('corridor');
  const [plotSelection,setPlotSelection]=useState<{scope:string;keys:string[]}|null>(null);
  const selected=data.markets.some(m=>m.market===market)?market:'All';
  const groups=useMemo(()=>data.groups.filter(g=>selected==='All'||g.market===selected),[data,selected]);
  const assetMix=useMemo(()=>{
    const matching=groups.flatMap(g=>g.items);
    let office=0,retail=0,flex=0,industrial=0;
    for(const item of matching){
      const text=`${item.propertyType||''} ${item.subType||''} ${item.furnishing||''}`.toLowerCase();
      if(/cowork|co.?work|managed|flex/.test(text))flex++;
      else if(/shop|showroom|retail|food|beverage|f&b/.test(text))retail++;
      else if(/warehouse|industrial|logistics|land|plot/.test(text))industrial++;
      else office++;
    }
    return [
      {label:'Office Suites',count:office},
      {label:'Retail & Showrooms',count:retail},
      {label:'Flex & Managed',count:flex},
      {label:'Industrial & Plots',count:industrial},
    ].filter(x=>x.count>0);
  },[groups]);
  const plot=useMemo(()=>buildRecordedPlot(groups),[groups]);
  const marketEvidence=useMemo(()=>{
    const totalListings=Math.max(1,data.markets.reduce((sum,m)=>sum+m.listingCount,0));
    const map=new Map<string,{sharePct:number;densityLabel:string;leasePsfRange:string|null;salePsfRange:string|null}>();
    for(const m of data.markets){
      const mItems=data.groups.filter(g=>g.market===m.market).flatMap(g=>g.items);
      const leaseRates:number[]=[];
      const saleRates:number[]=[];
      for(const item of mItems){
        if(isPricePrivate(item))continue;
        const r=calculateRateForBasis(item,AreaRateBasis.BUILT_UP);
        if(r==null||!Number.isFinite(r)||r<=0)continue;
        if(isRentalTab(item.tab))leaseRates.push(r);
        else if(item.tab===InventoryTab.OFFICE_OUTRIGHT||item.tab===InventoryTab.SHOP_OUTRIGHT||item.tab===InventoryTab.PRE_LEASED)saleRates.push(r);
      }
      const sharePct=Math.round((m.listingCount/totalListings)*100);
      const densityLabel=sharePct>=25?'High density':sharePct>=10?'Moderate':'Focused';
      const fmtRange=(arr:number[])=>{
        if(arr.length===0)return null;
        const min=Math.min(...arr),max=Math.max(...arr);
        return min===max?formatRateValue(min)+'/sq.ft':formatRateValue(min)+' – '+formatRateValue(max)+'/sq.ft';
      };
      map.set(m.market,{sharePct,densityLabel,leasePsfRange:fmtRange(leaseRates),salePsfRange:fmtRange(saleRates)});
    }
    return map;
  },[data]);
  const selectedMarketContext=useMemo(()=>{
    if(selected==='All')return null;
    const needle=selected.toLowerCase();
    const intel=SEED_MICRO_MARKETS.find(m=>m.name.toLowerCase().split('/').some(part=>{
      const t=part.trim();
      return t&&(needle.includes(t)||t.includes(needle));
    }))??null;
    const metro=SEED_METRO_STATIONS.filter(st=>{
      const s=st.name.toLowerCase();
      if(s.includes(needle)||needle.includes(s))return true;
      if(needle.includes('viman')&&s.includes('ramwadi'))return true;
      if(needle.includes('shivaji')&&s.includes('shivaji'))return true;
      if(needle.includes('pcmc')&&(s.includes('pcmc')||s.includes('kasarwadi')||s.includes('sant tukaram')))return true;
      return false;
    });
    if(!intel&&metro.length===0)return null;
    return {intel,metro};
  },[selected]);
  const plotScope=JSON.stringify([scope,selected]);
  const picked=plotSelection?.scope===plotScope?plotSelection.keys:[];
  const plottedKeys=new Set(plot.flatMap(cell=>cell.groups.map(g=>g.key)));
  const pickedGroups=groups.filter(g=>picked.includes(g.key)&&plottedKeys.has(g.key));
  const visibleGroups=viewMode==='recorded'&&pickedGroups.length?pickedGroups:groups;
  const groupPage=useBoundedPage(visibleGroups,JSON.stringify([scope,selected,viewMode,pickedGroups.map(g=>g.key)]),GROUP_PAGE_SIZE);
  const focusRing='focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';
  return <section aria-label="Geographic property discovery" className="space-y-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5">
    <div className="space-y-1"><h2 className="text-base font-semibold">Explore by location</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Project groups from your current search. Recorded map links are not independently verified; approximate micro-market zones only until an approved TLC enquiry.</p></div>
    {inventoryLoadError?<p role="alert" className="text-xs text-[#92400E] dark:text-[#FCD34D]">Location summaries unavailable until inventory refresh succeeds.</p>:<>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3"><strong className="block text-lg">{data.groups.length}</strong>Project groups</div>
        <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3"><strong className="block text-lg">{data.markets.length}</strong>Location groups</div>
        <div className="col-span-2 sm:col-span-1 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3"><strong className="block text-lg">{data.recordedCount}</strong>Groups with approximate zone pins</div>
      </div>
      <div role="group" aria-label="Geographic discovery view" className="flex flex-wrap gap-2">{(['corridor','recorded','list'] as const).map(mode=><button key={mode} type="button" aria-pressed={viewMode===mode} onClick={()=>{setViewMode(mode);setPlotSelection(null);}} className={`min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold ${focusRing} ${viewMode===mode?'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]':'bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2]'}`}>{mode==='corridor'?'Corridor Map':mode==='recorded'?'Recorded locations':'List View'}</button>)}</div>
      {viewMode==='recorded'&&<div className="space-y-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FCFBF9] dark:bg-[#121619] p-3">
        <h3 className="font-semibold text-sm">Recorded coordinate plot</h3>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Approximate ~500m north-up zone pins from current public listings, not exact building addresses. No street basemap is loaded.</p>
        {plot.length===0?<p role="status" className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-sm">No eligible recorded coordinates. Browse the matching listings below.</p>:<>
          <div className="relative mx-auto aspect-square w-full max-w-[28rem] rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] text-[#202629]" role="group" aria-label="Recorded geographic locations">
            <span className="absolute left-3 top-2 text-xs font-semibold" aria-hidden="true">↑ N</span>
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#dedbd6_1px,transparent_1px),linear-gradient(to_bottom,#dedbd6_1px,transparent_1px)] bg-[size:20%_20%]" aria-hidden="true"/>
            {plot.map(cell=><button key={cell.key} type="button" title={cell.groups.map(g=>g.name).join(', ')} aria-label={cell.groups.map(g=>g.name).join(', ')+' — '+cell.groups.length+' approximate recorded project groups'} aria-pressed={pickedGroups.length>0&&cell.groups.every(g=>picked.includes(g.key))} style={{left:cell.x+'%',top:cell.y+'%'}} onClick={()=>setPlotSelection({scope:plotScope,keys:cell.groups.map(g=>g.key)})} className="absolute z-10 -translate-x-1/2 -translate-y-1/2 min-h-11 min-w-11 rounded-full border-2 border-white bg-[#E96932] px-2 text-xs font-bold text-[#202629] shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#202629] aria-pressed:ring-2 aria-pressed:ring-[#202629]">{cell.groups.length}</button>)}
          </div>
          <p role="status" className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">{pickedGroups.length?pickedGroups.length+' project groups selected below.':plot.reduce((n,c)=>n+c.groups.length,0)+' approximate project groups. Select a marker to show its listings.'}</p>
          {pickedGroups.length>0&&<button type="button" onClick={()=>setPlotSelection(null)} className={`min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-sm font-semibold ${focusRing}`}>Show all matching locations</button>}
        </>}
      </div>}
      {data.markets.length > 0 && viewMode==='corridor' && (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FCFBF9] dark:bg-[#121619] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Micro-market corridor (schematic, not a geographic map)</span>
            <span className="text-[#646D72] dark:text-[#9AA3A8]">Select a location to filter</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {data.markets.slice(0, 8).map((m) => {
              const ev=marketEvidence.get(m.market);
              return (
              <button
                key={`pin-${m.market}`}
                type="button"
                onClick={() => {setMarket(m.market);setPlotSelection(null);}}
                className={`flex min-h-11 flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${focusRing} ${
                  selected === m.market
                    ? 'bg-[#E96932] border-[#E96932] text-[#121619] font-semibold'
                    : 'bg-white dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]'
                }`}
              >
                <span className="flex w-full items-center justify-between gap-1">
                  <span className="truncate font-semibold">{m.market}</span>
                  <span className="ml-1 rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold shrink-0">
                    {m.listingCount}
                  </span>
                </span>
                {ev && (
                  <span className={`block w-full truncate text-[10px] ${selected === m.market ? 'text-[#121619]/85' : 'text-[#646D72] dark:text-[#9AA3A8]'}`}>
                    {ev.densityLabel} ({ev.sharePct}%){ev.leasePsfRange ? ` · ${ev.leasePsfRange}` : ev.salePsfRange ? ` · ${ev.salePsfRange}` : ''}
                  </span>
                )}
              </button>
              );
            })}
          </div>
          {assetMix.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]" aria-label="Evidence-based asset layer summary">
              <span className="font-semibold text-[#646D72] dark:text-[#9AA3A8]">Recorded asset mix:</span>
              {assetMix.map((layer) => (
                <span key={layer.label} className="rounded-md border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2 py-0.5 font-medium text-[#202629] dark:text-[#F5F5F2]">
                  {layer.label}: <strong className="font-mono-num">{layer.count}</strong>
                </span>
              ))}
            </div>
          )}
          {selectedMarketContext && (
            <div aria-label="Recorded transit and commercial hubs" className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 text-[11px] space-y-1">
              {selectedMarketContext.intel && (
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Recorded commercial hubs: </span>
                  <span className="text-[#525A5F] dark:text-[#A5AEB4]">{selectedMarketContext.intel.keyHubs.join(' · ')}</span>
                </div>
              )}
              {selectedMarketContext.metro.length > 0 && (
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Operational Pune Metro: </span>
                  <span className="text-[#525A5F] dark:text-[#A5AEB4]">{selectedMarketContext.metro.map(st=>`${st.name} (${st.line})`).join(', ')}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {data.markets.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Interactive micro-market map filter">
          <button
            type="button"
            onClick={() => {setMarket('All');setPlotSelection(null);}}
            className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${focusRing} ${
              selected === 'All'
                ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                : 'bg-[#F8F7F4] dark:bg-[#121619] border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] hover:border-[#202629]'
            }`}
          >
            All Locations ({data.groups.length})
          </button>
          {data.markets.slice(0, 12).map((m) => (
            <button
              key={m.market}
              type="button"
              onClick={() => {setMarket(m.market);setPlotSelection(null);}}
              className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${focusRing} ${
                selected === m.market
                  ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                  : 'bg-white dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]'
              }`}
            >
              {m.market} · {m.listingCount}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-1"><label htmlFor="geo-market" className="text-xs font-semibold">Micro-market summary</label><select id="geo-market" value={selected} onChange={e=>{setMarket(e.target.value);setPlotSelection(null);}} className={`w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-sm ${focusRing}`}><option value="All">All matching locations</option>{data.markets.map(m=><option key={m.market} value={m.market}>{m.market} ({m.listingCount} listings)</option>)}</select></div>
      {selected !== 'All' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E96932]/40 bg-[#FFF5EF] dark:bg-[#2B201B] px-3 py-2 text-xs">
          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
            Showing micro-market: {selected} ({visibleGroups.length} project {visibleGroups.length === 1 ? 'group' : 'groups'})
          </span>
          <button
            type="button"
            onClick={() => {setMarket('All');setPlotSelection(null);}}
            className={`min-h-11 px-2.5 font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline ${focusRing}`}
          >
            Show all locations
          </button>
        </div>
      )}
      {data.markets.length>0&&<div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col" className="p-2">Micro-market</th><th scope="col" className="p-2">Listings</th><th scope="col" className="p-2">Verified &amp; available</th><th scope="col" className="p-2">Project groups</th></tr></thead><tbody>{data.markets.filter(m=>selected==='All'||m.market===selected).map(m=><tr key={m.market} className="border-t border-[#ECE9E3] dark:border-[#252C32]"><th scope="row" className="p-2 font-medium">{m.market}</th><td className="p-2">{m.listingCount}</td><td className="p-2">{m.verifiedAvailableCount}</td><td className="p-2">{m.projectGroupCount}</td></tr>)}</tbody></table></div>}
      {data.excludedCount>0&&<p role="status" className="text-xs">Some matching records were excluded because their public identity could not be safely resolved.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{groupPage.items.map(g=>{
        const approxMapUrl=buildApproximateMapUrl(g);
        return <article key={g.key} className="min-w-0 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
          <h3 className="font-semibold text-sm break-words">{g.name}</h3><p className="text-xs">{g.market} · {g.items.length} matching listings</p>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{g.locationStatus==='recorded'?'Approximate micro-market zone (~500m) — exact building shared after approved enquiry':g.locationStatus==='conflicting'?'Conflicting map references — location withheld':g.locationStatus==='unreviewed'?'Location evidence requires review':'Map location not provided'}</p>
          {approxMapUrl&&<a href={approxMapUrl} target="_blank" rel="noopener noreferrer" data-approximate-pin="true" className={`inline-flex min-h-11 items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold ${focusRing}`}>Open approximate zone in Google Maps</a>}
          <GroupListings group={g} scope={scope} onOpenProperty={onOpenProperty}/>
        </article>;
      })}</div>
      {visibleGroups.length===0&&<p role="status" className="text-xs">No eligible geographic groups for this search.</p>}
      {groupPage.total>0&&<PublicPagination label="Project groups" {...groupPage} onPage={groupPage.setPage}/>}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No map pins are invented. Public markers and map links reflect approximate ~500m zones only; exact building addresses unlock after approved enquiry.</p>
    </>}
  </section>;
};

const GroupListings:React.FC<{group:GeographyGroup;scope:string;onOpenProperty:(p:PropertyItem)=>void}>=({group,scope,onOpenProperty})=>{
  const [open,setOpen]=useState(false);
  const page=useBoundedPage(group.items,JSON.stringify([scope,group.key]),GROUP_LISTING_PAGE_SIZE);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary className="cursor-pointer min-h-11 py-3 text-xs font-semibold">View matching listings</summary>{open&&<div className="space-y-1">{page.items.map(p=><button key={p.id} type="button" onClick={()=>onOpenProperty(p)} className="block w-full min-h-11 text-left rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]">{p.propertyCode} · {p.propertyType} · {p.transactionType}</button>)}<PublicPagination label={'Listings in '+group.name} {...page} onPage={page.setPage}/></div>}</details>;
};
