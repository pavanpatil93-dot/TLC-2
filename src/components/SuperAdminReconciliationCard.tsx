import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';

interface ReconciliationStatusData {
  confirmedAvailableCount?: number;
  databaseRecordCount?: number;
  canonicalExclusionsCount?: number;
  missingMatchesCount?: number;
  publicEligibleCount?: number;
  invalidCanonicalAmountCount?: number;
  nonPositiveBuiltUpAreaCount?: number;
  checkedAt?: string;
}

interface SuperAdminReconciliationCardProps {
  enabled: boolean;
  accountKey: string;
}

export const SuperAdminReconciliationCard: React.FC<SuperAdminReconciliationCardProps> = ({
  enabled,
  accountKey,
}) => {
  const [data, setData] = useState<ReconciliationStatusData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ReconciliationStatusData>(
        '/api/admin/inventory/reconciliation-status'
      );
      if (res.ok && res.data) {
        setData(res.data);
      } else {
        setError('Unable to load reconciliation status.');
      }
    } catch {
      setError('Reconciliation status unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    setError(null);
    if (enabled) {
      void loadStatus();
    }
  }, [enabled, accountKey]);

  if (!enabled) return null;

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Inventory Reconciliation (Read-Only)
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Confirmed</div>
            <div className="font-mono-num font-bold text-sm">{data.confirmedAvailableCount ?? 0}</div>
          </div>
          <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
            <div className="text-[#646D72] dark:text-[#9AA3A8]">DB Records</div>
            <div className="font-mono-num font-bold text-sm">{data.databaseRecordCount ?? 0}</div>
          </div>
          <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Public Eligible</div>
            <div className="font-mono-num font-bold text-sm">{data.publicEligibleCount ?? 0}</div>
          </div>
          <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
            <div className="text-[#646D72] dark:text-[#9AA3A8]">Missing Matches</div>
            <div className="font-mono-num font-bold text-sm">{data.missingMatchesCount ?? 0}</div>
          </div>
        </div>
      )}
    </section>
  );
};
