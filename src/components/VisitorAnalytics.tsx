import { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';

type Row = { label: string; views: number };
type Report = { visitors: number; live: number; views: number; seconds: number; whatsapp: number; calls: number; trend: Row[]; sources: Row[] | null; listings: Row[] | null };
type EnquiryChannelSummary = { total: number; publicShare: number; portal: number; unknown: number; brokerAttributed: number; serverTotal?: number };

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validRows(value: unknown): value is Row[] | null {
  return value === null || (Array.isArray(value) && value.every(row => row && typeof row.label === 'string' && validCount(row.views)));
}

function validReport(value: unknown): value is Report {
  if (!value || typeof value !== 'object') return false;
  const report = value as Report;
  return [report.visitors, report.live, report.views, report.seconds, report.whatsapp, report.calls].every(validCount) &&
    Array.isArray(report.trend) && validRows(report.trend) && validRows(report.sources) && validRows(report.listings);
}

function eventRate(events: number, views: number): string {
  return views > 0 ? (events / views * 100).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '—';
}

const countLabel = (count: number) => count.toLocaleString('en-IN');

function Ranking({ title, rows, total }: { title: string; rows: Row[] | null; total?: number }) {
  const sorted = [...(rows || [])].sort((a, b) => b.views - a.views);
  const max = Math.max(1, ...sorted.map(row => row.views));
  return <div className="min-w-0">
    <h4 className="mb-3 font-semibold">{title} <span className="float-right text-xs font-normal opacity-70">Views</span></h4>
    {sorted.length ? sorted.map((row, i) => <div key={i} className="mb-3">
      <div className="flex justify-between gap-2 text-xs"><span className="min-w-0 break-words">{row.label}</span><b className="shrink-0 tabular-nums">{countLabel(row.views)}{total !== undefined && total > 0 ? ' · ' + eventRate(row.views, total) + '%' : ''}</b></div>
      <div className="mt-1 h-1.5 rounded bg-slate-200 dark:bg-slate-700"><div className="h-full rounded bg-teal-600" style={{ width: Math.min(100, 100 * row.views / max) + '%' }} /></div>
    </div>) : <p className="text-sm opacity-70">No views recorded in this period.</p>}
  </div>;
}

function EnquiryChannels({ summary }: { summary: EnquiryChannelSummary }) {
  return <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-700">
    <h3 className="font-semibold">Recorded enquiry channels</h3>
    <p className="mt-1 text-xs opacity-75">All enquiry records currently loaded in this workspace; independent of the traffic date filter. No client or broker identities displayed.</p>
    {summary.serverTotal !== undefined && summary.serverTotal !== summary.total && <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-300">Loaded records: {countLabel(summary.total)} · Server summary: {countLabel(summary.serverTotal)}. These figures differ; do not treat the channel breakdown as complete.</p>}
    {summary.total === 0 ? <p className="mt-3 text-sm opacity-70">No enquiry records loaded.</p> : <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
      {[
        ['Public share link', summary.publicShare],
        ['Authenticated portal', summary.portal],
        ['Channel not recorded', summary.unknown],
        ['Broker attributed', summary.brokerAttributed],
      ].map(([label, count]) => <div key={label} className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{countLabel(count as number)}</p></div>)}
    </div>}
    <p className="mt-2 text-xs opacity-70">Broker attribution can overlap submission channels. Enquiry records are not joined to anonymous browser events; a verified lead-conversion rate is unavailable.</p>
  </div>;
}

export function VisitorAnalytics({ enquiryChannels }: { enquiryChannels?: EnquiryChannelSummary } = {}) {
  const [days, range] = useState(7);
  const [data, set] = useState<Report>();
  const [error, fail] = useState<string | null>(null);
  const [reload, refresh] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string>();
  useEffect(() => {
    let active = true;
    let busy = false;
    const controller = new AbortController();
    async function load() {
      if (busy || !active) return;
      busy = true;
      try {
        const res = await apiRequest<{ report: Report }>('/api/admin/traffic?days=' + days, { cache: 'no-store', signal: controller.signal });
        if (!active) return;
        const report = res.data?.report;
        if (!res.ok || !validReport(report)) {
          set(undefined);
          setUpdatedAt(undefined);
          fail(res.status === 401 || res.status === 403 ? 'Analytics access unavailable for this session.' : 'Visitor data unavailable. Try refreshing.');
          return;
        }
        set(report);
        fail(null);
        setUpdatedAt(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date()));
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 60000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, [days, reload]);
  const avg = data && data.visitors > 0 ? Math.round(data.seconds / data.visitors) : null;
  const max = Math.max(1, ...(data?.trend || []).map(t => t.views));
  const reset = () => { set(undefined); fail(null); setUpdatedAt(undefined); };
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="flex items-center gap-2 text-lg font-bold"><BarChart3 className="text-teal-600" />Visitor Analytics</h2><p className="mt-1 text-xs opacity-70">Recorded website activity · IST</p></div>
      <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="Traffic reporting period">
        {[1, 7, 30].map(n => <button type="button" key={n} aria-pressed={days === n} className={'min-h-11 rounded-lg px-3 font-semibold ' + (days === n ? 'bg-teal-700 text-white' : 'hover:bg-teal-500/10')} onClick={() => { if (n !== days) { reset(); range(n); } }}>{n === 1 ? 'Today' : n + ' days'}</button>)}
        <button type="button" aria-label="Refresh visitor analytics" className="min-h-11 min-w-11 flex items-center justify-center rounded-lg" onClick={() => { reset(); refresh(x => x + 1); }}><RefreshCw size={16} /></button>
      </div>
    </div>
    {error ? <p role="alert" className="my-4 text-sm">{error}</p> : !data ? <p role="status" className="my-4">Loading traffic…</p> : <>
      <p className="mt-3 text-xs opacity-70">Last successful refresh: {updatedAt} IST</p>
      <div className="my-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {Object.entries({ 'Unique browsers': countLabel(data.visitors), 'Last 5 minutes': countLabel(data.live), 'Page views': countLabel(data.views), 'Visible time / browser': avg === null ? '—' : Math.floor(avg / 60) + 'm ' + avg % 60 + 's', 'WhatsApp clicks': countLabel(data.whatsapp), 'Call clicks': countLabel(data.calls) }).map(([k, v]) =>
          <div key={k} className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">{k}</p><p className="mt-1 text-xl font-semibold tabular-nums">{v}</p></div>)}
      </div>
      <div className="mb-5 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <h3 className="text-sm font-semibold">Contact engagement</h3>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div><p className="text-xs opacity-75">WhatsApp clicks / 100 views</p><p className="mt-1 text-lg font-semibold tabular-nums">{eventRate(data.whatsapp, data.views)}</p></div>
          <div><p className="text-xs opacity-75">Call clicks / 100 views</p><p className="mt-1 text-lg font-semibold tabular-nums">{eventRate(data.calls, data.views)}</p></div>
        </div>
        <p className="mt-2 text-xs opacity-70">Click events, including repeat clicks and shares, not unique leads. Ratios can exceed 100; no confirmed conversion is inferred.</p>
      </div>
      {days > 1 && data.trend.length > 0 && <div className="mb-6"><h4 className="text-sm font-semibold">Daily unique browsers</h4>
        <div className="mt-4 flex h-28 items-end gap-1 border-b border-slate-300">
          {data.trend.map(t => <div key={t.label} className="group relative flex-1 rounded-t bg-teal-600 hover:bg-teal-400" tabIndex={0} aria-label={t.label + ' · ' + t.views + ' browsers'} style={{ height: t.views ? Math.max(3, t.views / max * 76) + '%' : '2px', backgroundColor: t.views ? undefined : '#94a3b8' }}>
            <span className={'absolute bottom-full mb-1 text-center text-xs ' + (days === 7 ? 'inset-x-0' : 'hidden group-focus:block group-hover:block bg-slate-800 text-white rounded p-1 z-10 right-0 whitespace-nowrap')}>{days === 30 ? t.label + ' · ' : ''}{t.views}</span>
          </div>)}
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs opacity-70">{data.trend.filter((_, i) => days === 7 || i === 0 || i === data.trend.length - 1).map(t => <span key={t.label}>{t.label}</span>)}</div>
      </div>}
      <div className="grid gap-6 md:grid-cols-2"><Ranking title="Most viewed properties" rows={data.listings} /><Ranking title="Traffic sources" rows={data.sources} total={data.views} /></div>
      <p className="mt-3 text-xs opacity-70">Refreshes every minute while visible. Browser estimates are not unique people; daily browser counts cannot be summed to get period uniques. Time counts visible tabs. Source share is based on recorded page views, not leads.</p>
    </>}
    {enquiryChannels && <EnquiryChannels summary={enquiryChannels} />}
  </section>;
}
