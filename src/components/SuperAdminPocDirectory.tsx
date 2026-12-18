import React, { useEffect, useState } from 'react';
import { Phone, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { ResponsiveDataList } from './ResponsiveDataList';

export interface PocAssociation {
  projectId: string;
  projectName: string;
  locality: string;
  developerName: string;
  stockStatus: string;
  name: string;
  role: string;
  revision: number;
}

export interface PocDirectoryItem {
  phone: string;
  associations: PocAssociation[];
}

interface SuperAdminPocDirectoryProps {
  enabled: boolean;
  accountKey: string;
  onOpenProjectById: (projectId: string) => void;
}

export const SuperAdminPocDirectory: React.FC<SuperAdminPocDirectoryProps> = ({
  enabled,
  accountKey,
  onOpenProjectById,
}) => {
  const [items, setItems] = useState<PocDirectoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  const loadDirectory = async (nextOffset = offset) => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        items: PocDirectoryItem[];
        total: number;
      }>(`/api/admin/project-contacts?offset=${nextOffset}&limit=${limit}`);
      if (res.ok && Array.isArray(res.data?.items)) {
        setItems(res.data.items);
        setTotal(res.data.total || res.data.items.length);
        setOffset(nextOffset);
      } else {
        setItems([]);
        setError('Unable to load centralized POC directory.');
      }
    } catch {
      setItems([]);
      setError('POC directory unavailable. Verify Super Admin session.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    setTotal(0);
    setOffset(0);
    setFilterText('');
    setError(null);
    if (enabled) {
      void loadDirectory(0);
    }
  }, [enabled, accountKey]);

  if (!enabled) return null;

  const q = filterText.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (item) =>
          item.phone.toLowerCase().includes(q) ||
          item.associations.some(
            (a) =>
              a.projectName.toLowerCase().includes(q) ||
              a.name.toLowerCase().includes(q) ||
              a.developerName.toLowerCase().includes(q)
          )
      )
    : items;

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Centralized POC Directory ({total})
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter by project, name, phone..."
            aria-label="Filter centralized POC directory"
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
          />
          <button
            type="button"
            onClick={() => void loadDirectory()}
            disabled={loading}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
          {error}
        </div>
      )}

      <ResponsiveDataList
        items={filtered}
        keyExtractor={(item) => item.phone}
        emptyState={
          <p className="py-4 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {loading ? 'Loading POC directory…' : 'No matching project contacts found.'}
          </p>
        }
        renderMobileCard={(item) => (
          <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
              <Phone className="w-3.5 h-3.5 text-[#E96932]" aria-hidden="true" />
              {item.phone}
            </div>
            <div className="space-y-1.5 pt-1 border-t border-[#ECE9E3] dark:border-[#252C32]">
              {item.associations.map((a) => (
                <div key={`${a.projectId}-${a.role}`} className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{a.name} · {a.role}</div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {a.projectName} ({a.locality}) · {a.stockStatus}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProjectById(a.projectId)}
                    className="min-h-11 shrink-0 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium hover:border-[#E96932]"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        columns={[
          {
            key: 'phone',
            header: 'Phone',
            render: (item) => <span className="font-mono-num font-semibold whitespace-nowrap">{item.phone}</span>,
          },
          {
            key: 'associations',
            header: 'Project Associations',
            render: (item) => (
              <div className="space-y-1">
                {item.associations.map((a) => (
                  <div key={`${a.projectId}-${a.role}`} className="flex items-center justify-between gap-3 text-xs">
                    <span>
                      <strong className="font-medium">{a.name}</strong> ({a.role}) — {a.projectName}, {a.locality}{' '}
                      <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">[{a.stockStatus}]</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenProjectById(a.projectId)}
                      className="text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline shrink-0"
                    >
                      Open project →
                    </button>
                  </div>
                ))}
              </div>
            ),
          },
        ]}
      />

      {total > limit && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs">
          <span className="text-[#646D72] dark:text-[#9AA3A8]">
            Showing {offset + 1}–{Math.min(offset + items.length, total)} of {total}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || offset === 0}
              onClick={() => void loadDirectory(Math.max(0, offset - limit))}
              className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || offset + limit >= total}
              onClick={() => void loadDirectory(offset + limit)}
              className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
