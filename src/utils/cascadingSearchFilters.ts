export type CascadingPropertyType =
  | 'All'
  | 'Office'
  | 'Retail / Shop'
  | 'Showroom'
  | 'Warehouse / Industrial'
  | 'Coworking / Managed';

export type CascadingTransactionType = 'All' | 'Lease' | 'Sale' | 'Pre-Leased' | 'Managed';

export const CASCADING_PROPERTY_TYPES: readonly CascadingPropertyType[] = [
  'All',
  'Office',
  'Retail / Shop',
  'Showroom',
  'Warehouse / Industrial',
  'Coworking / Managed',
];

export const PRIORITY_PUNE_LOCALITIES: readonly string[] = [
  'Kharadi',
  'Baner',
  'Viman Nagar',
  'Hinjewadi',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
  'Mundhwa',
  'Wagholi',
  'Shivajinagar',
];

const LOCALITY_ALIASES: ReadonlyArray<[RegExp, string]> = [
  [/\bhinj[ae]wadi\b/i, 'Hinjewadi'],
  [/\bviman\s*nagar\b/i, 'Viman Nagar'],
  [/\bkalyani\s*nagar\b/i, 'Kalyani Nagar'],
  [/\bkoregaon\s*park\b/i, 'Koregaon Park'],
  [/\bmagarpatta(?:\s*city)?\b/i, 'Magarpatta'],
  [/\bshivaji\s*nagar\b/i, 'Shivajinagar'],
  [/\bs\.?\s*b\.?\s*road\b|\bsenapati\s*bapat(?:\s*road)?\b/i, 'Senapati Bapat Road'],
  [/\bbund\s*garden(?:\s*road)?\b/i, 'Bund Garden Road'],
  [/\bkharadi\b/i, 'Kharadi'],
  [/\bbaner\b/i, 'Baner'],
  [/\bbalewadi\b/i, 'Balewadi'],
  [/\bwakad\b/i, 'Wakad'],
  [/\bmundhwa\b/i, 'Mundhwa'],
  [/\bwagholi\b/i, 'Wagholi'],
  [/\bhadapsar\b/i, 'Hadapsar'],
  [/\baundh\b/i, 'Aundh'],
  [/\bkothrud\b/i, 'Kothrud'],
  [/\byerwada\b/i, 'Yerwada'],
  [/\bpashan\b/i, 'Pashan'],
  [/\bpimpri\b/i, 'Pimpri'],
  [/\bchinchwad\b/i, 'Chinchwad'],
];

export function normalizePuneLocality(raw: string | null | undefined): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  for (const [pattern, canonical] of LOCALITY_ALIASES) {
    if (pattern.test(cleaned)) return canonical;
  }
  return cleaned.replace(/\s*,?\s*pune$/i, '').replace(/\s+/g, ' ').trim();
}

