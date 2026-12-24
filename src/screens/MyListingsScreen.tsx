import React, { useMemo, useState } from 'react';
import { Building2, Download, Edit3, Plus, Search, Share2 } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  PropertyItem,
  VerificationStatus,
  UserRole,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { getPrimaryRoleCategory } from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { getListingsForAccount } from './RoleDashboardScreen';

interface MyListingsScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

function projectKey(item: { projectId?: string; projectName: string; location: string }): string {
  return item.projectId?.trim() ? 'id:' + item.projectId.trim() : 'label:' + JSON.stringify([item.projectName.trim().toLowerCase(), item.location.trim().toLowerCase()]);
}

function promotionReady(item: PropertyItem): boolean {
  return item.portfolio === 'Commercial' && item.archiveStatus === ArchiveStatus.ACTIVE &&
    item.verificationStatus === VerificationStatus.VERIFIED && item.approvalStatus === 'Approved' &&
    item.availabilityStatus === AvailabilityStatus.AVAILABLE && !item.sourceMissingFromMasterSheet &&
    primaryAmountForProperty(item) > 0 && Boolean(item.builtUpAreaSqFt && item.builtUpAreaSqFt > 0);
}

type EditPatch = Partial<Pick<PropertyItem,'priceOrRent'|'carpetAreaSqFt'|'builtUpAreaSqFt'|'furnishing'|'bathrooms'|'ceilingHeightFt'|'powerLoadKw'>>;
function ReviewedListingEdit({item,submit}:{item:PropertyItem;submit:(id:string,patch:EditPatch)=>Promise<boolean>}){
  const [expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [draft,setDraft]=useState<Record<string,string>>({});
  const fields=[['priceOrRent',isRentalTab(item.tab)?'New monthly rent (₹)':'New asking sale price (₹)'],['carpetAreaSqFt','New carpet area (sq.ft)'],['builtUpAreaSqFt','New built-up area (sq.ft)'],['bathrooms','Washrooms'],['ceilingHeightFt','Ceiling height (ft)'],['powerLoadKw','Power load (kW)']] as const;
  const save=async(e:React.FormEvent)=>{
    e.preventDefault();if(busy)return;setError('');
    const patch:EditPatch={};
    for(const [key,label] of fields){
      const raw=draft[key]?.trim();if(!raw)continue;
      const n=Number(raw);
      if(!Number.isFinite(n)||n<0||(['priceOrRent','carpetAreaSqFt','builtUpAreaSqFt'].includes(key)&&n<=0)|| (key==='bathrooms'&&!Number.isInteger(n))){setError('Enter a valid '+label.toLowerCase()+'.');return;}
      if(n!==item[key]) Object.assign(patch,{[key]:n});
    }
    if(draft.furnishing&&draft.furnishing!==item.furnishing)patch.furnishing=draft.furnishing as FurnishingType;
    if(!Object.keys(patch).length){setError('Enter at least one changed value.');return;}
    setBusy(true);try{if(await submit(item.id,patch)){setExpanded(false);setDraft({});}else setError('Changes were not confirmed. Refresh your listing before retrying.');}catch{setError('Changes were not confirmed. Refresh before retrying.');}finally{setBusy(false);}
  };
  return <div className="w-full">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-expanded={expanded} onClick={()=>{setExpanded(v=>!v);setError('');}} className="inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 text-xs font-semibold">Edit price &amp; specifications</button>
      <a href={`mailto:support@theleasingcompany.in?subject=${encodeURIComponent(`Request edit: ${item.propertyCode || item.id}`)}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 text-xs font-semibold">Request edit</a>
    </div>
    {expanded&&<form onSubmit={save} className="mt-2 grid gap-2 rounded-lg border p-3 text-xs sm:grid-cols-2">
      <p className="sm:col-span-2">Enter only the values you want to change. Updated listings return to TLC verification before going live. Existing photos and confidential details are not overwritten.</p>
      {fields.map(([key,label])=><label key={key} className="space-y-1">{label}<input type="number" min="0" step={key==='bathrooms'?'1':'any'} value={draft[key]??''} placeholder={item[key]==null?'Not recorded':String(item[key])} onChange={e=>{const value=e.currentTarget.value;setDraft(d=>({...d,[key]:value}));}} className="block w-full min-h-11 rounded-lg border bg-transparent px-2 text-base"/></label>)}
      <label className="space-y-1">New furnishing<select value={draft.furnishing??''} onChange={e=>{const furnishing=e.currentTarget.value;setDraft(d=>({...d,furnishing}));}} className="block w-full min-h-11 rounded-lg border bg-transparent px-2"><option value="">Keep current</option>{Object.values(FurnishingType).map(v=><option key={v}>{v}</option>)}</select></label>
      {error&&<p role="alert" className="sm:col-span-2 text-[#B84514]">{error}</p>}
      <button disabled={busy} className="min-h-11 rounded-lg bg-[#E96932] px-3 font-semibold disabled:opacity-50" type="submit">{busy?'Submitting…':'Submit changes for review'}</button>
    </form>}
  </div>
}

export const MyListingsScreen: React.FC<MyListingsScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    ownListingSummaries = [],
    ownListingQuota = null,
    ownListingSummaryStatus = 'loading',
    refreshOwnListingSummaries,
    submitOwnListingEdit,
    properties,
    enquiries,
    setRoute,
    startUploadProperty,
    updatePropertyAvailability,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Verified' | 'Pending' | 'Drafts' | 'Returned'>('All');
  const [projectFilter, setProjectFilter] = useState<string>('All');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const isDeveloper = activeAccount.role === UserRole.DEVELOPER;

  const handleExportOwnListings = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportNotice(null);
    const res = await tlcApi.exportMyPropertiesCsv();
    setExportBusy(false);
    if (!res.ok || !res.data?.csv) {
      setExportNotice(res.message || 'Unable to export your listings right now.');
      return;
    }
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = res.data.filename || 'tlc-my-properties.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setExportNotice(`Exported ${res.data.count} of your own commercial listing(s) to CSV.`);
  };

  const accountListings = useMemo(() => {
    const active = properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE);
    return roleCategory === 'admin' ? active : getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name);
  }, [properties, roleCategory, activeAccount.id, activeAccount.name, ownListingSummaries]);
  const developerProjects = useMemo(() => {
    if (!isDeveloper) return [];
    const groups = new Map<string, { key: string; name: string; location: string; listings: number; ready: number; enquiries: number; visitRequests: number; scheduled: number; attributed: number }>();
    for (const item of accountListings) {
      if (item.portfolio !== 'Commercial' || item.submittedById !== activeAccount.id) continue;
      const key = projectKey(item);
      const group = groups.get(key) ?? { key, name: item.projectName || 'Project not recorded', location: item.location, listings: 0, ready: 0, enquiries: 0, visitRequests: 0, scheduled: 0, attributed: 0 };
      group.listings++;
      if (promotionReady(item)) group.ready++;
      groups.set(key, group);
    }
    const ownedListings = new Map(accountListings.filter(p => p.portfolio === 'Commercial' && p.submittedById === activeAccount.id).map(p => [p.id, p]));
    const seen = new Set<string>();
    for (const enquiry of enquiries) {
      if (enquiry.ownerAccountId !== activeAccount.id || seen.has(enquiry.id)) continue;
      const linked = enquiry.propertyId ? ownedListings.get(enquiry.propertyId) : undefined;
      if (!linked) continue;
      const group = groups.get(projectKey(linked));
      if (!group) continue;
      seen.add(enquiry.id);
      group.enquiries++;
      if (enquiry.kind === 'Site Visit') group.visitRequests++;
      if (enquiry.status === 'Site Visit Scheduled') group.scheduled++;
      if (enquiry.referringBrokerId) group.attributed++;
    }
    return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name) || a.location.localeCompare(b.location));
  }, [isDeveloper, activeAccount.id, accountListings, enquiries]);
  const verifiedCount = accountListings.filter(p => p.verificationStatus === VerificationStatus.VERIFIED).length;
  const counts = { Drafts:accountListings.filter(p=>p.approvalStatus==='Draft').length, Returned:accountListings.filter(p=>p.approvalStatus==='Returned for Correction').length, All: accountListings.length, Verified: verifiedCount, Pending: accountListings.length - verifiedCount };
  const availabilityOptions = [AvailabilityStatus.AVAILABLE, AvailabilityStatus.ON_HOLD, AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.LEASED, AvailabilityStatus.SOLD];
  const myListings = useMemo(() => {
    return accountListings.filter((p) => {
      if(statusFilter==='Drafts'&&p.approvalStatus!=='Draft')return false;
      if(statusFilter==='Returned'&&p.approvalStatus!=='Returned for Correction')return false;
      if (isDeveloper && projectFilter !== 'All' && (p.submittedById !== activeAccount.id || projectKey(p) !== projectFilter)) return false;
      if (
        statusFilter === 'Verified' &&
        p.verificationStatus !== VerificationStatus.VERIFIED
      ) {
        return false;
      }
      if (
        statusFilter === 'Pending' &&
        p.verificationStatus === VerificationStatus.VERIFIED
      ) {
        return false;
      }
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${p.propertyCode} ${p.projectName} ${p.location} ${p.propertyType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accountListings, statusFilter, query, isDeveloper, projectFilter, activeAccount.id]);

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            {isDeveloper ? 'Developer Project Workspace' : 'My Property Listings'}
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {roleCategory!=='admin' ? 'Manage availability and track publication for your submitted properties.' : 'Manage pricing, availability, photos, and verification status for your submitted units'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {roleCategory !== 'admin' && (
            <button
              type="button"
              disabled={exportBusy || accountListings.length === 0}
              onClick={() => void handleExportOwnListings()}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              <Download className="w-3.5 h-3.5 text-[#E96932]" />
              <span>{exportBusy ? 'Exporting…' : 'Export My Listings (CSV)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => startUploadProperty(null)}
            className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Post New Property</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs text-[#202629] dark:text-[#F5F5F2]">
          {exportNotice}
        </div>
      )}

      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory refresh failed. Displayed listings may be out of date.</span><button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button></div>}
      {roleCategory === 'broker' && (() => {
        const localActiveSlots = accountListings.filter(
          (p) =>
            p.portfolio === 'Commercial' &&
            p.archiveStatus !== ArchiveStatus.ARCHIVED &&
            p.approvalStatus !== 'Draft' &&
            ![
              AvailabilityStatus.SOLD,
              AvailabilityStatus.LEASED,
              AvailabilityStatus.NOT_AVAILABLE,
              AvailabilityStatus.WITHDRAWN,
            ].includes(p.availabilityStatus),
        ).length;
        const activeSlots = ownListingQuota ? ownListingQuota.activeCount : localActiveSlots;
        const limit = ownListingQuota ? ownListingQuota.freeLimit : 50;
        const remaining = ownListingQuota ? ownListingQuota.remaining : Math.max(0, limit - activeSlots);
        return (
          <div role="status" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Broker Free Quota:</strong> {activeSlots} / {limit} active free listings used
              {remaining === 0 ? ' (free limit reached; save new entries as Draft or close old listings — paid expansion remains gated during beta)' : ` (${remaining} remaining)`}.
            </span>
            <span className="text-[#646D72] dark:text-[#9AA3A8]">Joint deals settle 50:50 net</span>
          </div>
        );
      })()}
      {isDeveloper && <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Commercial project performance</h3><p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">Account-linked commercial inventory and enquiries currently loaded. No estimated leads, revenue, or completed site visits.</p></div><button type="button" onClick={() => setRoute('enquiries')} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold">Open enquiry workspace</button></div>
        {ownListingSummaryStatus!=='ready' || inventoryLoadError ? <p role="status" className="text-xs text-[#B84514] dark:text-[#F48A5D]">Project figures withheld while inventory refresh is unavailable.</p> : developerProjects.length === 0 ? <p className="text-sm">No commercial listings explicitly linked to this developer account.</p> : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{developerProjects.map(project => <article key={project.key} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2"><div><h4 className="font-semibold text-sm">{project.name}</h4><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{project.location || 'Location not recorded'}</p></div><div className="grid grid-cols-2 gap-2 text-xs">{[['Linked listings', project.listings], ['Promotion checks passed', project.ready], ['Recorded enquiries', project.enquiries], ['Site visit requests', project.visitRequests], ['Scheduled status', project.scheduled], ['Broker-attributed enquiries', project.attributed]].map(([label, value]) => <div key={label} className="rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] p-2"><p>{label}</p><p className="font-semibold text-base tabular-nums">{value}</p></div>)}</div><button type="button" aria-pressed={projectFilter === project.key} onClick={() => { setProjectFilter(project.key); setStatusFilter('All'); setQuery(''); }} className="min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold">View linked listings</button></article>)}</div>}
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Promotion checks use recorded approval, verification, availability, price and built-up area; not a guarantee of publication or ranking. Paid promotion and lead billing are not enabled by this workspace. Project-only enquiries without an account-linked property are not attributed here.</p>
      </section>}
      {roleCategory!=='admin' && ownListingSummaryStatus!=='ready' && <div role="status" className="rounded-lg border p-3 text-xs">{ownListingSummaryStatus==='loading'?'Loading your account listings…':'Unable to load your account listings.'}<button type="button" onClick={()=>void refreshOwnListingSummaries?.()} className="min-h-11 px-3 font-semibold text-[#B84514]">Retry</button></div>}
      {roleCategory!=='admin' && <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Submit changed pricing and specifications for TLC review. For unit details or photo corrections, use Request edit. Availability updates do not approve a listing.</p>}
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34]">
          {(['All', 'Verified', 'Pending', 'Drafts', 'Returned'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              aria-pressed={statusFilter === tab}
              className={`min-h-11 px-3 rounded-md focus-visible:outline-2 focus-visible:outline-[#E96932] text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {tab === 'Pending' ? 'Not verified' : tab} ({counts[tab]})
            </button>
          ))}
        </div>

        <div className="relative min-w-0 w-full sm:w-72">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search my listings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Project, code or location"
            className="w-full min-h-11 pl-9 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
          />
        </div>
      </div>

      {isDeveloper && <label className="flex flex-wrap items-center gap-2 text-xs">Project filter<select value={projectFilter} onChange={e => setProjectFilter(e.target.value)} className="min-h-11 max-w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3"><option value="All">All listings</option>{developerProjects.map(project => <option key={project.key} value={project.key}>{project.name} · {project.location}</option>)}</select></label>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status" aria-live="polite">{myListings.length} of {accountListings.length} listings</span>
        {(query || statusFilter !== 'All' || projectFilter !== 'All') && <button type="button" onClick={() => { setQuery(''); setStatusFilter('All'); setProjectFilter('All'); }} className="min-h-11 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]">Clear filters</button>}
      </div>
      {/* Listings Table / Cards */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {myListings.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Building2 className="w-6 h-6 text-[#737C82] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {(inventoryLoadError || (roleCategory!=='admin' && ownListingSummaryStatus!=='ready')) && accountListings.length === 0 ? 'Listings temporarily unavailable' : accountListings.length > 0 ? 'No matching listings' : 'No listings posted under this account yet'}
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {inventoryLoadError && accountListings.length === 0 ? 'Retry the inventory refresh above.' : accountListings.length > 0 ? 'Try another project, location or verification filter.' : 'Post a property with carpet area, asking price, and interior photos to start receiving enquiries.'}
              </p>
            </div>
            {accountListings.length > 0 ? <button type="button" onClick={() => { setQuery(''); setStatusFilter('All'); setProjectFilter('All'); }} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Reset filters</button> : !inventoryLoadError && <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Your First Property</span>
            </button>}
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {myListings.map((item) => {
              const amount = primaryAmountForProperty(item);
              const priceText = amount > 0 ? formatIndianCurrency(amount, isRentalTab(item.tab)) : 'On request';
              const photoCount = item.mediaItems?.length || item.images?.length || 0;

              return (
                <div
                  key={item.id}
                  className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {item.projectName}
                      </span>
                      <span className="font-mono-num text-xs text-[#646D72] dark:text-[#9AA3A8]">
                        · {item.propertyCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {item.location} · {item.carpetAreaSqFt > 0 ? `${formatNumber(item.carpetAreaSqFt)} sq.ft carpet` : 'Carpet not provided'} · {item.builtUpAreaSqFt && item.builtUpAreaSqFt > 0 ? `${formatNumber(item.builtUpAreaSqFt)} sq.ft built-up` : 'Built-up not provided'} · {item.furnishing || 'Fit-out not provided'} ·{' '}
                      {photoCount} photo{photoCount === 1 ? '' : 's'} ·{' '}
                      <span
                        className={
                          item.verificationStatus === VerificationStatus.VERIFIED
                            ? 'text-[#16A34A] font-medium'
                            : 'text-[#D97706] font-medium'
                        }
                      >
                        {item.verificationStatus}
                      </span>
                      {roleCategory!=='admin' && <span> · {ownListingSummaries.find(p=>p.id===item.id)?.isLive===true?'Live':ownListingSummaries.find(p=>p.id===item.id)?.isLive===false?'Not live':'Publication unconfirmed'}</span>}
                      {isDeveloper && <span> · {item.approvalStatus || 'Approval not recorded'} · {promotionReady(item) ? 'Promotion checks passed' : 'Review publication requirements'}</span>}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="w-full sm:w-auto text-base font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2] sm:mr-2">
                      {priceText}
                    </span>

                    <select
                      aria-label={`Availability for ${item.propertyCode}`}
                      value={item.availabilityStatus}
                      onChange={(e) =>
                        updatePropertyAvailability(item.id, e.target.value as AvailabilityStatus)
                      }
                      className="min-h-11 max-w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm"
                    >
                      {!availabilityOptions.includes(item.availabilityStatus) && <option value={item.availabilityStatus} disabled>{item.availabilityStatus}</option>}
                      <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                      <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                      <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                      <option value={AvailabilityStatus.LEASED}>Leased</option>
                      <option value={AvailabilityStatus.SOLD}>Sold</option>
                    </select>

                    {(roleCategory === 'admin' || item.submittedById === activeAccount.id) && (
                      <button
                        type="button"
                        onClick={() => startUploadProperty(item)}
                        className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#E8622A]" />
                        <span>{roleCategory === 'admin' ? 'Edit & Photos' : 'Edit Property'}</span>
                      </button>
                    )}

                    {roleCategory!=='admin' && submitOwnListingEdit && <ReviewedListingEdit key={activeAccount.id+':'+item.id} item={item} submit={submitOwnListingEdit}/>}
                    {(roleCategory === 'admin' ||
                      (roleCategory === 'broker' && ownListingSummaries.some(p => p.id === item.id && p.isLive === true)) ||
                      (roleCategory === 'owner' && item.submittedById === activeAccount.id && item.approvalStatus === 'Approved')) && (
                      <button
                        type="button"
                        onClick={() => onShareProperties([item])}
                        className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#E96932]" />
                        <span>Share</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
