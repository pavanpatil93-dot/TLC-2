import { InventoryTab } from '../types/tlc.js';

export const COMMERCIAL_ASSET_CATEGORIES = [
  'Office',
  'Retail',
  'Coworking / Flexible Workspace',
  'Industrial',
  'Warehouse / Logistics',
  'Commercial Land',
  'Hospitality',
  'Food & Beverage',
  'Healthcare / Wellness',
  'Education / Institutional',
  'Specialized Commercial',
  'Commercial Building / Development',
] as const;

export type CommercialAssetCategory = (typeof COMMERCIAL_ASSET_CATEGORIES)[number];

const COMMERCIAL_CATEGORY_ALIASES: Record<string, CommercialAssetCategory> = {
  'office': 'Office',
  'office space': 'Office',
  'pre-leased office': 'Office',
  'it office': 'Office',
  'it park office': 'Office',
  'corporate office': 'Office',
  'commercial office': 'Office',
  'commercial office / retail': 'Office',
  'retail': 'Retail',
  'shop': 'Retail',
  'showroom': 'Retail',
  'showroom / retail shop': 'Retail',
  'retail shop': 'Retail',
  'coworking': 'Coworking / Flexible Workspace',
  'co-working': 'Coworking / Flexible Workspace',
  'flexible workspace': 'Coworking / Flexible Workspace',
  'coworking / flexible workspace': 'Coworking / Flexible Workspace',
  'industrial': 'Industrial',
  'industrial gala / shed': 'Industrial',
  'factory': 'Industrial',
  'manufacturing': 'Industrial',
  'warehouse': 'Warehouse / Logistics',
  'warehouse / godown': 'Warehouse / Logistics',
  'logistics': 'Warehouse / Logistics',
  'godown': 'Warehouse / Logistics',
  'warehouse / logistics': 'Warehouse / Logistics',
  'commercial land': 'Commercial Land',
  'commercial land / plot': 'Commercial Land',
  'commercial plot': 'Commercial Land',
  'land': 'Commercial Land',
  'plot': 'Commercial Land',
  'hospitality': 'Hospitality',
  'hotel': 'Hospitality',
  'resort': 'Hospitality',
  'food & beverage': 'Food & Beverage',
  'f&b': 'Food & Beverage',
  'restaurant': 'Food & Beverage',
  'cafe': 'Food & Beverage',
  'healthcare': 'Healthcare / Wellness',
  'healthcare / wellness': 'Healthcare / Wellness',
  'clinic': 'Healthcare / Wellness',
  'hospital': 'Healthcare / Wellness',
  'education': 'Education / Institutional',
  'education / institutional': 'Education / Institutional',
  'institutional': 'Education / Institutional',
  'school': 'Education / Institutional',
  'college': 'Education / Institutional',
  'specialized commercial': 'Specialized Commercial',
  'commercial investment': 'Specialized Commercial',
  'pre-leased commercial': 'Specialized Commercial',
  'commercial building / development': 'Commercial Building / Development',
  'commercial building': 'Commercial Building / Development',
  'development': 'Commercial Building / Development',
};

const COMMERCIAL_INVENTORY_TABS = new Set<InventoryTab>([
  InventoryTab.OFFICE_LEASE,
  InventoryTab.OFFICE_OUTRIGHT,
  InventoryTab.SHOP_LEASE,
  InventoryTab.SHOP_OUTRIGHT,
  InventoryTab.PRE_LEASED,
]);

export function resolveCommercialAssetCategory(raw: string): CommercialAssetCategory | null {
  const clean = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return null;
  const exact = COMMERCIAL_ASSET_CATEGORIES.find((c) => c.toLowerCase() === clean);
  if (exact) return exact;
  return COMMERCIAL_CATEGORY_ALIASES[clean] ?? null;
}

export function validateCommercialSubtypeSelection(input: {
  portfolio: 'Commercial' | 'Residential';
  propertyType: string;
  tab: InventoryTab;
}): { valid: boolean; normalizedCategory?: CommercialAssetCategory; error?: string } {
  if (input.portfolio !== 'Commercial') {
    return { valid: false, error: 'Only Commercial properties are supported in this upload studio.' };
  }
  if (!COMMERCIAL_INVENTORY_TABS.has(input.tab)) {
    return { valid: false, error: 'Select a valid commercial transaction category.' };
  }
  const normalizedCategory = resolveCommercialAssetCategory(input.propertyType);
  if (!normalizedCategory) {
    return {
      valid: false,
      error: 'Select one of the 12 approved commercial asset categories.',
    };
  }
  return { valid: true, normalizedCategory };
}
