import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Share2, Trash2, X } from 'lucide-react';
import { UserRole, type PropertyItem } from '../types/tlc';
import { comparisonSelection, comparisonRows, comparisonDifferences, comparisonEconomics, comparisonShareMessage } from '../utils/propertyComparison';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';

interface CompareScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const CompareScreen: React.FC<CompareScreenProps> = ({
  onOpenProperty,
  // Comparison uses a restricted share payload, not the legacy property formatter.
}) => {
  const { properties, compareIds, toggleCompare, clearCompare, setRoute, isStaffSession, portalView, inventoryLoadError, refreshLiveWorkspace, openPropertyPage, activeAccount, isAuthenticated, activeReferral } = useTlcStore();
  const isStaff = isStaffSession && portalView === 'admin';
  const [diffOnly, setDiffOnly] = useState(false);

  const items = useMemo(() => comparisonSelection(properties, compareIds), [properties, compareIds]);
  const unavailableCount = Math.max(0, new Set(compareIds).size - items.length);
  const mixedTransactions = new Set(items.map(p=>comparisonEconomics(p).transaction)).size > 1;
  const personalized = import.meta.env.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true';
  const brokerShare = personalized && isAuthenticated && activeAccount.role === UserRole.BROKER;
  const ownReferralRequested=personalized && isAuthenticated && (brokerShare||isStaffSession);
  const [freshReferral,setFreshReferral]=useState<{accountId:string;token:string}|null>(null);
  const [shareStatus,setShareStatus]=useState('');
  useEffect(()=>{
    setFreshReferral(null);
    if(!ownReferralRequested)return;
    let cancelled=false;
    void tlcApi.getMyReferralToken().then(r=>{
      if(!cancelled&&r.ok&&r.data?.refToken)setFreshReferral({accountId:activeAccount.id,token:r.data.refToken});
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[ownReferralRequested,activeAccount.id]);
  const token=personalized?(ownReferralRequested?(freshReferral?.accountId===activeAccount.id?freshReferral.token:undefined):activeReferral?.refToken||undefined):undefined;
  const shareMessage=inventoryLoadError||(brokerShare&&!token)?null:comparisonShareMessage(items,token);
  const copyComparison=async()=>{
    if(!shareMessage)return;
    try{await navigator.clipboard.writeText(shareMessage);setShareStatus('Comparison copied.');}
    catch{setShareStatus('Clipboard unavailable. Select and copy the comparison text below.');}
  };
  const [mobileIndex,setMobileIndex]=useState(0);
  const currentIndex=Math.min(mobileIndex,Math.max(0,items.length-1));
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-12 text-center space-y-3">
        <h2 className="text-lg font-semibold">{inventoryLoadError ? 'Comparison temporarily unavailable' : unavailableCount > 0 ? 'Selected properties are no longer visible' : 'No properties selected for comparison'}</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
          {inventoryLoadError ? 'Retry the inventory refresh before comparing listings.' : 'Select up to 4 properties in Inventory to evaluate built-up rates, furnishing and commercial terms side by side.'}
        </p>
        {inventoryLoadError && <button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Retry refresh</button>}
        {unavailableCount > 0 && <button type="button" onClick={clearCompare} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Clear selection</button>}
        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          Browse Inventory
        </button>
      </div>
    );
  }

  const rows=comparisonRows(items);
  const visibleRows=comparisonDifferences(rows,diffOnly&&items.length>1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
        <div>
          <h2 className="text-base font-semibold">
            Comparing {items.length} of 4 Properties
          </h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Built-up rates · Swipe table or use mobile focus view
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setRoute('explore')} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-medium"><Plus className="w-4 h-4" aria-hidden="true"/>Browse inventory</button>
          <label className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={diffOnly && items.length > 1}
              disabled={items.length < 2}
              onChange={(e) => setDiffOnly(e.target.checked)}
              className="accent-[#E96932]"
            />
            <span>Show Differences Only</span>
          </label>
          <button
            type="button"
            onClick={() => void copyComparison()}
            disabled={!shareMessage}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Copy comparison</span>
          </button>
          {shareMessage && <a href={'https://wa.me/?text='+encodeURIComponent(shareMessage)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-medium">WhatsApp comparison</a>}
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {shareStatus && <div className="space-y-1"><p role="status" className="text-xs">{shareStatus}</p>{shareMessage&&<textarea readOnly rows={4} aria-label="Comparison sharing text" value={shareMessage} onFocus={e=>e.currentTarget.select()} className="w-full rounded-lg border p-2 text-xs bg-transparent"/>}</div>}
      {!shareMessage && <p role="status" className="text-xs">Sharing unavailable until public listing details and any required signed referral are confirmed.</p>}
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Asking amounts are not transaction values. Confirm whether GST, maintenance and other charges are included. Indicative gross yield excludes costs, vacancy and taxes; it is not an independently verified return.</p>
      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory refresh failed. Displayed listings may be out of date.</span><button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button></div>}
      {unavailableCount > 0 && <p role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{unavailableCount} selected listing(s) are not currently visible and are excluded from sharing.</p>}
      {mixedTransactions && <p className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs text-[#646D72] dark:text-[#9AA3A8]">Lease rates are monthly; sale prices are one-time amounts. Compare these separately.</p>}
      {diffOnly && visibleRows.length === 0 && <p role="status" className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs">No differences in the displayed attributes.</p>}
      <section aria-label="Mobile comparison focus" className="sm:hidden rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button type="button" disabled={currentIndex===0} onClick={()=>setMobileIndex(currentIndex-1)} className="min-h-11 rounded border px-3 text-xs">Previous</button>
          <span className="text-xs font-medium">{currentIndex+1} of {items.length}</span>
          <button type="button" disabled={currentIndex===items.length-1} onClick={()=>setMobileIndex(currentIndex+1)} className="min-h-11 rounded border px-3 text-xs">Next</button>
        </div>
        <button type="button" onClick={()=>isStaff?onOpenProperty(items[currentIndex]):openPropertyPage(items[currentIndex])} className="min-h-11 text-left text-sm font-semibold text-[#B84514] dark:text-[#F48A5D]">{items[currentIndex].projectName}</button>
        <dl className="divide-y divide-[#E6E3DD] dark:divide-[#272E34]">{visibleRows.map(row=><div key={row.label} className="grid grid-cols-2 gap-2 py-2 text-xs"><dt>{row.label}</dt><dd className={row.cells[currentIndex].status==='missing'||row.cells[currentIndex].status==='unverified'?'text-[#92400E] dark:text-[#FCD34D] break-words':'font-medium break-words'}>{row.cells[currentIndex].text}</dd></div>)}</dl>
      </section>
      <div role="region" aria-label="Property comparison table, scroll horizontally" tabIndex={0} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto focus-visible:outline-2 focus-visible:outline-[#E96932]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#ECE9E3] dark:border-[#252C32]">
              <th scope="col" className="sticky left-0 z-10 bg-[#FAF9F6] dark:bg-[#171C20] py-3 px-2.5 sm:px-4 font-semibold text-[#646D72] dark:text-[#9AA3A8] min-w-[120px] sm:min-w-[170px]">
                Attribute
              </th>
              {items.map((p) => (
                <th key={p.id} scope="col" className="py-3 px-3 sm:px-4 min-w-[170px] sm:min-w-[200px]">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
                      className="text-left hover:text-[#B84514] dark:hover:text-[#F48A5D]"
                    >
                      <div className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {p.propertyCode}
                      </div>
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {p.projectName}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompare(p.id)}
                      aria-label={`Remove ${p.projectName || p.propertyCode} from comparison`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[#E6E3DD] dark:border-[#272E34] text-[#646D72] hover:text-[#DC2626]"
                    >
                      <X className="w-4 h-4" aria-hidden="true"/>
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
            {visibleRows.map((row) => (
              <tr key={row.label} className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]">
                <th scope="row" className="sticky left-0 z-10 bg-[#FAF9F6] dark:bg-[#171C20] py-3 px-2.5 sm:px-4 font-medium text-[#646D72] dark:text-[#9AA3A8]">
                  {row.label}
                </th>
                {row.cells.map((cell, idx) => (
                  <td key={idx} className={"py-3 px-3 sm:px-4 font-mono-num font-medium break-words "+(cell.status==='missing'||cell.status==='unverified'?'text-[#92400E] dark:text-[#FCD34D]':cell.status==='na'?'text-[#646D72] dark:text-[#9AA3A8]':'')}>
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
