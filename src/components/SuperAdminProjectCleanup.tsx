import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiRequest, getSessionGeneration } from '../lib/apiClient';
import type { DirectoryProject, PropertyItem } from '../types/tlc';
import type { CleanupReviewRow } from '../../server/projectCleanupReview';
import { ResponsiveDataList } from './ResponsiveDataList';
export { normalizeProjectNameKey } from '../utils/projectNameKey';

export type CleanupTab = 'all' | 'active' | 'pending' | 'archived' | 'duplicates';
interface Props {
  enabled: boolean;
  projects: DirectoryProject[];
  properties: PropertyItem[];
  onOpenProject: (project: DirectoryProject) => void;
}
interface ReviewPage {
  items: CleanupReviewRow[];
  total: number;
  offset: number;
  counts: Record<Exclude<CleanupTab, 'all'>, number>;
}
const PAGE = 50;

export const SuperAdminProjectCleanup: React.FC<Props> = ({enabled, projects, onOpenProject}) => {
  const [tab, setTab] = useState<CleanupTab>('all');
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!enabled) return null;
  async function load(nextTab: CleanupTab, offset = 0) {
    if (busy) return;
    const session = getSessionGeneration();
    setBusy(true); setError(''); setPage(null); setTab(nextTab);
    try {
      const result = await apiRequest<ReviewPage>(`/api/admin/projects/cleanup-review?queue=${nextTab}&offset=${offset}&limit=${PAGE}`);
      if (session !== getSessionGeneration()) return;
      if (result.ok && result.data) setPage(result.data);
      else setError('Authoritative project or property inventory unavailable. No archive decisions can be made.');
    } catch {
      if (session === getSessionGeneration()) setError('Review unavailable. Please retry.');
    } finally { if (session === getSessionGeneration()) setBusy(false); }
  }
  const open = (row: CleanupReviewRow) => {
    const project = projects.find(p => p.id === row.id && p.officialName === row.name);
    if (project) onOpenProject(project);
    else setError('Directory identity changed. Refresh the project directory.');
  };
  const labels: [CleanupTab,string][] = [['all','All'],['active','Active'],['pending','Verification Pending'],['archived','Archived'],['duplicates','Duplicate Review']];
  return <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="w-4 h-4 text-[#E96932]" aria-hidden="true"/> Super Admin Project Cleanup &amp; Governance</h3>
      <button type="button" disabled={busy} onClick={()=>void load(tab)} className="min-h-11 rounded-lg border px-3 text-xs font-semibold disabled:opacity-50">{busy?'Loading…':'Run cleanup review'}</button>
    </div>
    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Read-only review of the authorized directory and stored inventory. Archive and restore remain locked until stable identities and upload provenance are confirmed.</p>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Project cleanup queues">
      {labels.map(([id,label])=><button type="button" key={id} role="tab" aria-selected={tab===id} disabled={busy} onClick={()=>void load(id)} className={`min-h-11 px-3 text-xs font-semibold rounded-lg border ${tab===id?'border-[#E96932] text-[#B84514] dark:text-[#F48A5D]':''}`}>{label}{page&&id!=='all'?` (${page.counts[id]})`:''}</button>)}
    </div>
    {page && <>
      <p className="text-xs" role="status">{page.total} projects in this queue. No records changed.</p>
      <ResponsiveDataList items={page.items} keyExtractor={row=>row.id} emptyState={<p className="text-xs">No projects in this queue.</p>}
        renderMobileCard={row=><div className="rounded-lg border p-3 space-y-2 text-xs">
          <button type="button" className="min-h-11 text-left font-semibold" onClick={()=>open(row)}>{row.name}</button>
          <p>{row.locality} · {row.linkedUnits} linked units</p><p>Source: {row.provenance}</p>
          <p>{row.protection}{row.duplicate?' · Duplicate review':''}</p>
        </div>}
        columns={[
          {key:'name',header:'Project',render:row=><button type="button" className="min-h-11 text-left font-semibold" onClick={()=>open(row)}>{row.name}<span className="block text-xs font-normal">{row.locality}</span></button>},
          {key:'source',header:'Upload provenance',render:row=>row.provenance},
          {key:'units',header:'Linked units',render:row=>row.linkedUnits},
          {key:'protection',header:'Review status',render:row=>row.protection},
        ]}/>
      <div className="flex items-center justify-between text-xs">
        <button type="button" disabled={!page.offset||busy} className="min-h-11 rounded border px-3 disabled:opacity-40" onClick={()=>void load(tab,Math.max(0,page.offset-PAGE))}>Previous</button>
        <span>{page.total? page.offset+1:0}–{Math.min(page.offset+PAGE,page.total)} of {page.total}</span>
        <button type="button" disabled={page.offset+PAGE>=page.total||busy} className="min-h-11 rounded border px-3 disabled:opacity-40" onClick={()=>void load(tab,page.offset+PAGE)}>Next</button>
      </div>
    </>}
  </section>;
};
