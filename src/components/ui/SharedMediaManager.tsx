import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ImagePlus,
  Maximize2,
  Replace,
  Star,
  Trash2,
  X,
} from 'lucide-react';

export const MEDIA_CATEGORIES = [
  'Elevation',
  'Lobby',
  'Reception',
  'Common Area',
  'Parking',
  'Amenities',
  'Floor Plan',
  'Tower',
  'Unit Interior',
  'Workstations',
  'Cabin',
  'Conference Room',
  'Pantry',
  'Washroom',
  'Frontage',
  'View',
  'Other',
] as const;

export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];
export type MediaScope = 'Project' | 'Tower' | 'Unit';

export interface ManagedMediaItem {
  id: string;
  url: string;
  category: MediaCategory;
  scope?: MediaScope;
  caption?: string;
  isCover?: boolean;
  verificationStatus?: 'Pending' | 'Verified' | 'Rejected';
}

interface SharedMediaManagerProps {
  items: ManagedMediaItem[];
  onChange: (next: ManagedMediaItem[]) => void;
  onAddFiles?: (files: File[]) => void;
  allowScope?: boolean;
  photosOnRequestAllowed?: boolean;
  defaultCategory?: MediaCategory;
  defaultScope?: MediaScope;
}

/**
 * Shared mobile-first Photo & Media Manager for Properties & Projects.
 * Preserves original aspect ratios, displays standardized 16:9 gallery frames,
 * provides an uncropped fullscreen viewer, reorder controls, and per-photo metadata.
 */
export const SharedMediaManager: React.FC<SharedMediaManagerProps> = ({
  items,
  onChange,
  onAddFiles,
  allowScope = true,
  photosOnRequestAllowed = false,
  defaultCategory = 'Elevation',
  defaultScope = 'Project',
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [viewerItem, setViewerItem] = useState<ManagedMediaItem | null>(null);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (onAddFiles) {
      onAddFiles(files);
      return;
    }
    const created: ManagedMediaItem[] = files.map((file, idx) => ({
      id: `local-${Date.now()}-${idx}`,
      url: URL.createObjectURL(file),
      category: defaultCategory,
      scope: allowScope ? defaultScope : undefined,
      caption: '',
      isCover: items.length === 0 && idx === 0,
      verificationStatus: 'Pending',
    }));
    onChange([...items, ...created]);
  };

  const handleReplaceFile = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !replacingId) return;
    const file = fileList[0];
    const nextUrl = URL.createObjectURL(file);
    onChange(items.map((item) => (item.id === replacingId ? { ...item, url: nextUrl } : item)));
    setReplacingId(null);
  };

  const updateItem = (id: string, patch: Partial<ManagedMediaItem>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const setCover = (id: string) => {
    onChange(items.map((item) => ({ ...item, isCover: item.id === id })));
  };

  const removeItem = (id: string) => {
    const filtered = items.filter((item) => item.id !== id);
    if (filtered.length > 0 && !filtered.some((i) => i.isCover)) {
      filtered[0] = { ...filtered[0], isCover: true };
    }
    onChange(filtered);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">Photos &amp; Media</h3>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            {items.length} {items.length === 1 ? 'photo' : 'photos'} · 16:9 gallery preview, uncropped fullscreen view
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleReplaceFile(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4" />
            <span>Add Photos</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-6 text-center space-y-1.5">
          <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {photosOnRequestAllowed ? 'Photos on request' : 'No photos uploaded yet'}
          </div>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Upload one or multiple photos with varied dimensions; categorize each image below.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {items.map((item, index) => (
            <article
              key={item.id}
              className={`rounded-xl border bg-white dark:bg-[#171C20] overflow-hidden ${
                item.isCover ? 'border-[#E96932]' : 'border-[#E6E3DD] dark:border-[#272E34]'
              }`}
            >
              {/* Standardized 16:9 gallery frame */}
              <div className="relative aspect-[16/9] bg-[#F4F2EE] dark:bg-[#121619] overflow-hidden">
                <img
                  src={item.url}
                  alt={item.caption || `${item.category} photo`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2 left-2 flex items-center gap-1">
                  {item.isCover && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#E96932] px-2 py-0.5 text-[10px] font-bold text-[#121619]">
                      <Star className="w-3 h-3" fill="currentColor" /> Cover
                    </span>
                  )}
                  {item.verificationStatus && (
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                        item.verificationStatus === 'Verified'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-black/65 text-white'
                      }`}
                    >
                      {item.verificationStatus === 'Verified' && <CheckCircle2 className="w-3 h-3" />}
                      {item.verificationStatus}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewerItem(item)}
                  aria-label="View uncropped photo"
                  className="absolute bottom-2 right-2 min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg bg-black/60 text-white hover:bg-black/80"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>

              {/* Compact per-photo management footer */}
              <div className="p-2.5 space-y-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                <div className={`grid gap-1.5 ${allowScope ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <select
                    aria-label="Photo category"
                    value={item.category}
                    onChange={(e) => updateItem(item.id, { category: e.target.value as MediaCategory })}
                    className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  >
                    {MEDIA_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {allowScope && (
                    <select
                      aria-label="Photo scope"
                      value={item.scope || defaultScope}
                      onChange={(e) => updateItem(item.id, { scope: e.target.value as MediaScope })}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    >
                      <option value="Project">Project</option>
                      <option value="Tower">Tower</option>
                      <option value="Unit">Unit</option>
                    </select>
                  )}
                </div>

                <input
                  type="text"
                  aria-label="Optional photo caption"
                  placeholder="Optional caption"
                  value={item.caption || ''}
                  onChange={(e) => updateItem(item.id, { caption: e.target.value })}
                  className="min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />

                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveItem(index, -1)}
                      aria-label="Move photo up"
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] hover:bg-[#F4F2EE] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1}
                      onClick={() => moveItem(index, 1)}
                      aria-label="Move photo down"
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] hover:bg-[#F4F2EE] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {!item.isCover && (
                      <button
                        type="button"
                        onClick={() => setCover(item.id)}
                        className="min-h-9 px-2 rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] text-[11px] font-medium hover:border-[#E96932]"
                      >
                        Set Cover
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Replace photo"
                      onClick={() => {
                        setReplacingId(item.id);
                        replaceInputRef.current?.click();
                      }}
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] hover:bg-[#F4F2EE]"
                    >
                      <Replace className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => removeItem(item.id)}
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] text-[#DC2626] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Uncropped Fullscreen Viewer */}
      {viewerItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen photo viewer"
          className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setViewerItem(null)}
        >
          <button
            type="button"
            aria-label="Close viewer"
            onClick={() => setViewerItem(null)}
            className="absolute top-4 right-4 min-h-11 min-w-11 inline-flex items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={viewerItem.url}
            alt={viewerItem.caption || viewerItem.category}
            className="max-w-full max-h-[85vh] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="mt-3 text-xs text-white/85 text-center">
            {viewerItem.category}
            {viewerItem.scope ? ` · ${viewerItem.scope}` : ''}
            {viewerItem.caption ? ` — ${viewerItem.caption}` : ''}
          </div>
        </div>
      )}
    </section>
  );
};
