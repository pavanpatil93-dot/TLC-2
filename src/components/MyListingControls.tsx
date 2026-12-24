import React, { useState } from 'react';
import { AvailabilityStatus, FurnishingType, PropertyItem } from '../types/tlc';
import { isRentalTab } from '../utils/calculations';

export type ListingEditPatch = Partial<
  Pick<
    PropertyItem,
    'priceOrRent' | 'carpetAreaSqFt' | 'builtUpAreaSqFt' | 'furnishing' | 'bathrooms' | 'ceilingHeightFt' | 'powerLoadKw'
  >
>;

export function AvailabilitySelect({
  propertyCode,
  value,
  options,
  onChange,
}: {
  propertyCode: string;
  value: AvailabilityStatus;
  options: AvailabilityStatus[];
  onChange: (next: AvailabilityStatus) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
      <span>Availability</span>
      <select
        aria-label={`Availability for ${propertyCode}`}
        value={value}
        onChange={(e) => onChange(e.target.value as AvailabilityStatus)}
        className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]"
      >
        {options.map((st) => (
          <option key={st} value={st}>
            {st}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ReviewedListingEdit({
  item,
  submit,
}: {
  item: PropertyItem;
  submit: (id: string, patch: ListingEditPatch) => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const fields = [
    ['priceOrRent', isRentalTab(item.tab) ? 'New monthly rent (₹)' : 'New asking sale price (₹)'],
    ['carpetAreaSqFt', 'New carpet area (sq.ft)'],
    ['builtUpAreaSqFt', 'New built-up area (sq.ft)'],
    ['bathrooms', 'Washrooms'],
    ['ceilingHeightFt', 'Ceiling height (ft)'],
    ['powerLoadKw', 'Power load (kW)'],
  ] as const;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    const patch: ListingEditPatch = {};
    for (const [key, label] of fields) {
      const raw = draft[key]?.trim();
      if (!raw) continue;
      const n = Number(raw);
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        (['priceOrRent', 'carpetAreaSqFt', 'builtUpAreaSqFt'].includes(key) && n <= 0) ||
        (key === 'bathrooms' && !Number.isInteger(n))
      ) {
        setError('Enter a valid ' + label.toLowerCase() + '.');
        return;
      }
      if (n !== item[key]) Object.assign(patch, { [key]: n });
    }
    if (draft.furnishing && draft.furnishing !== item.furnishing) {
      patch.furnishing = draft.furnishing as FurnishingType;
    }
    if (!Object.keys(patch).length) {
      setError('Enter at least one changed value.');
      return;
    }
    setBusy(true);
    try {
      if (await submit(item.id, patch)) {
        setExpanded(false);
        setDraft({});
      } else {
        setError('Changes were not confirmed. Refresh your listing before retrying.');
      }
    } catch {
      setError('Changes were not confirmed. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((v) => !v);
            setError('');
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold"
        >
          Edit price &amp; specifications
        </button>
        <a
          href={`mailto:support@theleasingcompany.in?subject=${encodeURIComponent(`Request edit: ${item.propertyCode || item.id}`)}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold"
        >
          Request edit
        </a>
      </div>
      {expanded && (
        <form onSubmit={save} className="mt-2 grid gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 text-xs sm:grid-cols-2">
          <p className="sm:col-span-2">
            Enter only the values you want to change. Updated listings return to TLC verification before going live. Existing photos and confidential details are not overwritten.
          </p>
          {fields.map(([key, label]) => (
            <label key={key} className="space-y-1">
              {label}
              <input
                type="number"
                min="0"
                step={key === 'bathrooms' ? '1' : 'any'}
                value={draft[key] ?? ''}
                placeholder={item[key] == null ? 'Not recorded' : String(item[key])}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  setDraft((d) => ({ ...d, [key]: value }));
                }}
                className="block w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-base"
              />
            </label>
          ))}
          <label className="space-y-1">
            New furnishing
            <select
              value={draft.furnishing ?? ''}
              onChange={(e) => {
                const furnishing = e.currentTarget.value;
                setDraft((d) => ({ ...d, furnishing }));
              }}
              className="block w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"
            >
              <option value="">Keep current</option>
              {Object.values(FurnishingType).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="sm:col-span-2 text-[#B84514]">
              {error}
            </p>
          )}
          <button
            disabled={busy}
            className="min-h-11 rounded-lg bg-[#E96932] px-3 font-semibold text-[#121619] disabled:opacity-50"
            type="submit"
          >
            {busy ? 'Submitting…' : 'Submit changes for review'}
          </button>
        </form>
      )}
    </div>
  );
}
