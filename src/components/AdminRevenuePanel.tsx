import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
type Revenue = { month: string; targetPaise: number | null; collectedPaise: number; unreconciledDeals: number };
const money = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function AdminRevenuePanel({ onOpenLedger }: { onOpenLedger: () => void }) {
  const [report, setReport] = useState<Revenue | null>(null);
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null); setError('');
    void apiRequest<Revenue>('/api/admin/revenue', { cache: 'no-store', signal: controller.signal }).then(res => {
      if (controller.signal.aborted) return;
      const data = res.data;
      if (!res.ok || !data || !/^\d{4}-\d{2}$/.test(data.month) || !Number.isSafeInteger(data.collectedPaise) ||
          data.collectedPaise < 0 || !Number.isSafeInteger(data.unreconciledDeals) || data.unreconciledDeals < 0 ||
          !(data.targetPaise === null || (Number.isSafeInteger(data.targetPaise) && data.targetPaise > 0))) {
        setError('Revenue data unavailable. Retry to load the database ledger.'); return;
      }
      setReport(data); setTarget(data.targetPaise === null ? '' : String(data.targetPaise / 100));
    }).catch(() => { if (!controller.signal.aborted) setError('Revenue data unavailable.'); });
    return () => controller.abort();
  }, [refresh]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!report || busy) return;
    const value = target.trim() === '' ? null : Math.round(Number(target) * 100);
    if (value !== null && (!Number.isSafeInteger(value) || value <= 0 || value > 100_000_000_000)) {
      setError('Enter a positive INR target or leave blank to clear.'); return;
    }
    setBusy(true); setError('');
    try {
      const response = await apiRequest<{ month: string; targetPaise: number | null }>('/api/admin/revenue/target', {
        method: 'PUT', body: JSON.stringify({ month: report.month, targetPaise: value }),
      });
      if (!response.ok || response.data?.month !== report.month || response.data.targetPaise !== value) {
        setError(response.message || 'Target save was not confirmed.'); return;
      }
      setReport(previous => previous ? { ...previous, targetPaise: value } : previous);
    } catch { setError('Target save was not confirmed.'); }
    finally { setBusy(false); }
  };
  const percent = report?.targetPaise ? Math.round(report.collectedPaise / report.targetPaise * 100) : null;
  return <section aria-label="Revenue management" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Monthly brokerage target</h2><button type="button" className="min-h-11 px-3 text-xs font-semibold underline" onClick={() => setRefresh(x => x + 1)} disabled={busy}>Refresh</button></div>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {!report ? !error && <p role="status" className="text-sm">Loading revenue…</p> : <>
      <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{report.month} · IST · recorded gross receipts (including any applicable tax)</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-[#F6F4F1] dark:bg-[#242B30] p-3"><p className="text-xs">Collected this month</p><p className="mt-1 text-lg font-bold break-words tabular-nums">{money(report.collectedPaise)}</p></div>
        <div className="rounded-lg bg-[#F6F4F1] dark:bg-[#242B30] p-3"><p className="text-xs">Monthly target</p><p className="mt-1 text-lg font-bold break-words tabular-nums">{report.targetPaise === null ? 'Not set' : money(report.targetPaise)}</p></div>
      </div>
      {percent !== null && <div><div className="flex justify-between text-xs font-semibold"><span>Target achieved</span><span>{percent}%</span></div><div className="mt-2 h-2 rounded-full bg-[#E6E3DD] dark:bg-[#30383D]"><div className="h-full rounded-full bg-[#E96932]" style={{ width: Math.min(100, percent) + '%' }} /></div></div>}
      {report.unreconciledDeals > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{report.unreconciledDeals} deals have no reconciled receipt history; figures exclude unknown receipts.</p>}
      <form onSubmit={save} className="space-y-2"><label htmlFor="monthly-receipt-target" className="text-sm font-semibold">Monthly target (₹)</label><div className="flex flex-wrap gap-2"><input id="monthly-receipt-target" type="number" min="0.01" max="1000000000" step="0.01" value={target} onChange={e => setTarget(e.target.value)} placeholder="Set target" className="flex-1 min-w-0 min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#394147] bg-transparent px-3"/><button type="submit" disabled={busy} className="min-h-11 rounded-lg px-4 bg-[#E96932] text-[#121619] font-semibold">{busy ? 'Saving…' : 'Save target'}</button></div><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Leave blank to clear the current month's target.</p></form>
    </>}
    <button type="button" onClick={onOpenLedger} className="min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#394147] font-semibold text-sm">Open brokerage ledger →</button>
  </section>;
}
