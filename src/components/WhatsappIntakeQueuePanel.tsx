import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';

export type WhatsappIntakeRow = Awaited<
  ReturnType<typeof tlcApi.listWhatsappIntakeQueue>
> extends { data?: { items: Array<infer T> } }
  ? T
  : never;

type QueueStatusFilter = 'needs_review' | 'all' | 'queued' | 'published' | 'failed';

const PAGE_SIZE = 10;

function statusBadge(status: WhatsappIntakeRow['status']): { label: string; className: string } {
  switch (status) {
    case 'needs_review':
      return {
        label: 'Needs Review',
        className: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
      };
    case 'published':
      return {
        label: 'Published',
        className: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200',
      };
    case 'failed':
      return {
        label: 'Failed',
        className: 'bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200',
      };
    case 'processing':
      return {
        label: 'Processing',
        className: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200',
      };
    default:
      return {
        label: 'Queued',
        className: 'bg-[#F4F2EE] text-[#444D52] dark:bg-[#20272C] dark:text-[#C5CDD2]',
      };
  }
}

function stripUntrustedTags(raw: string | null | undefined): string {
  return String(raw || '')
    .replace(/<\/?UNTRUSTED_INPUT[^>]*>/gi, ' ')
    .replace(/\[TAG_REMOVED\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function summarizeParsed(row: WhatsappIntakeRow): { title: string; subtitle: string } {
  const payload = row.parsed_payload as
    | {
        project?: { name?: string | null; micro_market?: string | null };
        units?: Array<{ unit_number?: string | null; area_sqft?: number | null }>;
      }
    | null;
  const projectName = stripUntrustedTags(payload?.project?.name);
  const microMarket = stripUntrustedTags(payload?.project?.micro_market);
  const unitCount = Array.isArray(payload?.units) ? payload.units.length : 0;
  const cleanRaw = stripUntrustedTags(row.raw_text);
  const firstFiveWords = cleanRaw
    ? cleanRaw.split(/\s+/).filter(Boolean).slice(0, 5).join(' ')
    : '';
  const title = projectName || microMarket || firstFiveWords || 'New WhatsApp Forward';
  const parts: string[] = [];
  if (microMarket && microMarket !== title) parts.push(microMarket);
  if (unitCount > 0) parts.push(`${unitCount} unit${unitCount === 1 ? '' : 's'}`);
  if (row.message_type !== 'text') parts.push(row.message_type.toUpperCase());
  return {
    title,
    subtitle: parts.join(' · ') || 'WhatsApp webhook intake',
  };
}

interface WhatsappIntakeQueuePanelProps {
  compact?: boolean;
  onOpenInShareIntake?: (row: WhatsappIntakeRow) => void;
  onNeedsReviewCount?: (count: number) => void;
}

export const WhatsappIntakeQueuePanel: React.FC<WhatsappIntakeQueuePanelProps> = ({
  compact = false,
  onOpenInShareIntake,
  onNeedsReviewCount,
}) => {
  const [rows, setRows] = useState<WhatsappIntakeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>('needs_review');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tlcApi.listWhatsappIntakeQueue(100);
      if (res.ok && res.data && Array.isArray(res.data.items)) {
        setRows(res.data.items);
        setMigrationPending(Boolean(res.data.migrationPending));
        if (onNeedsReviewCount) {
          const pending = res.data.items.filter(
            (r) => r.status === 'needs_review' || r.status === 'queued' || r.status === 'processing'
          ).length;
          onNeedsReviewCount(pending);
        }
      } else {
        setError(res.message || 'Unable to load WhatsApp intake queue.');
      }
    } catch {
      setError('Unable to reach WhatsApp intake queue.');
    } finally {
      setLoading(false);
    }
  }, [onNeedsReviewCount]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [statusFilter]);

  const counts = useMemo(() => {
    const out = { needs_review: 0, all: rows.length, queued: 0, published: 0, failed: 0 };
    for (const r of rows) {
      if (r.status === 'needs_review') out.needs_review += 1;
      else if (r.status === 'queued' || r.status === 'processing') out.queued += 1;
      else if (r.status === 'published') out.published += 1;
      else if (r.status === 'failed') out.failed += 1;
    }
    return out;
  }, [rows]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return rows;
    if (statusFilter === 'queued') {
      return rows.filter((r) => r.status === 'queued' || r.status === 'processing');
    }
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const visibleRows = filtered.slice(0, visibleLimit);

  const handleOpen = (row: WhatsappIntakeRow) => {
    if (onOpenInShareIntake) {
      onOpenInShareIntake(row);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.href = `/share-intake?reviewId=${encodeURIComponent(row.id)}`;
    }
  };

  const handleDelete = async (row: WhatsappIntakeRow) => {
    const { title } = summarizeParsed(row);
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete "${title}" from the WhatsApp intake queue? This cannot be undone.`)
    ) {
      return;
    }
    setDeletingId(row.id);
    setError(null);
    try {
      const res = await tlcApi.deleteWhatsappIntakeQueueItem(row.id);
      if (res.ok) {
        setRows((prev) => {
          const next = prev.filter((item) => item.id !== row.id);
          if (onNeedsReviewCount) {
            const pending = next.filter(
              (r) => r.status === 'needs_review' || r.status === 'queued' || r.status === 'processing'
            ).length;
            onNeedsReviewCount(pending);
          }
          return next;
        });
      } else {
        setError(res.message || 'Unable to delete queue record.');
      }
    } catch {
      setError('Failed to delete queue record.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-label="WhatsApp Intake Review Queue"
      className={
        compact
          ? 'space-y-3 text-xs'
          : 'rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3 text-xs'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              WhatsApp Intake Queue
            </h3>
            <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200 tabular-nums">
              {counts.needs_review} needs review
            </span>
          </div>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
            Messages ingested by the WhatsApp Cloud webhook. Missing fields remain staged until reviewed; contacts stay protected in the staff vault.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="min-h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Status Filter Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter WhatsApp intake status">
        {(
          [
            ['needs_review', 'Needs Review', counts.needs_review],
            ['all', 'All', counts.all],
            ['queued', 'Queued', counts.queued],
            ['published', 'Published', counts.published],
            ['failed', 'Failed', counts.failed],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={statusFilter === id}
            onClick={() => setStatusFilter(id)}
            className={`min-h-9 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              statusFilter === id
                ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                : 'bg-[#F4F2EE] text-[#444D52] dark:bg-[#20272C] dark:text-[#B4BDC2]'
            }`}
          >
            <span>{label}</span>
            <span className="font-mono-num tabular-nums opacity-80">{count}</span>
          </button>
        ))}
      </div>

      {loading && rows.length === 0 ? (
        <div className="space-y-2 py-2" role="status" aria-label="Loading WhatsApp intake queue">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-16 rounded-xl bg-[#F4F2EE] dark:bg-[#20272C] animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : migrationPending ? (
        <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
          WhatsApp intake queue table is awaiting database migration (`public.whatsapp_intake_queue`).
        </p>
      ) : filtered.length === 0 ? (
        <div className="py-4 text-center text-[#646D72] dark:text-[#9AA3A8] flex flex-col items-center gap-1">
          <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
          <span>
            No {statusFilter === 'all' ? '' : statusBadge(statusFilter as WhatsappIntakeRow['status']).label.toLowerCase() + ' '}
            WhatsApp intake records.
          </span>
        </div>
      ) : (
        <>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Showing {visibleRows.length} of {filtered.length} records
          </p>
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-xl border border-[#E6E3DD] dark:border-[#272E34] px-3">
            {visibleRows.map((row) => {
              const badge = statusBadge(row.status);
              const { title, subtitle } = summarizeParsed(row);
              const vaultCount = Array.isArray(row.contacts_vault) ? row.contacts_vault.length : 0;
              const TypeIcon =
                row.message_type === 'document'
                  ? FileText
                  : row.message_type === 'image'
                    ? ImageIcon
                    : MessageSquare;
              return (
                <div key={row.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <TypeIcon className="w-3.5 h-3.5 text-[#E96932] shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] break-words">
                          {title}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        <span>{subtitle}</span>
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {new Date(row.created_at).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                        {vaultCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[#202629] dark:text-[#F5F5F2] font-medium">
                            <Lock className="w-3 h-3 text-[#E96932]" aria-hidden="true" />
                            {vaultCount} vaulted contact{vaultCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      {row.missing_fields?.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            Missing:
                          </span>
                          {row.missing_fields.map((field) => (
                            <span
                              key={field}
                              className="rounded bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-200"
                            >
                              {field}
                            </span>
                          ))}
                        </div>
                      )}
                      {row.discrepancy_notes?.length > 0 && (
                        <p className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                          Note: {row.discrepancy_notes.join(' · ')}
                        </p>
                      )}
                      {row.error_reason && (
                        <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]">
                          Error: {row.error_reason}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpen(row)}
                        className="min-h-9 shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-[11px] font-semibold text-[#121619]"
                      >
                        <span>Open in Share Intake</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(row)}
                        disabled={deletingId === row.id}
                        className="min-h-9 shrink-0 inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#1E1A1A] hover:bg-red-50 dark:hover:bg-red-950/40 px-2.5 text-[11px] font-semibold text-red-700 dark:text-red-300 disabled:opacity-50"
                        title="Delete / Ignore from queue"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{deletingId === row.id ? 'Deleting…' : 'Delete / Ignore'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {visibleLimit < filtered.length && (
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
              className="min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              Load more ({filtered.length - visibleLimit} remaining)
            </button>
          )}
        </>
      )}
    </section>
  );
};
