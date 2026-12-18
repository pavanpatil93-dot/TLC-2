import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Plus, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { UserRole } from '../types/tlc';

export interface FollowUpEntry {
  id?: string;
  requestId?: string;
  note: string;
  dueDate?: string;
  createdAt?: string;
  createdBy?: string;
}

interface EnquiryFollowUpPanelProps {
  enquiryId: string;
  enabled: boolean;
  accountKey?: string;
}

export function canAccessEnquiryFollowUps(role: UserRole | string, isStaffSession: boolean): boolean {
  return Boolean(isStaffSession && (role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN));
}

export function getKolkataDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export function classifyFollowUpDueDate(
  dueDate: string | undefined,
  todayKolkata: string
): 'today' | 'upcoming' | 'overdue' | 'none' {
  if (!dueDate) return 'none';
  if (dueDate === todayKolkata) return 'today';
  if (dueDate > todayKolkata) return 'upcoming';
  return 'overdue';
}

function makeRequestId(): string {
  return `fu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export const EnquiryFollowUpPanel: React.FC<EnquiryFollowUpPanelProps> = ({
  enquiryId,
  enabled,
  accountKey = '',
}) => {
  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState<FollowUpEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [requestId, setRequestId] = useState(makeRequestId);
  const [filter, setFilter] = useState<'all' | 'today' | 'upcoming' | 'overdue'>('all');
  const scopeRef = useRef('');

  const currentScope = `${accountKey}:${enquiryId}:${enabled}`;
  scopeRef.current = currentScope;

  const loadHistory = async () => {
    if (!enabled || !enquiryId) return;
    const requestScope = currentScope;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items?: FollowUpEntry[]; followUps?: FollowUpEntry[] }>(
        `/api/admin/enquiries/${encodeURIComponent(enquiryId)}/follow-ups`
      );
      if (scopeRef.current !== requestScope) return;
      if (res.ok && res.data) {
        setItems(res.data.items || res.data.followUps || []);
      } else {
        setError('Unable to load follow-up history.');
      }
    } catch {
      if (scopeRef.current !== requestScope) return;
      setError('Follow-up history unavailable.');
    } finally {
      if (scopeRef.current === requestScope) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setExpanded(false);
    setItems([]);
    setError(null);
    setNote('');
    setDueDate('');
    setRequestId(makeRequestId());
    setLoading(false);
  }, [enabled, enquiryId, accountKey]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && items.length === 0 && !loading) {
      void loadHistory();
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed || saving || !enabled) return;
    const requestScope = currentScope;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ item?: FollowUpEntry }>(
        `/api/admin/enquiries/${encodeURIComponent(enquiryId)}/follow-ups`,
        {
          method: 'POST',
          body: JSON.stringify({
            requestId,
            note: trimmed,
            ...(dueDate ? { dueDate } : {}),
          }),
        }
      );
      if (scopeRef.current !== requestScope) return;
      if (res.ok) {
        setNote('');
        setDueDate('');
        setRequestId(makeRequestId());
        await loadHistory();
      } else {
        setError('Could not save follow-up. Retry preserves idempotency.');
      }
    } catch {
      if (scopeRef.current !== requestScope) return;
      setError('Network error saving follow-up. Retry preserves idempotency.');
    } finally {
      if (scopeRef.current === requestScope) {
        setSaving(false);
      }
    }
  };

  if (!enabled) return null;

  const todayStr = getKolkataDateString();
  const filtered = items.filter((item) => {
    if (filter === 'all') return true;
    return classifyFollowUpDueDate(item.dueDate, todayStr) === filter;
  });

  return (
    <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-3 text-xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={handleToggle}
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left font-semibold text-[#202629] dark:text-[#F5F5F2]"
      >
        <span>Follow-up History {items.length > 0 ? `(${items.length})` : ''}</span>
        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {expanded && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'today', 'upcoming', 'overdue'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`min-h-8 rounded-full px-2.5 text-[11px] font-medium capitalize ${
                    filter === f
                      ? 'bg-[#E96932] text-[#121619]'
                      : 'border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {f}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void loadHistory()}
                disabled={loading}
                aria-label="Refresh follow-ups"
                className="min-h-8 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-2.5 py-1.5 text-[11px] text-[#92400E] dark:text-[#FCD34D]">
              {error}
            </div>
          )}

          <form onSubmit={handleAdd} className="space-y-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Add follow-up note..."
              aria-label="Follow-up note"
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-2 text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  aria-label="Next follow-up date"
                  className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
              <button
                type="submit"
                disabled={saving || !note.trim()}
                className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 font-semibold text-[#121619] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Add Follow-up'}
              </button>
            </div>
          </form>

          {filtered.length === 0 ? (
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {loading ? 'Loading follow-ups…' : 'No follow-ups in this view.'}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((item, idx) => (
                <li
                  key={item.id || item.requestId || idx}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-white dark:bg-[#171C20] p-2"
                >
                  <div className="text-[#202629] dark:text-[#F5F5F2]">{item.note}</div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-[#646D72] dark:text-[#9AA3A8]">
                    {item.dueDate && <span>Due: {item.dueDate}</span>}
                    {item.createdAt && (
                      <span>
                        {new Date(item.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