export function slugifyFilterToken(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface CascadingFilterState {
  propertyType: CascadingPropertyType;
  transactionType: CascadingTransactionType;
  locality: string; // 'All' or canonical locality name
  furnishing: string; // 'All' or asset-specific furnishing/condition label
}

export const EMPTY_CASCADING_FILTERS: CascadingFilterState = {
  propertyType: 'All',
  transactionType: 'All',
  locality: 'All',
  furnishing: 'All',
};

export interface CascadingInventoryItem {
  propertyType?: string | null;
  subType?: string | null;
  tab?: string | null;
  transactionType?: string | null;
  location?: string | null;
  furnishing?: string | null;
}

export function classifyItemPropertyType(item: CascadingInventoryItem): Exclude<CascadingPropertyType, 'All'> {
  const hay = `${item.propertyType || ''} ${item.subType || ''} ${item.tab || ''}`.toLowerCase();
  if (/cowork|co-work|managed|flex/.test(hay)) return 'Coworking / Managed';
  if (/showroom/.test(hay)) return 'Showroom';
  if (/retail|shop|f&b|food|restaurant|cafe/.test(hay)) return 'Retail / Shop';
  if (/warehouse|industrial|logistics|shed|factory|cold storage/.test(hay)) return 'Warehouse / Industrial';
  return 'Office';
}

export function classifyItemTransactionType(
  item: CascadingInventoryItem
): Exclude<CascadingTransactionType, 'All'> {
  const hay = `${item.transactionType || ''} ${item.tab || ''}`.toLowerCase();
  if (/pre[\s\-]*leased/.test(hay)) return 'Pre-Leased';
  if (/managed/.test(hay)) return 'Managed';
  if (/sale|outright|buy/.test(hay)) return 'Sale';
  return 'Lease';
}

/**
 * Step 2 — Valid Transaction Types dependent on Step 1 (Property Type).
 */
export function getAvailableTransactionTypes(
  propertyType: CascadingPropertyType
): CascadingTransactionType[] {
  if (propertyType === 'Coworking / Managed') {
    return ['Lease', 'Managed'];
  }
  return ['All', 'Lease', 'Sale', 'Pre-Leased'];
}

/**
 * Step 4 — Asset-specific Furnishing / Condition options dependent on Step 1 (Property Type).
 */
export function getFurnishingOptionsForType(propertyType: CascadingPropertyType): string[] {
  if (propertyType === 'Office') {
    return ['Bare Shell', 'Warm Shell', 'Fully Furnished', 'Plug & Play'];
  }
  if (propertyType === 'Retail / Shop' || propertyType === 'Showroom') {
    return ['Bare Shell', 'Warm Shell', 'Fitted / Ready', 'High-Street', 'Mall / Commercial Complex'];
  }
  if (propertyType === 'Warehouse / Industrial') {
    return ['PEB Shed', 'RCC', 'Cold Storage', 'Open Plot'];
  }
  if (propertyType === 'Coworking / Managed') {
    return ['Dedicated Desks', 'Private Cabin', 'Enterprise Suite'];
  }
  return ['Bare Shell', 'Warm Shell', 'Fully Furnished', 'Plug & Play', 'Fitted / Ready'];
}

export interface LocalityOptionWithCount {
  locality: string;
  count: number;
}

/**
 * Step 3 — Live Pune Locality options with property counts filtered by Steps 1 & 2.
 * Prioritizes key Pune commercial hubs and normalizes spelling variants.
 */
export function getCascadingLocalityOptions(
  items: readonly CascadingInventoryItem[],
  propertyType: CascadingPropertyType,
  transactionType: CascadingTransactionType
): LocalityOptionWithCount[] {
  const counts = new Map<string, number>();

  for (const item of items) {
    if (propertyType !== 'All' && classifyItemPropertyType(item) !== propertyType) {
      continue;
    }
    if (transactionType !== 'All') {
      const tx = classifyItemTransactionType(item);
      if (propertyType === 'Coworking / Managed' && transactionType === 'Lease') {
        if (tx !== 'Lease' && tx !== 'Managed') continue;
      } else if (tx !== transactionType) {
        continue;
      }
    }
    const loc = normalizePuneLocality(item.location);
    if (!loc) continue;
    counts.set(loc, (counts.get(loc) || 0) + 1);
  }

  const priorityIndex = new Map(PRIORITY_PUNE_LOCALITIES.map((loc, idx) => [loc.toLowerCase(), idx]));
  return Array.from(counts.entries())
    .map(([locality, count]) => ({ locality, count }))
    .sort((a, b) => {
      const pa = priorityIndex.get(a.locality.toLowerCase()) ?? 999;
      const pb = priorityIndex.get(b.locality.toLowerCase()) ?? 999;
      if (pa !== pb) return pa - pb;
      if (b.count !== a.count) return b.count - a.count;
      return a.locality.localeCompare(b.locality);
    });
}

/**
 * Clean cascading state transition: changing an upstream filter automatically resets
 * incompatible downstream selections (transactionType, furnishing, locality).
 */
export function updateCascadingFilterState(
  prev: CascadingFilterState,
  patch: Partial<CascadingFilterState>,
  items: readonly CascadingInventoryItem[]
): CascadingFilterState {
  const next: CascadingFilterState = { ...prev, ...patch };

  if (patch.propertyType !== undefined && patch.propertyType !== prev.propertyType) {
    const validTx = getAvailableTransactionTypes(next.propertyType);
    if (!validTx.includes(next.transactionType)) {
      next.transactionType = validTx[0];
    }
    const validFurnishing = getFurnishingOptionsForType(next.propertyType);
    if (next.furnishing !== 'All' && !validFurnishing.includes(next.furnishing)) {
      next.furnishing = 'All';
    }
  }

  if (
    (patch.propertyType !== undefined && patch.propertyType !== prev.propertyType) ||
    (patch.transactionType !== undefined && patch.transactionType !== prev.transactionType)
  ) {
    if (next.locality !== 'All') {
      const validLocalities = getCascadingLocalityOptions(
        items,
        next.propertyType,
        next.transactionType
      );
      if (!validLocalities.some((l) => l.locality.toLowerCase() === next.locality.toLowerCase())) {
        next.locality = 'All';
      }
    }
  }

  return next;
}

export function hasActiveCascadingFilters(state: CascadingFilterState): boolean {
  return (
    state.propertyType !== 'All' ||
    state.transactionType !== 'All' ||
    state.locality !== 'All' ||
    state.furnishing !== 'All'
  );
}

export function serializeCascadingFiltersToQuery(state: CascadingFilterState): string {
  const params = new URLSearchParams();
  if (state.propertyType !== 'All') params.set('type', slugifyFilterToken(state.propertyType));
  if (state.transactionType !== 'All') params.set('txn', slugifyFilterToken(state.transactionType));
  if (state.locality !== 'All') params.set('locality', slugifyFilterToken(state.locality));
  if (state.furnishing !== 'All') params.set('furnishing', slugifyFilterToken(state.furnishing));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function parseCascadingFiltersFromQuery(search: string): CascadingFilterState {
  const raw = String(search || '').replace(/^\?/, '');
  const params = new URLSearchParams(raw);
  const typeParam = slugifyFilterToken(params.get('type') || '');
  const txnParam = slugifyFilterToken(params.get('txn') || '');
  const locParam = slugifyFilterToken(params.get('locality') || '');
  const furnParam = slugifyFilterToken(params.get('furnishing') || '');

  const propertyType =
    CASCADING_PROPERTY_TYPES.find((t) => slugifyFilterToken(t) === typeParam) || 'All';

  const validTx = getAvailableTransactionTypes(propertyType);
  const transactionType =
    validTx.find((t) => slugifyFilterToken(t) === txnParam) || validTx[0];

  const locality = locParam
    ? normalizePuneLocality(locParam.replace(/-/g, ' '))
    : 'All';

  const validFurn = getFurnishingOptionsForType(propertyType);
  const furnishing = validFurn.find((f) => slugifyFilterToken(f) === furnParam) || 'All';

  return {
    propertyType,
    transactionType,
    locality: locality || 'All',
    furnishing,
  };
}
