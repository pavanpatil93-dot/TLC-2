import React, { useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { MediaCategory, MediaScope, PropertyMediaItem } from '../types/tlc';

export interface PropertyMediaCardProps {
  media: PropertyMediaItem;
  index: number;
  total: number;
  categories: readonly MediaCategory[];
  towerName?: string;
  projectName?: string;
  unitNumber?: string;
  disabled?: boolean;
  canApprove?: boolean;
  onUpdate: (id: string, patch: Partial<PropertyMediaItem>) => void;
  onReplaceFile?: (id: string, file: File) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onSetCover: (index: number) => void;
  onRemove: (id: string) => void;
  onDragStart?: (index: number) => void;
  onDragOver?: (index: number) => void;
  onDrop?: (index: number) => void;
  isDragOver?: boolean;
}

export function isPlanOrDocumentCategory(category: string): boolean {
  return /floor\s*plan|layout|document|brochure|rera/i.test(category);
}

export const PropertyMediaCard: React.FC<PropertyMediaCardProps> = ({
  media,
  index,
  total,
  categories,
  towerName,
  projectName,
  unitNumber,
  disabled = false,
  canApprove = false,
  onUpdate,
  onReplaceFile,
  onMove,
  onSetCover,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  isDragOver = false,
}) => {
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const isPlanOrDoc = isPlanOrDocumentCategory(media.category);
  const isApproved = media.approvedForPublic || media.approvalStatus === 'Approved';
  const scope = media.scope || 'UNIT';

  return (
    <article
      draggable={!disabled && Boolean(onDragStart)}
      onDragStart={() => onDragStart?.(index)}
      onDragOver={(e) => {
        if (!onDragOver) return;
        e.preventDefault();
        onDragOver(index);
      }}
      onDrop={(e) => {
        if (!onDrop) return;
        e.preventDefault();
        onDrop(index);
      }}
      className={`rounded-xl border bg-[#F8F7F4] dark:bg-[#121619] overflow-hidden transition-colors ${
        isDragOver
          ? 'border-[#E96932] ring-2 ring-[#E96932]/30'
          : 'border-[#E6E3DD] dark:border-[#272E34]'
      }`}
    >
      {/* Standardized aspect-[16/9] media stage: object-contain for plans/docs, object-cover for photos */}
      <div className="relative aspect-[16/9] w-full bg-[#EFECE6] dark:bg-[#0D1012] overflow-hidden">
        <img
          src={media.url}
          alt={media.caption || `${projectName ? `${projectName} ` : ''}${media.category}`}
          loading="lazy"
          decoding="async"
          className={`w-full h-full ${isPlanOrDoc ? 'object-contain p-1.5' : 'object-cover'}`}
        />
        <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
          {index === 0 && (
            <span className="rounded-md bg-[#E96932] px-2 py-0.5 text-[10px] font-bold text-[#121619] shadow-xs">
              SELECTED COVER
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold shadow-xs ${
              isApproved
                ? 'bg-[#15803D] text-white'
                : 'bg-[#202629]/85 text-white'
            }`}
          >
            {isApproved ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <ShieldAlert className="w-3 h-3 text-[#FBBF24]" />
            )}
            <span>{isApproved ? 'Verified' : media.approvalStatus || 'Pending Review'}</span>
          </span>
        </div>
        <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
          #{index + 1} · {isPlanOrDoc ? 'Contain' : 'Cover'}
        </span>
      </div>

      {/* Visible Footer Controls */}
      <div className="p-2.5 space-y-2 text-xs">
        <input
          type="text"
          value={media.caption || ''}
          placeholder="Optional caption (e.g. Corner cabin view)..."
          aria-label={`Caption for photo ${index + 1}`}
          onChange={(e) => onUpdate(media.id, { caption: e.target.value })}
          className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-1.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
        />

        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="block text-[10px] font-semibold text-[#646D72] dark:text-[#9AA3A8] mb-0.5">
              Photo Type
            </label>
            <select
              value={media.category}
              aria-label={`Photo type for photo ${index + 1}`}
              onChange={(e) => onUpdate(media.id, { category: e.target.value as MediaCategory })}
              className="w-full min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-[11px] font-medium"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-[#646D72] dark:text-[#9AA3A8] mb-0.5">
              Scope
            </label>
            <div role="group" aria-label={`Scope for photo ${index + 1}`} className="grid grid-cols-3 gap-1">
              {(['UNIT', 'TOWER', 'PROJECT'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  aria-pressed={scope === sc}
                  onClick={() => onUpdate(media.id, { scope: sc as MediaScope })}
                  className={`min-h-9 rounded-md border text-[10px] font-semibold ${
                    scope === sc
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F]'
                  }`}
                >
                  {sc === 'UNIT' ? 'Unit' : sc === 'TOWER' ? 'Tower' : 'Proj'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <details className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1.5">
          <summary className="cursor-pointer text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {media.category} · {scope}
          </summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={media.category === cat}
                onClick={() => onUpdate(media.id, { category: cat as MediaCategory })}
                className={`min-h-8 rounded-md border px-2 text-[10px] font-medium ${
                  media.category === cat
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </details>

        <div className="flex items-center justify-between gap-1.5 text-[11px]">
          <span className="text-[#646D72] dark:text-[#9AA3A8] truncate">
            {scope === 'TOWER'
              ? `Tower: ${media.towerName || towerName || 'Not recorded'}`
              : scope === 'PROJECT'
                ? `Project: ${projectName || 'Shared'}`
                : `Unit: ${unitNumber || 'Exclusive'}`}
          </span>
          {canApprove && (
            <label className="inline-flex items-center gap-1 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={media.approvedForPublic}
                onChange={(e) =>
                  onUpdate(media.id, {
                    approvedForPublic: e.target.checked,
                    approvalStatus: e.target.checked ? 'Approved' : 'Pending Review',
                  })
                }
                className="accent-[#16A34A]"
              />
              <span>Approve</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1 pt-1.5 border-t border-[#E6E3DD] dark:border-[#272E34]">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onMove(index, -1)}
              disabled={disabled || index === 0}
              aria-label={`Move photo ${index + 1} left`}
              className="min-h-9 min-w-9 flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] disabled:opacity-40"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(index, 1)}
              disabled={disabled || index === total - 1}
              aria-label={`Move photo ${index + 1} right`}
              className="min-h-9 min-w-9 flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] disabled:opacity-40"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {index > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSetCover(index)}
                aria-label={`Make photo ${index + 1} the cover`}
                className="min-h-9 rounded-lg border border-[#E96932]/50 bg-white dark:bg-[#171C20] px-2.5 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]"
              >
                Set Cover
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onReplaceFile && (
              <>
                <input
                  ref={replaceInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onReplaceFile(media.id, file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => replaceInputRef.current?.click()}
                  aria-label={`Replace photo ${index + 1}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-[11px] font-medium text-[#202629] dark:text-[#F5F5F2] disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Replace</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onRemove(media.id)}
              disabled={disabled}
              aria-label={`Remove photo ${index + 1}`}
              className="grid min-h-9 min-w-9 place-items-center rounded-lg text-[#DC2626] hover:bg-[#FEE2E2] dark:hover:bg-[#2F1515] disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
