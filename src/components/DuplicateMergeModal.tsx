import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitMerge, Loader2, RefreshCw, X } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import type { DuplicateProjectAuditReport } from '../utils/projectDuplicateAudit';

interface DuplicateMergeModalProps {
  open: boolean;
  onClose: () => void;
  onMerged?: () => void;
}

export const DuplicateMergeModal: React.FC<DuplicateMergeModalProps> = ({
  open,
  onClose,
  onMerged,
}) => {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<DuplicateProjectAuditReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [tab, setTab] = useState<'A' | 'B' | 'C'>('A');
  const [toast, setToast] = useState<string | null>(null);

  const loadAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tlcApi.getDuplicateProjectsAudit();
      if (!res.ok || !res.data?.report) {
        setError(res.message || 'Could not load duplicate audit.');
        return;
      }
      setReport(res.data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load duplicate audit.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setToast(null);
      void loadAudit();
    }
  }, [open]);

  if (!open) return null;

  const handleMerge = async (duplicateId: string, masterId: string, label: string) => {
    const key = `${duplicateId}->${masterId}`;
    setBusyKey(key);
    setError(null);
    setToast(null);
    try {
      const res = await tlcApi.executeProjectMerge({
        duplicateId,
        masterId,
        reason: `Admin Merge UI: ${label}`,
      });
      if (!res.ok) {
        setError(res.message || 'Merge failed.');
        return;
      }
      setToast(
        `Merged ${duplicateId} → ${masterId} (${res.data?.propertiesRepointed ?? 0} properties, ${res.data?.mediaRepointed ?? 0} media re-pointed).`
      );
      await loadAudit();
      onMerged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Merge failed.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Merge Duplicate Projects"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] shadow-xl overflow-hidden">
        <header className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-[#E6E3DD] dark:border-[#272E34]">
          <div className="flex items-center gap-2 min-w-0">
            <GitMerge className="w-4 h-4 text-[#E96932] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
              Merge Duplicate Projects
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadAudit()}
              disabled={loading}
              aria-label="Refresh audit"
              className="h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-9 w-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="px-4 pt-3 pb-2 flex flex-wrap items-center gap-1.5 border-b border-[#E6E3DD] dark:border-[#272E34]">
          {([
            ['A', `High Confidence (${report?.groupA.length ?? 0})`],
            ['B', `Needs Review (${report?.groupB.length ?? 0})`],
            ['C', `Non-Project (${report?.groupC.length ?? 0})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`h-9 px-3 rounded-full text-xs font-semibold border transition-colors ${
                tab === key
                  ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#5C6469] dark:text-[#9AA3A8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {toast && (
            <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 px-3 py-2 font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-700 px-3 py-2 font-semibold text-red-900 dark:text-red-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-[#646D72]">
              <Loader2 className="w-4 h-4 animate-spin text-[#E96932]" />
              <span>Scanning active projects…</span>
            </div>
          ) : !report ? null : tab === 'A' ? (
            report.groupA.length === 0 ? (
              <p className="py-8 text-center text-[#646D72]">No high-confidence duplicate clusters found.</p>
            ) : (
              report.groupA.map((cluster) => (
                <div
                  key={cluster.master.id}
                  className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        KEEP {cluster.master.code}
                      </span>{' '}
                      <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {cluster.master.officialName}
                      </span>
                      <p className="text-[11px] text-[#646D72]">
                        {cluster.master.locality || 'Pune'} · {cluster.master.maharera || 'No MahaRERA'} ·{' '}
                        {cluster.master.links.properties} props / {cluster.master.links.media} media
                      </p>
                    </div>
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                      {cluster.reasons.join('; ')}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {cluster.duplicates.map((dup) => {
                      const key = `${dup.id}->${cluster.master.id}`;
                      return (
                        <div
                          key={dup.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono-num font-semibold">{dup.code}</span>{' '}
                            <span>{dup.officialName}</span>
                            <span className="text-[10.5px] text-[#646D72] ml-1.5">
                              ({dup.locality || '-'} · {dup.links.properties}p/{dup.links.media}m)
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleMerge(dup.id, cluster.master.id, cluster.reasons.join('; '))
                            }
                            className="h-8 px-3 rounded-lg bg-[#E96932] text-[#121619] font-bold text-[11px] disabled:opacity-50"
                          >
                            {busyKey === key ? 'Merging…' : `Merge into ${cluster.master.code}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )
          ) : tab === 'B' ? (
            report.groupB.length === 0 ? (
              <p className="py-8 text-center text-[#646D72]">No borderline pairs need review.</p>
            ) : (
              report.groupB.slice(0, 50).map((pair) => (
                <div
                  key={`${pair.a.id}-${pair.b.id}`}
                  className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] p-3 flex flex-col gap-2"
                >
                  <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {pair.reason}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-2">
                      <div className="font-bold">
                        <span className="font-mono-num">{pair.a.code}</span> {pair.a.officialName}
                      </div>
                      <div className="text-[10.5px] text-[#646D72]">
                        {pair.a.locality || '-'} · {pair.a.links.properties}p/{pair.a.links.media}m
                      </div>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleMerge(pair.b.id, pair.a.id, pair.reason)}
                        className="mt-1.5 h-7 px-2.5 rounded bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-[10.5px] font-semibold disabled:opacity-50"
                      >
                        Keep {pair.a.code}
                      </button>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-2">
                      <div className="font-bold">
                        <span className="font-mono-num">{pair.b.code}</span> {pair.b.officialName}
                      </div>
                      <div className="text-[10.5px] text-[#646D72]">
                        {pair.b.locality || '-'} · {pair.b.links.properties}p/{pair.b.links.media}m
                      </div>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleMerge(pair.a.id, pair.b.id, pair.reason)}
                        className="mt-1.5 h-7 px-2.5 rounded bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-[10.5px] font-semibold disabled:opacity-50"
                      >
                        Keep {pair.b.code}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )
          ) : report.groupC.length === 0 ? (
            <p className="py-8 text-center text-[#646D72]">No non-project / micro-location entries found.</p>
          ) : (
            report.groupC.map((entry) => (
              <div
                key={entry.project.id}
                className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono-num font-bold">{entry.project.code}</span>{' '}
                  <span className="font-semibold">{entry.project.officialName}</span>
                  <span className="text-[10.5px] text-[#646D72] ml-2">{entry.reason}</span>
                </div>
                <span className="text-[10.5px] text-[#646D72]">
                  {entry.project.links.properties}p/{entry.project.links.media}m
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default DuplicateMergeModal;
