import React from 'react';
import { ArrowUpRight, Building2, ClipboardCheck, MessageSquare, Users, Bell, Plus, Compass, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AdminDashboardSummaryPayload } from '../lib/apiClient';
import type { AppRoute } from '../types/tlc';
const tile = 'min-w-0 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]';
const muted = 'text-[#646D72] dark:text-[#9AA3A8]';
const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('en-IN') : '—';

export function AdminBusinessOverview({ summary, inventoryError, canPost, canApprove, canManageUsers, onRoute, onReview, onActions, onRefresh }:{
  summary: AdminDashboardSummaryPayload | null; inventoryError: unknown;
  canPost: boolean; canApprove: boolean; canManageUsers: boolean;
  onRoute: (route: AppRoute) => void; onReview: () => void; onActions: () => void; onRefresh: () => Promise<boolean>;
}) {
  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshFailed, setRefreshFailed] = React.useState(false);
  const refresh = async () => {
    setRefreshing(true);
    setRefreshFailed(false);
    try { setRefreshFailed(!(await onRefresh())); }
    catch { setRefreshFailed(true); }
    finally { setRefreshing(false); }
  };
  const s = summary?.stats;
  const metrics = [
    { label: 'Live properties', value: s?.propertiesPublished, Icon: Building2, route: 'explore' },
    { label: 'Commercial projects', value: s?.projectsCommercial, Icon: Compass, route: 'projects' },
    { label: 'Open enquiries', value: s?.enquiriesOpen, Icon: MessageSquare, route: 'enquiries' },
    { label: 'Broker directory', value: s?.brokersDirectoryTotal, Icon: Users, route: 'tlc-connect' },
  ] as const;
  const notices = [
    ...(canApprove ? [
      { label: 'Developer project claims pending', value: s?.pendingDeveloperClaims, action: onReview },
      { label: 'New project requests pending', value: s?.pendingNewProjectRequests, action: onReview },
      { label: 'Developer project updates pending', value: s?.pendingDeveloperProposals, action: onReview },
      { label: 'Broker verifications pending', value: s?.pendingBrokerVerifications, action: onReview },
      { label: 'Property & media approvals pending', value: typeof s?.pendingPropertyApprovals === 'number' && typeof s?.pendingMediaApprovals === 'number' ? s.pendingPropertyApprovals + s.pendingMediaApprovals : s?.propertiesVerifiedUnpublished, action: onReview },
    ] : []),
    { label: 'Verified, not published', value: s?.propertiesVerifiedUnpublished, action: onReview },
    { label: 'Reverification required', value: s?.propertiesReverification, action: () => onRoute('reverification') },
    { label: 'Open reverification requests', value: s?.reverificationRequestsOpen, action: () => onRoute('reverification') },
    ...(canManageUsers ? [{ label: 'Accounts awaiting approval', value: s?.accountsPendingApproval, action: () => onRoute('settings') }] : []),
  ];
  const hasKnown = notices.some(row => typeof row.value === 'number');
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2"><p className={'text-xs '+muted}>{summary ? 'Database-backed workspace' : 'Waiting for verified figures'}</p><button type="button" onClick={() => void refresh()} disabled={refreshing} className="min-h-11 inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-50"><RefreshCw size={15} aria-hidden="true"/> {refreshing ? 'Refreshing…' : 'Refresh'}</button></div>
    {refreshFailed && <p role="alert" className="rounded-lg border border-amber-300 p-3 text-xs text-amber-900 dark:text-amber-200">Dashboard refresh failed. Previously verified figures may be out of date.</p>}
    {Boolean(inventoryError) && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-amber-900 dark:text-amber-200">Inventory refresh failed. Displayed figures may be out of date.</p>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {metrics.map(({label,value,Icon,route}) => <button key={route} onClick={() => onRoute(route)} type="button" className={tile+' min-h-24 p-3 text-left hover:border-[#E96932]'}><div className="flex justify-between items-start gap-1"><Icon size={18} className="text-[#E96932] shrink-0" aria-hidden="true"/><ArrowUpRight size={14} className={muted}/></div><p className="mt-2 text-2xl leading-none font-bold tabular-nums">{count(value)}</p><p className={'mt-1 text-xs '+muted}>{label}</p></button>)}
    </div>
    <section className={tile+' p-3 space-y-2'} aria-label="Dashboard notifications">
      <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold flex items-center gap-2"><Bell size={16} className="text-[#E96932]"/> Needs attention</h2><button type="button" onClick={onActions} className="min-h-11 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">All actions →</button></div>
      {!hasKnown && <p className={'text-xs '+muted}>Notification counts unavailable.</p>}
      {notices.map(({label,value,action}) => <button key={label} onClick={action} type="button" className="flex w-full min-h-11 items-center justify-between gap-2 border-t border-[#ECE9E3] dark:border-[#272E34] text-left text-sm"><span>{label}</span><span className="flex items-center gap-2 font-semibold tabular-nums">{count(value)}<ArrowUpRight size={14} className={muted}/></span></button>)}
    </section>
    <section className={tile+' p-3'} aria-label="Management shortcuts">
      <h2 className="text-sm font-semibold mb-2">Manage</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {([['explore','Properties',Building2],['projects','Projects',Compass],['enquiries','Enquiries',MessageSquare],['tlc-connect','Brokers',Users],...(canPost ? [['upload','Add property',Plus] as const] : []),...(canApprove ? [['reverification','Review listings',ShieldCheck] as const] : []),...(canManageUsers ? [['settings','Users & access',ClipboardCheck] as const] : [])] as const).map(([route,label,Icon]) => <button key={route} onClick={() => onRoute(route)} type="button" className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2 text-left text-xs font-semibold hover:border-[#E96932]"><Icon size={17} className="text-[#E96932] shrink-0"/>{label}</button>)}
      </div>
    </section>
    <div className="grid grid-cols-2 gap-2 text-xs"><div className={tile+' p-3'}><span className={muted}>Total inventory</span><p className="mt-1 font-semibold tabular-nums text-base">{count(s?.propertiesTotal)}</p></div><div className={tile+' p-3'}><span className={muted}>Registered accounts</span><p className="mt-1 font-semibold tabular-nums text-base">{count(s?.accountsTotal)}</p></div></div>
  </div>;
}
