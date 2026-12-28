import { CANONICAL_PUNE_LOCATIONS } from './matching.js';

export type ParsedPropertyKind = 'supply' | 'demand' | 'project_proposal' | 'floor_plan';
export type ParsedBrand = 'TLC';
export type ParsedAreaBasis = 'carpet' | 'built_up' | 'saleable' | 'unknown';
export type IntakeMode =
  | 'add_project'
  | 'add_project_units'
  | 'add_individual_property'
  | 'add_multiple_properties'
  | 'add_photo_project'
  | 'add_photo_property'
  | 'demand_mandate';
export type IntakeReviewStatus = 'Queued' | 'Extracted' | 'Draft Saved' | 'Needs Review';

export interface ParsedProjectSummary {
  name: string | null;
  developer: string | null;
  micro_market: string | null;
  maharera: string | null;
  phase_or_tower: string | null;
}

export interface ParsedCostBreakdown {
  psf: number | null;
  agreement_value: number | null;
  stamp_duty: number | null;
  gst: number | null;
  gst_rate_pct: number | null;
  gst_segment_cue: 'residential' | 'commercial' | 'unknown';
  registration: number | null;
  parking_cost: number | null;
  parking_note: string | null;
  other_charges: number | null;
  total_all_inclusive: number | null;
}

export interface ParsedPropertyUnit {
  unit_number: string | null;
  floor: string | null;
  wing?: string | null;
  label: string | null;
  asset_type: string | null;
  transaction_type: 'lease' | 'sale' | 'pre_leased' | 'demand' | 'unknown';
  area_sqft: number | null;
  area_basis: ParsedAreaBasis;
  carpet_sqft: number | null;
  usable_sqft: number | null;
  built_up_sqft: number | null;
  saleable_sqft: number | null;
  loading_pct?: number | null;
  area_range_sqft: string | null;
  dimensions_label: string | null;
  plan_status: 'Existing' | 'Proposed' | null;
  rent_monthly: number | null;
  deposit: number | null;
  maintenance: number | null;
  cam: number | null;
  escalation: string | null;
  lock_in_years: number | null;
  lease_years: number | null;
  asking_price: number | null;
  gross_yield_pct: number | null;
  parking_note: string | null;
  features: string[];
  tenant_name: string | null;
  record_type?: 'PROPERTY_UNIT' | 'COMMERCIAL_PROJECT' | 'COWORKING_MANAGED';
  preleasedTenantCategory?: string | null;
  privateNotes?: string | null;
  deposit_months?: number | null;
  cost_breakdown: ParsedCostBreakdown | null;
}

export interface ParsedContactVaultItem {
  name: string | null;
  phone: string | null;
  firm: string | null;
  role: string | null;
}

export interface AiPropertyParsePayload {
  kind: ParsedPropertyKind;
  brand: ParsedBrand;
  project: ParsedProjectSummary;
  units: ParsedPropertyUnit[];
  contacts_vault: ParsedContactVaultItem[];
  missing_fields: string[];
  warnings: string[];
}

export const SQM_TO_SQFT = 10.7639;

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

function normalizeDigits(text: string): string {
  return String(text || '').replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
}

/**
 * Converts Indian monetary expressions into exact numeric INR values.
 * Handles `Lac`/`Lakh`/`L` -> x100000, `Cr`/`Crore` -> x10000000, `K` -> x1000.
 * Never invents 0 for empty/missing/invalid input.
 */
export function parseIndianMoney(raw?: string | number | null): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) / 100 : null;
  }
  const text = normalizeDigits(String(raw || '')).trim();
  if (!text) return null;
  if (/^(n\/?a|none|tbd|on\s*request|-+)$/i.test(text)) return null;

  const cleaned = text
    .replace(/,/g, '')
    .replace(/₹|\brs\.?|\binr\b/gi, ' ')
    .trim();
  const unitMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(crores?|crs?|cr|lakhs?|lacs?|lac|l|k)\b/i);
  if (unitMatch) {
    const val = Number(unitMatch[1]);
    if (!Number.isFinite(val) || val <= 0) return null;
    const unit = unitMatch[2].toLowerCase();
    if (unit.startsWith('cr')) return Math.round(val * 10_000_000);
    if (unit.startsWith('l')) return Math.round(val * 100_000);
    if (unit === 'k') return Math.round(val * 1_000);
  }

  const plainMatch = cleaned.match(/\d+(?:\.\d+)?/);
  if (!plainMatch) return null;
  const num = Number(plainMatch[0]);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
}

export function sqmToSqft(sqm: number): number {
  return Math.round(sqm * SQM_TO_SQFT * 100) / 100;
}

/**
 * Computes area from CAD plan dimensions (`m` or `ft`).
 * For metric input, uses exact `1 sq.m. = 10.7639 sq.ft.` conversion.
 */
export function calculateCadAreaFromDimensions(
  width: number,
  length: number,
  unit: 'm' | 'ft' = 'm',
  estimatedLoadingPct = 35
): {
  areaSqm: number;
  areaSqft: number;
  estimatedBuiltUpSqft: number;
  dimensionsLabel: string;
} {
  const safeW = Math.max(0, Number(width) || 0);
  const safeL = Math.max(0, Number(length) || 0);
  if (unit === 'm') {
    const areaSqm = Math.round(safeW * safeL * 100) / 100;
    const areaSqft = sqmToSqft(areaSqm);
    const estimatedBuiltUpSqft = Math.round(areaSqft * (1 + estimatedLoadingPct / 100) * 100) / 100;
    return {
      areaSqm,
      areaSqft,
      estimatedBuiltUpSqft,
      dimensionsLabel: `${safeW}m × ${safeL}m (${areaSqm} sq.m. = ${areaSqft.toLocaleString('en-IN')} sq.ft.)`,
    };
  }
  const areaSqft = Math.round(safeW * safeL * 100) / 100;
  const areaSqm = Math.round((areaSqft / SQM_TO_SQFT) * 100) / 100;
  const estimatedBuiltUpSqft = Math.round(areaSqft * (1 + estimatedLoadingPct / 100) * 100) / 100;
  return {
    areaSqm,
    areaSqft,
    estimatedBuiltUpSqft,
    dimensionsLabel: `${safeW}ft × ${safeL}ft (${areaSqft.toLocaleString('en-IN')} sq.ft.)`,
  };
}

/**
 * Gross annual yield % is ONLY calculated when both monthly rent and asking price exist (> 0).
 */
export function calculateGrossYieldPct(
  rentMonthly?: number | null,
  askingPrice?: number | null
): number | null {
  if (
    typeof rentMonthly !== 'number' ||
    typeof askingPrice !== 'number' ||
    !Number.isFinite(rentMonthly) ||
    !Number.isFinite(askingPrice) ||
    rentMonthly <= 0 ||
    askingPrice <= 0
  ) {
    return null;
  }
  return Math.round(((rentMonthly * 12) / askingPrice) * 10000) / 100;
}

export function detectBrand(_text?: string): ParsedBrand {
  return 'TLC';
}

export function detectGstSegmentCue(text: string): {
  ratePct: number | null;
  cue: 'residential' | 'commercial' | 'unknown';
} {
  const low = (text || '').toLowerCase();
  const has12 = /\b12\s*%\s*gst\b|\bgst\s*(?:@|\(|:)?\s*12\s*%/i.test(low);
  const has5 = /\b5\s*%\s*gst\b|\bgst\s*(?:@|\(|:)?\s*5\s*%/i.test(low);
  if (has12) return { ratePct: 12, cue: 'commercial' };
  if (has5 && /\bresidential|flat|apartment|bhk|housing\b/i.test(low)) {
    return { ratePct: 5, cue: 'residential' };
  }
  if (has5) return { ratePct: 5, cue: 'residential' };
  if (/\bgst\b/i.test(low) && /\bcommercial|office|shop|showroom|retail\b/i.test(low)) {
    return { ratePct: null, cue: 'commercial' };
  }
  if (/\bgst\b/i.test(low) && /\bresidential|flat|apartment|bhk\b/i.test(low)) {
    return { ratePct: null, cue: 'residential' };
  }
  return { ratePct: null, cue: 'unknown' };
}

export function detectListingKind(
  text: string,
  options: { hasPdf?: boolean; fileNames?: readonly string[] } = {}
): ParsedPropertyKind {
  const combined = `${text || ''} ${(options.fileNames || []).join(' ')}`;
  if (
    /\b(urgent\s+requirement|client\s+requirement|mandate\s+requirement|wanted|looking\s+for|required\s+on\s+lease|requirement\s+for)\b/i.test(
      combined
    )
  ) {
    return 'demand';
  }
  if (
    /\b(floor\s*plan|cad\s*plan|layout\s*plan|existing\s+vs\.?\s+proposed|ground\s*floor.*first\s*floor)\b/i.test(
      combined
    ) ||
    (/\bexisting\b/i.test(combined) && /\bproposed\b/i.test(combined)) ||
    /\d+(?:\.\d+)?\s*m\s*[x×]\s*\d+(?:\.\d+)?\s*m\b/i.test(combined)
  ) {
    return 'floor_plan';
  }
  if (options.hasPdf && /\b(proposal|brochure|project\s+overview|floor\s+plate|master\s+plan)\b/i.test(combined)) {
    return 'project_proposal';
  }
  return 'supply';
}

export function extractContactsVault(rawText: string): ParsedContactVaultItem[] {
  const text = normalizeDigits(String(rawText || ''));
  if (!text.trim()) return [];
  const phoneRe = /(?:\+?91[\s-]*)?0?([6-9]\d{4}[\s-]?\d{5})/g;
  const seen = new Set<string>();
  const out: ParsedContactVaultItem[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    phoneRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = phoneRe.exec(line)) !== null) {
      const digits = m[1].replace(/\D/g, '');
      if (digits.length !== 10 || seen.has(digits)) continue;
      seen.add(digits);

      const stripped = line
        .replace(m[0], '')
        .replace(/^(?:call|contact|mob(?:ile)?|ph(?:one)?|whatsapp|broker|owner|cp|cell)\s*[:\-]?\s*/i, '')
        .replace(/[|:,/\-]+\s*$/, '')
        .trim();

      const prevLine = i > 0 ? lines[i - 1] : '';
      const role = /\bowner|landlord\b/i.test(`${prevLine} ${line}`)
        ? 'Owner'
        : /\bdeveloper|builder|sales|leasing\s*manager\b/i.test(`${prevLine} ${line}`)
          ? 'Developer'
          : /\bbroker|cp|channel\s*partner|realtor|advisor|consultant\b/i.test(`${prevLine} ${line}`)
            ? 'Broker'
            : null;

      let name: string | null = stripped && stripped.length <= 60 ? stripped : null;
      let firm: string | null = null;
      if (name && /\b(realty|properties|advisors|consultants|estates|group|infra|llp|pvt|ltd)\b/i.test(name)) {
        firm = name;
        name = null;
      }

      if (!name && !firm && prevLine && !/\d{6,}/.test(prevLine) && prevLine.length <= 60) {
        const cleanPrev = prevLine
          .replace(/^(?:contact|broker|owner|cp|firm|company)\s*[:\-]?\s*/i, '')
          .trim();
        if (/\b(realty|properties|advisors|consultants|estates|group|infra|llp|pvt|ltd)\b/i.test(cleanPrev)) {
          firm = cleanPrev;
        } else if (cleanPrev && cleanPrev.split(/\s+/).length <= 4) {
          name = cleanPrev;
        }
      }

      out.push({ name, phone: digits, firm, role });
    }
  }
  return out;
}

export function extractUnitFeatures(text: string): string[] {
  const checks: Array<[RegExp, string]> = [
    [/\bloft\b/i, 'Loft'],
    [/\bmezzanine\b/i, 'Mezzanine'],
    [/\bliquor\s+licen[cs]e\b/i, 'Liquor Licence'],
    [/\b(\d+)\s*(?:\+\s*)?workstations?\b/i, 'Workstations'],
    [/\bf&b|restaurant|cafe|rooftop|bar\b/i, 'F&B Ready'],
    [/\bwhole\s+building|entire\s+building|\b\d+[\s-]*floor\s+building\b/i, 'Whole Building'],
    [/\bpre[\s-]*leased\b/i, 'Pre-Leased'],
    [/\bfurnished\b/i, 'Furnished'],
    [/\bbare\s*shell\b/i, 'Bare Shell'],
    [/\bwarm\s*shell\b/i, 'Warm Shell'],
    [/\bterrace\b/i, 'Terrace'],
    [/\bparking\b/i, 'Parking'],
  ];
  const out: string[] = [];
  for (const [re, label] of checks) {
    const match = text.match(re);
    if (match) {
      out.push(label === 'Workstations' && match[1] ? `${match[1]} Workstations` : label);
    }
  }
  return Array.from(new Set(out));
}

export function detectAssetType(text: string): string | null {
  if (/\bwhole\s+building|entire\s+building|\b\d+[\s-]*floor\s+building\b/i.test(text)) {
    return 'Whole Building';
  }
  if (/\bf&b|restaurant|rooftop|cafe|pub|bar|liquor\s+licen[cs]e\b/i.test(text)) {
    return 'F&B / Restaurant';
  }
  if (/\bshowroom\b/i.test(text)) return 'Showroom';
  if (/\bretail|shop\b/i.test(text)) return 'Retail / Shop';
  if (/\bwarehouse|godown|logistics\b/i.test(text)) return 'Warehouse';
  if (/\bco-?working|managed\s+office\b/i.test(text)) return 'Co-working';
  if (/\boffice|it\s*park|suite|workstation\b/i.test(text)) return 'Office';
  return null;
}

export function emptyUnit(): ParsedPropertyUnit {
  return {
    unit_number: null,
    floor: null,
    label: null,
    asset_type: null,
    transaction_type: 'unknown',
    area_sqft: null,
    area_basis: 'unknown',
    carpet_sqft: null,
    usable_sqft: null,
    built_up_sqft: null,
    saleable_sqft: null,
    area_range_sqft: null,
    dimensions_label: null,
    plan_status: null,
    rent_monthly: null,
    deposit: null,
    maintenance: null,
    cam: null,
    escalation: null,
    lock_in_years: null,
    lease_years: null,
    asking_price: null,
    gross_yield_pct: null,
    parking_note: null,
    features: [],
    tenant_name: null,
    cost_breakdown: null,
  };
}

function emptyCostBreakdown(): ParsedCostBreakdown {
  return {
    psf: null,
    agreement_value: null,
    stamp_duty: null,
    gst: null,
    gst_rate_pct: null,
    gst_segment_cue: 'unknown',
    registration: null,
    parking_cost: null,
    parking_note: null,
    other_charges: null,
    total_all_inclusive: null,
  };
}

/**
 * Parses transposed cost sheets where units are columns and cost items are rows
 * (e.g., `Particulars | Unit 601 | Unit 602` followed by Carpet/Saleable/PSF/Agreement Value/Stamp Duty/GST/Registration).
 */
export function parseTransposedCostSheetText(rawText: string): ParsedPropertyUnit[] {
  const lines = normalizeDigits(String(rawText || ''))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const splitRow = (line: string): string[] => {
    if (line.includes('|')) return line.split('|').map((c) => c.trim());
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    if (line.split(',').length >= 3) return line.split(',').map((c) => c.trim());
    return [];
  };

  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const cols = splitRow(lines[i]);
    if (cols.length >= 3) {
      const unitCols = cols.slice(1).filter((c) => /\b(unit|office|shop|suite|flat)\b|\d{2,4}/i.test(c));
      if (unitCols.length >= 2) {
        headerIdx = i;
        headers = cols;
        break;
      }
    }
  }

  if (headerIdx === -1) return [];

  const unitCount = headers.length - 1;
  const units: ParsedPropertyUnit[] = headers.slice(1).map((h) => {
    const u = emptyUnit();
    u.unit_number = h.replace(/^(?:unit|office|shop|suite)\s*/i, '').trim() || h;
    u.label = h;
    u.transaction_type = 'sale';
    u.cost_breakdown = emptyCostBreakdown();
    return u;
  });

  const gstCue = detectGstSegmentCue(rawText);

  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cols = splitRow(lines[i]);
    if (cols.length < 2) continue;
    const label = cols[0].toLowerCase();
    for (let uIdx = 0; uIdx < unitCount; uIdx += 1) {
      const cell = cols[uIdx + 1] ?? '';
      if (!cell) continue;
      const unit = units[uIdx];
      const cb = unit.cost_breakdown!;

      if (/carpet/i.test(label)) {
        const n = parseIndianMoney(cell);
        if (n) {
          unit.carpet_sqft = n;
          if (!unit.area_sqft) {
            unit.area_sqft = n;
            unit.area_basis = 'carpet';
          }
        }
      } else if (/saleable|super\s*built/i.test(label)) {
        const n = parseIndianMoney(cell);
        if (n) {
          unit.saleable_sqft = n;
          if (!unit.area_sqft) {
            unit.area_sqft = n;
            unit.area_basis = 'saleable';
          }
        }
      } else if (/built[\s-]*up|bua/i.test(label)) {
        const n = parseIndianMoney(cell);
        if (n) {
          unit.built_up_sqft = n;
          if (!unit.area_sqft) {
            unit.area_sqft = n;
            unit.area_basis = 'built_up';
          }
        }
      } else if (/\bpsf\b|rate\s*(?:per|\/)\s*sq/i.test(label)) {
        cb.psf = parseIndianMoney(cell);
      } else if (/agreement\s*value|basic\s*cost|base\s*value/i.test(label)) {
        const n = parseIndianMoney(cell);
        cb.agreement_value = n;
        if (!unit.asking_price && n) unit.asking_price = n;
        if (/parking/i.test(cell)) {
          const pm = cell.match(/\(([^)]*parking[^)]*)\)|([^,;]*parking[^,;]*)/i);
          if (pm) {
            const note = (pm[1] || pm[2] || '').trim();
            cb.parking_note = note;
            unit.parking_note = note;
          }
        }
      } else if (/stamp\s*duty/i.test(label)) {
        cb.stamp_duty = parseIndianMoney(cell);
      } else if (/\bgst\b/i.test(label)) {
        cb.gst = parseIndianMoney(cell);
        const rowCue = detectGstSegmentCue(`${label} ${cell}`);
        cb.gst_rate_pct = rowCue.ratePct ?? gstCue.ratePct;
        cb.gst_segment_cue = rowCue.cue !== 'unknown' ? rowCue.cue : gstCue.cue;
      } else if (/registration|\breg\.?\b/i.test(label)) {
        cb.registration = parseIndianMoney(cell);
      } else if (/parking/i.test(label)) {
        cb.parking_cost = parseIndianMoney(cell);
        cb.parking_note = cell;
        unit.parking_note = cell;
      } else if (/total|all[\s-]*inclusive|package/i.test(label)) {
        const n = parseIndianMoney(cell);
        cb.total_all_inclusive = n;
        if (n) unit.asking_price = n;
      } else if (/\brent\b/i.test(label)) {
        unit.rent_monthly = parseIndianMoney(cell);
      }
    }
  }

  for (const u of units) {
    u.gross_yield_pct = calculateGrossYieldPct(u.rent_monthly, u.asking_price);
    u.asset_type = detectAssetType(rawText);
    u.features = extractUnitFeatures(rawText);
    if (u.cost_breakdown && u.cost_breakdown.gst_segment_cue === 'unknown') {
      u.cost_breakdown.gst_segment_cue = gstCue.cue;
      if (!u.cost_breakdown.gst_rate_pct) u.cost_breakdown.gst_rate_pct = gstCue.ratePct;
    }
  }

  return units;
}

function parseSingleBlockToUnit(block: string, kind: ParsedPropertyKind): ParsedPropertyUnit {
  const text = normalizeDigits(block);
  const unit = emptyUnit();

  const unitMatch = text.match(/\b(unit|office|shop|showroom|suite|cabin|no\.?)\s*[:#\-]?\s*([A-Z]?\d{1,4}[A-Z]?)\b/i);
  if (unitMatch) {
    unit.unit_number = unitMatch[2].toUpperCase();
    unit.label = `${unitMatch[1]} ${unitMatch[2]}`.trim();
  }

  const floorMatch = text.match(/\b(ground|lower\s*ground|upper\s*ground|mezzanine|\d{1,2}(?:st|nd|rd|th)?\s*floor|\d+\s*[-–]\s*\d+\s*floors?)\b/i);
  if (floorMatch) {
    unit.floor = floorMatch[1].trim();
  }

  if (/\bproposed\b/i.test(text) && !/\bexisting\b/i.test(text)) {
    unit.plan_status = 'Proposed';
  } else if (/\bexisting\b/i.test(text)) {
    unit.plan_status = 'Existing';
  }

  // Range detection (e.g. 600 - 5,000 sq.ft.)
  const rangeMatch = text.match(/(\d[\d,]{1,6})\s*(?:-|–|to)\s*(\d[\d,]{2,6})\s*(?:sq\.?\s*ft|sqft|sft)/i);
  if (rangeMatch) {
    unit.area_range_sqft = `${rangeMatch[1]} - ${rangeMatch[2]} sq.ft.`;
  }

  // CAD metric dimensions (e.g. 10m x 12m or 120 sq.m.)
  const dimMatch = text.match(/(\d+(?:\.\d+)?)\s*m\s*[x×]\s*(\d+(?:\.\d+)?)\s*m\b/i);
  if (dimMatch) {
    const cad = calculateCadAreaFromDimensions(Number(dimMatch[1]), Number(dimMatch[2]), 'm');
    unit.dimensions_label = cad.dimensionsLabel;
    unit.carpet_sqft = cad.areaSqft;
    unit.built_up_sqft = cad.estimatedBuiltUpSqft;
    unit.area_sqft = cad.areaSqft;
    unit.area_basis = 'carpet';
  } else {
    const sqmMatch = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*m\.?|sqm|m2)\b/i);
    if (sqmMatch) {
      const sqm = Number(sqmMatch[1].replace(/,/g, ''));
      if (Number.isFinite(sqm) && sqm > 0) {
        const sqft = sqmToSqft(sqm);
        unit.dimensions_label = `${sqm} sq.m. = ${sqft.toLocaleString('en-IN')} sq.ft.`;
        unit.area_sqft = sqft;
        unit.area_basis = /built[\s-]*up/i.test(text)
          ? 'built_up'
          : /saleable/i.test(text)
            ? 'saleable'
            : /carpet/i.test(text)
              ? 'carpet'
              : 'unknown';
      }
    }
  }

  // Explicit sq.ft areas with basis
  const carpetSqftMatch = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|sft)\.?\s*(?:carpet)|carpet(?:\s*area)?\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|sft)?/i);
  if (carpetSqftMatch) {
    const n = parseIndianMoney(carpetSqftMatch[1] || carpetSqftMatch[2]);
    if (n && n >= 50) {
      unit.carpet_sqft = n;
      unit.area_sqft = n;
      unit.area_basis = 'carpet';
    }
  }
  const builtUpMatch = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|sft)\.?\s*(?:built[\s-]*up|bua)|(?:built[\s-]*up|bua)(?:\s*area)?\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)/i);
  if (builtUpMatch) {
    const n = parseIndianMoney(builtUpMatch[1] || builtUpMatch[2]);
    if (n && n >= 50) {
      unit.built_up_sqft = n;
      if (!unit.area_sqft) {
        unit.area_sqft = n;
        unit.area_basis = 'built_up';
      }
    }
  }
  const saleableMatch = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|sft)\.?\s*(?:saleable|super\s*built)|(?:saleable|super\s*built)(?:\s*area)?\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)/i);
  if (saleableMatch) {
    const n = parseIndianMoney(saleableMatch[1] || saleableMatch[2]);
    if (n && n >= 50) {
      unit.saleable_sqft = n;
      if (!unit.area_sqft) {
        unit.area_sqft = n;
        unit.area_basis = 'saleable';
      }
    }
  }
  if (!unit.area_sqft && !unit.area_range_sqft) {
    const anyArea = text.match(/(\d[\d,]{2,6})\s*(?:sq\.?\s*ft|sqft|sft)\b/i);
    if (anyArea) {
      const n = parseIndianMoney(anyArea[1]);
      if (n && n >= 50) {
        unit.area_sqft = n;
        unit.area_basis = 'unknown';
      }
    }
  }

  // Financials: rent, deposit, asking price, maintenance, cam, escalation, lock-in, lease years
  const rentMatch = text.match(/(?:monthly\s*)?rent\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  if (rentMatch) {
    const val = parseIndianMoney(rentMatch[1]);
    if (val && val >= 1000) unit.rent_monthly = val;
  }

  const depMatch = text.match(/(?:security\s*)?deposit\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  if (depMatch) unit.deposit = parseIndianMoney(depMatch[1]);

  const maintMatch = text.match(/maintenance\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  if (maintMatch) unit.maintenance = parseIndianMoney(maintMatch[1]);

  const camMatch = text.match(/\bcam\b\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  if (camMatch) unit.cam = parseIndianMoney(camMatch[1]);

  const escMatch = text.match(/escalation\s*[:\-]?\s*([\d.]+%\s*(?:p\.?a\.?|per\s*(?:year|annum)|every\s*\d+\s*yrs?)?)/i);
  if (escMatch) unit.escalation = escMatch[1].trim();

  const lockInMatch = text.match(/lock[\s-]*in\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/i);
  if (lockInMatch) unit.lock_in_years = Number(lockInMatch[1]);

  const leaseYearsMatch = text.match(/(?:lease\s*(?:term|tenure|period)|tenure)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/i);
  if (leaseYearsMatch) unit.lease_years = Number(leaseYearsMatch[1]);

  const priceMatch = text.match(/(?:asking\s*price|sale\s*price|price|cost|agreement\s*value)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  if (priceMatch) {
    const val = parseIndianMoney(priceMatch[1]);
    if (val && val >= 10000) unit.asking_price = val;
  }

  // Agreement value embedded parking + GST cues
  const gstCue = detectGstSegmentCue(text);
  const stampMatch = text.match(/stamp\s*duty\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  const regMatch = text.match(/registration\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  const gstAmtMatch = text.match(/\bgst\b(?:\s*@?\s*\d+%)?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,.]+\s*(?:cr(?:ore)?s?|la[ck]hs?|lacs?|l|k)?)/i);
  const parkingNoteMatch = text.match(/([^.\n,;]*(?:inclusive\s+of\s+)?(?:\d+\s*)?(?:covered\s+|open\s+)?parking[^.\n,;]*)/i);
  if (parkingNoteMatch) unit.parking_note = parkingNoteMatch[1].trim();

  if (stampMatch || regMatch || gstAmtMatch || gstCue.ratePct !== null || /agreement\s*value/i.test(text)) {
    const cb = emptyCostBreakdown();
    cb.agreement_value = /agreement\s*value/i.test(text) && priceMatch ? parseIndianMoney(priceMatch[1]) : null;
    cb.stamp_duty = stampMatch ? parseIndianMoney(stampMatch[1]) : null;
    cb.registration = regMatch ? parseIndianMoney(regMatch[1]) : null;
    cb.gst = gstAmtMatch ? parseIndianMoney(gstAmtMatch[1]) : null;
    cb.gst_rate_pct = gstCue.ratePct;
    cb.gst_segment_cue = gstCue.cue;
    cb.parking_note = unit.parking_note;
    unit.cost_breakdown = cb;
  }

  // Only calculate gross yield when BOTH rent_monthly and asking_price exist
  unit.gross_yield_pct = calculateGrossYieldPct(unit.rent_monthly, unit.asking_price);

  if (kind === 'demand') {
    unit.transaction_type = 'demand';
  } else if (/\bpre[\s-]*leased\b/i.test(text) || (unit.rent_monthly && unit.asking_price)) {
    unit.transaction_type = 'pre_leased';
  } else if (unit.rent_monthly && !unit.asking_price) {
    unit.transaction_type = 'lease';
  } else if (unit.asking_price && !unit.rent_monthly) {
    unit.transaction_type = 'sale';
  }

  unit.asset_type = detectAssetType(text);
  unit.features = extractUnitFeatures(text);

  return unit;
}

/**
 * Splits stacked multi-unit flyer text (e.g., Unit 4 / Unit 2 / Unit 3) into unit blocks.
 */
export function splitMultiUnitBlocks(rawText: string): string[] {
  const text = normalizeDigits(String(rawText || '')).trim();
  if (!text) return [];
  const headerRe = /^(?:[-*•]\s*)?(?:unit|office|shop|showroom|suite)\s*[:#\-]?\s*[A-Z]?\d{1,4}[A-Z]?\b/i;
  const parts = text.split(/(?=(?:^|\n)\s*(?:[-*•]\s*)?(?:unit|office|shop|showroom|suite)\s*[:#\-]?\s*[A-Z]?\d{1,4}[A-Z]?\b)/i);
  const meaningful = parts
    .map((p) => p.trim())
    .filter((p) => p.length >= 15 && headerRe.test(p));
  return meaningful.length >= 2 ? meaningful : [];
}

/**
 * Computes ONLY the required field keys missing from the parsed payload.
 */
export function computeParserMissingFields(
  parsed: Pick<AiPropertyParsePayload, 'kind' | 'project' | 'units' | 'contacts_vault'>
): string[] {
  const missing: string[] = [];
  if (!parsed.project.name?.trim()) missing.push('project.name');
  if (!parsed.project.micro_market?.trim()) missing.push('project.micro_market');

  if (parsed.kind === 'supply' || parsed.kind === 'floor_plan') {
    const primary = parsed.units[0];
    if (!primary?.unit_number?.trim()) missing.push('unit.unit_number');
    if (primary?.area_sqft == null && !primary?.area_range_sqft) missing.push('unit.area_sqft');
    if (!primary || primary.area_basis === 'unknown') missing.push('unit.area_basis');
  }

  if (!Array.isArray(parsed.contacts_vault) || parsed.contacts_vault.length === 0) {
    missing.push('contacts_vault');
  }

  return missing;
}

/**
 * Strips any base64 / data-URI payloads recursively from API responses
 * to preserve PR #356 egress/caching guardrails.
 */
export function stripBase64FromResponse<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^data:[^;]+;base64,/i.test(value)) return '[STRIPPED_BASE64]' as unknown as T;
    if (value.length > 4096 && /^[A-Za-z0-9+/=\s]+$/.test(value)) {
      return '[STRIPPED_BASE64]' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripBase64FromResponse(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'base64Data' || k === 'base64' || k === 'pdfDataUrl') continue;
      out[k] = stripBase64FromResponse(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Fast deterministic parser covering all 5 real TLC input families:
 * 1) Single & multi-unit flyers (`units[]`)
 * 2) Transposed cost sheets & agreement-value snippets
 * 3) Range & mandate posters (`kind: "demand"` vs `"supply"`)
 * 4) F&B / retail / whole-building flyers
 * 5) PDF proposals & multi-floor CAD plans (`1 sq.m. = 10.7639 sq.ft.`)
 */
export function deterministicParsePropertyUpload(input: {
  text?: string;
  title?: string;
  fileNames?: readonly string[];
  hasPdf?: boolean;
}): AiPropertyParsePayload {
  const combinedText = [input.title, input.text]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join('\n');
  const normalized = normalizeDigits(combinedText);

  if (isStructuredKeyValueIntake(normalized)) {
    return parseStructuredKeyValueBlocks(normalized);
  }

  const kind = detectListingKind(normalized, {
    hasPdf: input.hasPdf,
    fileNames: input.fileNames,
  });
  const brand = detectBrand(`${normalized} ${(input.fileNames || []).join(' ')}`);

  const reraMatch = normalized.toUpperCase().match(/\bP5\d{9,11}\b/);
  const lower = normalized.toLowerCase();
  let microMarket: string | null = null;
  for (const loc of CANONICAL_PUNE_LOCATIONS) {
    if (lower.includes(loc.toLowerCase())) {
      microMarket = loc;
      break;
    }
  }

  const phaseMatch = normalized.match(/\b((?:phase|tower|wing)\s*(?:[0-9]+|ix|viii|vii|vi|iv|v|iii|ii|i|[a-z])|free\s*zone)\b/i);
  const firstLine = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 3 && !/^https?:\/\//i.test(l) && !/^(urgent|wanted|requirement|call|contact|mob)/i.test(l));

  const project: ParsedProjectSummary = {
    name: firstLine && firstLine.length <= 120 && kind !== 'demand' ? firstLine : null,
    developer: null,
    micro_market: microMarket,
    maharera: reraMatch ? reraMatch[0] : null,
    phase_or_tower: phaseMatch ? phaseMatch[1].trim() : null,
  };

  const contacts_vault = extractContactsVault(normalized);

  // Try transposed cost sheet first, then multi-unit blocks, then single block
  let units = parseTransposedCostSheetText(normalized);
  if (units.length === 0) {
    const blocks = splitMultiUnitBlocks(normalized);
    if (blocks.length >= 2) {
      units = blocks.map((b) => parseSingleBlockToUnit(b, kind));
    } else if (normalized) {
      units = [parseSingleBlockToUnit(normalized, kind)];
    }
  }

  const partial = { kind, brand, project, units, contacts_vault };
  return {
    ...partial,
    missing_fields: computeParserMissingFields(partial),
    warnings: [],
  };
}

export const FLOOR_OPTIONS: readonly string[] = [
  'LG',
  'UG',
  'GF',
  ...Array.from({ length: 35 }, (_, i) => String(i + 1)),
  'Whole Building',
];

/**
 * Preserves leading zeros and alphanumeric suffixes (e.g. `" 01 "` -> `"01"`, `"702-A"` -> `"702-A"`).
 */
export function normalizeUnitNumberPreservingFormat(raw: string): string {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

export interface UnitLiveMetrics {
  effectiveAreaSqft: number | null;
  areaSqmSubtle: number | null;
  equivalentPsf: number | null;
  itemizedTotal: number | null;
  allInTotal: number | null;
  grossYieldPct: number | null;
  discrepancyWarnings: string[];
}

/**
 * Instant client-side recalculation for inline edits (area, PSF, rent, asking_price, loading %).
 * Also detects GST-inclusive vs. exclusive mismatches and quoted package vs. itemised total gaps.
 */
export function computeUnitLiveMetrics(unit: ParsedPropertyUnit): UnitLiveMetrics {
  const effectiveAreaSqft =
    unit.area_sqft ?? unit.carpet_sqft ?? unit.built_up_sqft ?? unit.saleable_sqft ?? null;
  const areaSqmSubtle =
    typeof effectiveAreaSqft === 'number' && effectiveAreaSqft > 0
      ? Math.round((effectiveAreaSqft / SQM_TO_SQFT) * 100) / 100
      : null;

  const cb = unit.cost_breakdown;
  const components = [
    cb?.agreement_value,
    cb?.stamp_duty,
    cb?.gst,
    cb?.registration,
    cb?.parking_cost,
    cb?.other_charges,
  ].filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);
  const itemizedTotal =
    components.length >= 2
      ? Math.round(components.reduce((sum, n) => sum + n, 0) * 100) / 100
      : null;

  const quotedTotal = cb?.total_all_inclusive ?? unit.asking_price ?? null;
  const allInTotal = quotedTotal ?? itemizedTotal ?? null;

  const equivalentPsf =
    typeof unit.asking_price === 'number' &&
    unit.asking_price > 0 &&
    typeof effectiveAreaSqft === 'number' &&
    effectiveAreaSqft > 0
      ? Math.round(unit.asking_price / effectiveAreaSqft)
      : cb?.psf ?? null;

  const grossYieldPct = calculateGrossYieldPct(unit.rent_monthly, unit.asking_price ?? allInTotal);

  const discrepancyWarnings: string[] = [];

  // 1. Quoted package vs. itemized total mismatch (> 2% rounding tolerance)
  if (quotedTotal !== null && itemizedTotal !== null && quotedTotal > 0) {
    const diff = Math.abs(quotedTotal - itemizedTotal);
    if (diff / quotedTotal > 0.02) {
      discrepancyWarnings.push(
        `Package (${Math.round(quotedTotal).toLocaleString('en-IN')}) differs from itemized total (${Math.round(itemizedTotal).toLocaleString('en-IN')})`
      );
    }
  }

  // 2. GST-inclusive vs. exclusive cue mismatch
  const noteText = `${unit.parking_note || ''} ${cb?.parking_note || ''} ${unit.escalation || ''}`;
  const mentionsInclGst = /\bincl(?:usive|\.)?\s*(?:of\s*)?gst\b/i.test(noteText);
  const mentionsExclGst = /\bexcl(?:usive|\.)?\s*(?:of\s*)?gst\b|\+\s*gst\b/i.test(noteText);
  if (mentionsInclGst && cb?.gst && cb.gst > 0) {
    discrepancyWarnings.push('GST cue mismatch: note says GST-inclusive while GST is itemized separately.');
  } else if (mentionsInclGst && mentionsExclGst) {
    discrepancyWarnings.push('GST cue mismatch: both inclusive and exclusive GST mentioned.');
  }

  return {
    effectiveAreaSqft,
    areaSqmSubtle,
    equivalentPsf,
    itemizedTotal,
    allInTotal,
    grossYieldPct,
    discrepancyWarnings,
  };
}

/**
 * Deterministic fingerprint for deduplicating repeated screenshots/PDFs in a single upload batch.
 */
export function computeFileDedupeKey(file: { name: string; size: number; type?: string }): string {
  return `${file.name.trim().toLowerCase()}::${file.size}::${(file.type || '').trim().toLowerCase()}`;
}

export interface PublishGateItem {
  key: string;
  label: string;
  ok: boolean;
  reason?: string;
  targetField?: string;
}

export function computePublishGateChecklist(input: {
  draftMode: 'project' | 'unit';
  projectName: string | null;
  microMarket: string | null;
  constructionStatus: string | null;
  areaSqft: number | null;
  areaBasis: ParsedAreaBasis;
  priceOrRent: number | null;
  hasSource: boolean;
  availabilityStatus?: string | null;
  archived?: boolean;
}): PublishGateItem[] {
  const items: PublishGateItem[] = [
    {
      key: 'project',
      label: 'Project',
      ok: Boolean(input.projectName?.trim()),
      reason: 'Add project or building name',
      targetField: 'project.name',
    },
    {
      key: 'micro_market',
      label: 'Micro-Market',
      ok: Boolean(input.microMarket?.trim()),
      reason: 'Add Pune micro-market / locality',
      targetField: 'project.micro_market',
    },
    {
      key: 'construction',
      label: 'Construction Status',
      ok: Boolean(input.constructionStatus?.trim()),
      reason: 'Select construction status',
    },
  ];
  if (input.draftMode === 'unit') {
    const areaOk = Boolean(input.areaSqft && input.areaSqft > 0 && input.areaBasis !== 'unknown');
    items.push({
      key: 'area_basis',
      label: 'Area & Basis',
      ok: areaOk,
      reason: !input.areaSqft ? 'Enter positive area (sq.ft)' : 'Lock Carpet / Built-up / Saleable',
      targetField: 'unit.area_basis',
    });
    items.push({
      key: 'price_rent',
      label: 'Price/Rent',
      ok: Boolean(input.priceOrRent && input.priceOrRent > 0),
      reason: 'Enter rent or asking price > 0',
    });
    items.push({
      key: 'availability',
      label: 'Availability',
      ok: !input.archived && (input.availabilityStatus ?? 'Available') !== 'Archived',
      reason: 'Unit must be Available and not archived',
    });
  }
  items.push({
    key: 'source',
    label: 'Source',
    ok: input.hasSource,
    reason: 'Provide notes, file, or intake source',
  });
  return items;
}

export const INTAKE_MODE_OPTIONS: ReadonlyArray<{
  id: IntakeMode;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { id: 'add_project', label: 'Add Project', shortLabel: 'Project', hint: 'Create/update CP-XXXX project' },
  { id: 'add_project_units', label: 'Add Project Units', shortLabel: 'Proj. Units', hint: 'Bulk units under one project' },
  { id: 'add_individual_property', label: 'Add Individual Property', shortLabel: '1 Property', hint: 'Single unit + internal vault' },
  { id: 'add_multiple_properties', label: 'Add Multiple Properties', shortLabel: 'Multi-Prop', hint: 'Batch of separate units' },
  { id: 'add_photo_project', label: 'Add Photo to Existing Project', shortLabel: 'Proj. Photo', hint: 'Append facade/brochure photos' },
  { id: 'add_photo_property', label: 'Add Photos to Existing Property', shortLabel: 'Unit Photo', hint: 'Append unit photos/plans' },
  { id: 'demand_mandate', label: 'Demand / Mandate', shortLabel: 'Demand', hint: 'Route to Enquiries/Mandates' },
];

export function suggestIntakeMode(
  parsed: Pick<AiPropertyParsePayload, 'kind' | 'units'>,
  options: { hasOnlyImages?: boolean; hasPdf?: boolean; instruction?: string } = {}
): IntakeMode {
  const hint = (options.instruction || '').toLowerCase();
  if (/\b(photo|image|facade|picture)s?\s+(only|to\s+existing)\b/.test(hint)) {
    return /\b(unit|property|shop|office)\b/.test(hint) ? 'add_photo_property' : 'add_photo_project';
  }
  if (parsed.kind === 'demand' || /\b(requirement|mandate|wanted|demand)\b/.test(hint)) {
    return 'demand_mandate';
  }
  if (parsed.kind === 'project_proposal') {
    return parsed.units.length > 1 ? 'add_project_units' : 'add_project';
  }
  if (parsed.kind === 'floor_plan' && parsed.units.length > 1) {
    return 'add_project_units';
  }
  if (parsed.units.length > 1) {
    return 'add_multiple_properties';
  }
  if (options.hasOnlyImages && parsed.units.length === 0) {
    return 'add_photo_project';
  }
  if (parsed.units.length === 1 && (parsed.units[0].unit_number || parsed.units[0].rent_monthly || parsed.units[0].asking_price)) {
    return 'add_individual_property';
  }
  return options.hasPdf ? 'add_project' : 'add_individual_property';
}

/**
 * Flags combined-unit / whole-floor entries listed alongside individual unit numbers
 * in the same batch so TLC inventory is never double-counted.
 */
export function detectCombinedStockWarning(units: readonly ParsedPropertyUnit[]): string | null {
  if (!Array.isArray(units) || units.length < 2) return null;
  const hasCombined = units.some((u) => {
    const label = `${u.unit_number || ''} ${u.label || ''}`.toLowerCase();
    return /\+|&|\bcombined\b|\bmerged\b|\bwhole\s*floor\b|\bentire\s*floor\b/.test(label);
  });
  const hasIndividual = units.some((u) => {
    const label = `${u.unit_number || ''} ${u.label || ''}`.toLowerCase();
    return /\b\d+[a-z]?\b/.test(label) && !/\+|&|\bcombined\b|\bmerged\b|\bwhole\s*floor\b|\bentire\s*floor\b/.test(label);
  });
  if (hasCombined && hasIndividual) {
    return 'Combined-unit / whole-floor entry detected alongside individual units — verify before publishing to avoid double-counting stock.';
  }
  return null;
}

/**
 * Builds a clean WhatsApp-ready share snippet with ALL internal vault contacts strictly stripped.
 */
export function buildVaultStrippedShareText(input: {
  projectName: string;
  microMarket: string;
  unit?: ParsedPropertyUnit | null;
  metrics?: UnitLiveMetrics | null;
  highlights?: string[];
}): string {
  const u = input.unit;
  const m = input.metrics ?? (u ? computeUnitLiveMetrics(u) : null);
  const fmtMoney = (n?: number | null) => {
    if (!n || n <= 0) return null;
    if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 === 0 ? 0 : 2)} Cr`;
    if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 === 0 ? 0 : 2)} Lac`;
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  };
  const txLabel = u?.rent_monthly && !u?.asking_price ? 'for Lease' : u?.asking_price && !u?.rent_monthly ? 'for Sale' : '';
  const assetLabel = [u?.asset_type || 'Commercial Space', txLabel].filter(Boolean).join(' ');
  const lines = [
    `*The Leasing Company (TLC)* — ${assetLabel}`,
    `📍 ${input.projectName}${input.microMarket ? `, ${input.microMarket}` : ''}`,
  ];
  // Never leak private unit numbers in client/broker WhatsApp pitches.
  if (u?.floor || u?.wing) {
    lines.push(
      `🏢 ${[u.floor ? `Floor ${u.floor}` : '', u.wing ? `Wing ${u.wing}` : ''].filter(Boolean).join(' · ')}`
    );
  }
  if (m?.effectiveAreaSqft) {
    const basisLabel =
      u?.area_basis === 'built_up'
        ? 'Built-up'
        : u?.area_basis === 'saleable'
          ? 'Saleable'
          : u?.area_basis === 'carpet'
            ? 'Carpet'
            : 'Area';
    lines.push(
      `📐 ${m.effectiveAreaSqft.toLocaleString('en-IN')} sq.ft. (${basisLabel})${m.areaSqmSubtle ? ` / ${m.areaSqmSubtle} sq.mt` : ''}`
    );
  }
  if (u?.rent_monthly) lines.push(`💰 Rent: ${fmtMoney(u.rent_monthly)}/month`);
  if (m?.allInTotal) lines.push(`🏷️ Price: ${fmtMoney(m.allInTotal)}`);
  if (m?.grossYieldPct !== null && m?.grossYieldPct !== undefined) {
    lines.push(`📈 Gross Yield: ${m.grossYieldPct}%`);
  }
  if (input.highlights && input.highlights.length > 0) {
    const cleanHighlights = input.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 4);
    if (cleanHighlights.length > 0) {
      lines.push(`✨ ${cleanHighlights.join(' · ')}`);
    }
  }
  lines.push(`Enquire via The Leasing Company (TLC) — https://www.theleasingcompany.in`);
  return lines.join('\n');
}

export interface ShareIntakeDraftRecord {
  id: string;
  createdAt: string;
  status: IntakeReviewStatus;
  intake_mode: IntakeMode;
  selected_project_id: string;
  selected_unit_id: string;
  raw_instruction: string;
  missing_fields: string[];
  projectName: string;
  microMarket: string;
  parsed: AiPropertyParsePayload | null;
}

const REVIEW_DRAFTS_STORAGE_KEY = 'tlc_share_intake_review_drafts_v1';

export function loadLocalReviewDrafts(): ShareIntakeDraftRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(REVIEW_DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalReviewDraft(draft: ShareIntakeDraftRecord): ShareIntakeDraftRecord[] {
  const existing = loadLocalReviewDrafts().filter((d) => d.id !== draft.id);
  const next = [draft, ...existing].slice(0, 25);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REVIEW_DRAFTS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeLocalReviewDraft(id: string): ShareIntakeDraftRecord[] {
  const next = loadLocalReviewDrafts().filter((d) => d.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REVIEW_DRAFTS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export interface SilentDuplicateCandidate {
  id?: string;
  projectId?: string | null;
  projectName?: string | null;
  location?: string | null;
  unitNumber?: string | null;
  transactionType?: string | null;
  tab?: string | null;
  portfolio?: string | null;
  archiveStatus?: string | null;
  propertyCode?: string | null;
}

function normalizeDupToken(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:unit|office|shop|showroom|flat|suite|no\.?|number)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function normalizeTxGroup(tx?: string | null, tab?: string | null): 'lease' | 'sale' | '' {
  const combined = `${tx || ''} ${tab || ''}`.toLowerCase();
  if (!combined.trim()) return '';
  if (/pre[\s-]*leased|sale|out|outright|resale/.test(combined)) return 'sale';
  if (/lease|rent/.test(combined)) return 'lease';
  return '';
}

/**
 * Silent admin-only duplicate detector matching:
 * (project_id or normalized project_name) + normalized unit_number + transaction group (lease vs sale/pre-leased).
 */
export function findSilentDuplicateUnitMatches<T extends SilentDuplicateCandidate>(
  candidate: SilentDuplicateCandidate,
  existingProperties: readonly T[]
): T[] {
  const candUnit = normalizeDupToken(candidate.unitNumber);
  if (!candUnit || candUnit === 'na' || candUnit === 'tbd' || candUnit === 'flexible') return [];

  const candTx = normalizeTxGroup(candidate.transactionType, candidate.tab);
  if (!candTx) return [];

  const candPid = (candidate.projectId || '').trim().toLowerCase();
  const candProjName = (candidate.projectName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();
  if (!candPid && !candProjName) return [];

  return existingProperties.filter((item) => {
    if (candidate.id && item.id === candidate.id) return false;
    if (item.archiveStatus === 'Archived') return false;
    if (item.portfolio && item.portfolio !== 'Commercial') return false;

    const itemTx = normalizeTxGroup(item.transactionType, item.tab);
    if (!itemTx || itemTx !== candTx) return false;

    const itemUnit = normalizeDupToken(item.unitNumber);
    if (!itemUnit || itemUnit !== candUnit) return false;

    const itemPid = (item.projectId || '').trim().toLowerCase();
    if (candPid && itemPid) {
      return candPid === itemPid;
    }

    const itemProjName = (item.projectName || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .trim();
    return Boolean(candProjName && itemProjName && candProjName === itemProjName);
  });
}

export interface IntakeDuplicateUnitCandidate extends SilentDuplicateCandidate {
  propertyCode?: string;
  ownerPhone?: string | null;
  brokerPhone?: string | null;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  saleableAreaSqFt?: number | null;
}

export interface IntakeDuplicateUnitMatch<T extends IntakeDuplicateUnitCandidate = IntakeDuplicateUnitCandidate> {
  item: T;
  reasons: Array<'Same Project & Unit Number' | 'Same Project, Contact & Area (±5%)'>;
}

function normalizePhoneLast10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function primaryCandidateArea(c: Pick<IntakeDuplicateUnitCandidate, 'carpetAreaSqFt' | 'builtUpAreaSqFt' | 'saleableAreaSqFt'>): number {
  const carpet = Number(c.carpetAreaSqFt || 0);
  if (carpet > 0) return carpet;
  const built = Number(c.builtUpAreaSqFt || 0);
  if (built > 0) return built;
  const saleable = Number(c.saleableAreaSqFt || 0);
  return saleable > 0 ? saleable : 0;
}

/**
 * Checks existing non-archived properties for either:
 * 1) Same Project + identical normalized Unit Number
 * 2) Same Project + same 10-digit Contact Phone + similar Area (within ±5%)
 */
export function findIntakeDuplicateUnitMatches<T extends IntakeDuplicateUnitCandidate>(
  candidate: IntakeDuplicateUnitCandidate,
  existingProperties: readonly T[]
): Array<IntakeDuplicateUnitMatch<T>> {
  const candPid = (candidate.projectId || '').trim().toLowerCase();
  const candProjName = (candidate.projectName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();
  if (!candPid && !candProjName) return [];

  const candUnit = normalizeDupToken(candidate.unitNumber);
  const validUnit = Boolean(candUnit && candUnit !== 'na' && candUnit !== 'tbd' && candUnit !== 'flexible');
  const candPhone = normalizePhoneLast10(candidate.ownerPhone || candidate.brokerPhone);
  const candArea = primaryCandidateArea(candidate);

  if (!validUnit && !(candPhone && candArea > 0)) return [];

  const matches: Array<IntakeDuplicateUnitMatch<T>> = [];
  for (const item of existingProperties) {
    if (candidate.id && item.id === candidate.id) continue;
    if (item.archiveStatus === 'Archived') continue;
    if (item.portfolio && item.portfolio !== 'Commercial') continue;

    const itemPid = (item.projectId || '').trim().toLowerCase();
    const itemProjName = (item.projectName || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .trim();
    const sameProject =
      candPid && itemPid
        ? candPid === itemPid
        : Boolean(candProjName && itemProjName && candProjName === itemProjName);
    if (!sameProject) continue;

    const reasons: Array<'Same Project & Unit Number' | 'Same Project, Contact & Area (±5%)'> = [];

    if (validUnit) {
      const itemUnit = normalizeDupToken(item.unitNumber);
      if (itemUnit && itemUnit === candUnit) {
        reasons.push('Same Project & Unit Number');
      }
    }

    if (candPhone && candArea > 0) {
      const itemOwnerPhone = normalizePhoneLast10(item.ownerPhone);
      const itemBrokerPhone = normalizePhoneLast10(item.brokerPhone);
      const samePhone = itemOwnerPhone === candPhone || itemBrokerPhone === candPhone;
      if (samePhone) {
        const itemArea = primaryCandidateArea(item);
        if (itemArea > 0 && Math.abs(itemArea - candArea) / candArea <= 0.05) {
          reasons.push('Same Project, Contact & Area (±5%)');
        }
      }
    }

    if (reasons.length > 0) {
      matches.push({ item, reasons });
    }
  }
  return matches;
}

/**
 * Normalizes an Indian mobile number to its 10-digit form (starting with 6-9), or null if invalid.
 */
export function normalizeIndianPhone10(raw?: string | number | null): string | null {
  const digits = normalizeDigits(String(raw ?? '')).replace(/\D/g, '');
  if (!digits) return null;
  const trimmed =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(trimmed) ? trimmed : null;
}

/**
 * Maps a raw pre-leased tenant brand name or description to a safe public industry category.
 * Exact brand names must stay inside privateNotes / internal vault only.
 */
export function mapPreleasedTenantCategory(brandOrText?: string | null): string {
  const low = String(brandOrText || '').toLowerCase();
  if (!low.trim()) return 'Corporate / Commercial Tenant';
  if (/(bank|hdfc|icici|sbi|axis|kotak|yes\s*bank|indusind|bajaj|finserv|nbfc|insurance|finance|lic)/.test(low)) {
    return 'Banking & Financial Services';
  }
  if (/(starbucks|coffee|cafe|café|mcdonald|kfc|domino|pizza|subway|burger|zomato|swiggy|restaurant|food|qsr|bakery|biryani|barista)/.test(low)) {
    return 'Food & Beverage / QSR';
  }
  if (/(apollo|pharma|clinic|hospital|diagnostic|pathology|health|medplus|wellness|dental|optical|lenskart)/.test(low)) {
    return 'Healthcare & Pharma';
  }
  if (/(infosys|tcs|wipro|accenture|cognizant|capgemini|tech\s*mahindra|ibm|microsoft|google|amazon|software|\bit\b|saas|analytics|bpo|kpo)/.test(low)) {
    return 'IT & Technology';
  }
  if (/(cowork|co-work|wework|awfis|regus|tablespace|smartworks|indiqube|devx|managed\s*workspace)/.test(low)) {
    return 'Managed Workspace / Coworking';
  }
  if (/(reliance|dmart|d-mart|tata|zudio|croma|nike|puma|adidas|westside|pantaloons|decathlon|retail|showroom|apparel|supermarket|mart)/.test(low)) {
    return 'Retail & Apparel';
  }
  if (/(school|college|academy|institute|education|coaching|edtech|byju|allen)/.test(low)) {
    return 'Education & Training';
  }
  if (/(logistics|warehouse|delhivery|bluedart|dhl|fedex|supply\s*chain|ecommerce|flipkart)/.test(low)) {
    return 'Logistics & Warehousing';
  }
  return 'Corporate / Commercial Tenant';
}

export interface DeterministicUnitFinancialsInput {
  transactionType: ParsedPropertyUnit['transaction_type'];
  areaSqft?: number | null;
  psf?: number | null;
  rentMonthly?: number | null;
  askingPrice?: number | null;
  deposit?: number | null;
  depositMonths?: number | null;
}

export interface DeterministicUnitFinancialsOutput {
  rentMonthly: number | null;
  askingPrice: number | null;
  deposit: number | null;
  grossYieldPct: number | null;
}

/**
 * Deterministic commercial math:
 * - PSF * Area -> Monthly Rent (lease/pre_leased) or Sale Price (sale) when explicit total is missing
 * - Deposit Months * Monthly Rent -> Deposit INR when explicit deposit is missing
 * - (Monthly Rent * 12 / Sale Price) * 100 -> Gross ROI %
 */
export function computeDeterministicUnitFinancials(
  input: DeterministicUnitFinancialsInput
): DeterministicUnitFinancialsOutput {
  const area = typeof input.areaSqft === 'number' && Number.isFinite(input.areaSqft) && input.areaSqft > 0 ? input.areaSqft : null;
  const psf = typeof input.psf === 'number' && Number.isFinite(input.psf) && input.psf > 0 ? input.psf : null;
  let rentMonthly = typeof input.rentMonthly === 'number' && Number.isFinite(input.rentMonthly) && input.rentMonthly > 0 ? input.rentMonthly : null;
  let askingPrice = typeof input.askingPrice === 'number' && Number.isFinite(input.askingPrice) && input.askingPrice > 0 ? input.askingPrice : null;
  let deposit = typeof input.deposit === 'number' && Number.isFinite(input.deposit) && input.deposit > 0 ? input.deposit : null;
  const depositMonths =
    typeof input.depositMonths === 'number' && Number.isFinite(input.depositMonths) && input.depositMonths > 0
      ? input.depositMonths
      : null;

  if (area && psf) {
    const computed = Math.round(area * psf);
    if (input.transactionType === 'sale' && !askingPrice) {
      askingPrice = computed;
    } else if ((input.transactionType === 'lease' || input.transactionType === 'pre_leased') && !rentMonthly) {
      rentMonthly = computed;
    }
  }

  if (!deposit && rentMonthly && depositMonths) {
    deposit = Math.round(rentMonthly * depositMonths);
  }

  const grossYieldPct = calculateGrossYieldPct(rentMonthly, askingPrice);

  return { rentMonthly, askingPrice, deposit, grossYieldPct };
}

/**
 * Detects structured `KEY: Value` fast-track intake text containing `RECORD_TYPE:` or `PROJECT:` lines.
 */
export function isStructuredKeyValueIntake(text?: string | null): boolean {
  if (!text) return false;
  return /^\s*(RECORD_TYPE|PROJECT)\s*:/im.test(String(text));
}

function splitKeyValueBlocks(text: string): string[] {
  const normalized = normalizeDigits(text).replace(/\r\n/g, '\n');
  const bySeparator = normalized
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  const blocks: string[] = [];
  for (const chunk of bySeparator) {
    const lines = chunk.split('\n');
    let current: string[] = [];
    let sawRecordHeader = false;
    for (const line of lines) {
      const isNewRecordStart = /^\s*(RECORD_TYPE)\s*:/i.test(line);
      const isNewProjectStart = /^\s*(PROJECT)\s*:/i.test(line) && !sawRecordHeader;
      if (current.length > 0 && (isNewRecordStart || (isNewProjectStart && current.some((l) => /^\s*(PROJECT)\s*:/i.test(l))))) {
        blocks.push(current.join('\n').trim());
        current = [line];
        sawRecordHeader = isNewRecordStart;
      } else {
        if (isNewRecordStart) sawRecordHeader = true;
        current.push(line);
      }
    }
    if (current.length > 0 && current.some((l) => l.trim())) {
      blocks.push(current.join('\n').trim());
    }
  }
  return blocks.filter((b) => /^\s*[A-Z_][A-Z0-9_ ]*\s*:/im.test(b));
}

function parseKvBlockMap(block: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rawLine of block.split('\n')) {
    const match = rawLine.match(/^\s*([A-Za-z][A-Za-z0-9_ ]{1,36})\s*:\s*(.+?)\s*$/);
    if (!match) continue;
    const key = match[1].trim().toUpperCase().replace(/[\s-]+/g, '_');
    const value = match[2].trim();
    if (!value) continue;
    map[key] = map[key] ? `${map[key]}, ${value}` : value;
  }
  return map;
}

function normalizeRecordType(raw?: string): 'PROPERTY_UNIT' | 'COMMERCIAL_PROJECT' | 'COWORKING_MANAGED' {
  const up = String(raw || '').toUpperCase().replace(/[\s-]+/g, '_');
  if (up.includes('PROJECT')) return 'COMMERCIAL_PROJECT';
  if (up.includes('COWORK') || up.includes('FLEX') || up.includes('MANAGED')) return 'COWORKING_MANAGED';
  return 'PROPERTY_UNIT';
}

function normalizeKvTransaction(raw?: string, hasRent?: boolean, hasPrice?: boolean): ParsedPropertyUnit['transaction_type'] {
  const low = String(raw || '').toLowerCase();
  if (/pre[\s-]*leased|preleased/.test(low)) return 'pre_leased';
  if (/sale|buy|outright|resale|invest/.test(low)) return 'sale';
  if (/lease|rent|license/.test(low)) return 'lease';
  if (hasRent && hasPrice) return 'pre_leased';
  if (hasRent) return 'lease';
  if (hasPrice) return 'sale';
  return 'unknown';
}

function normalizeKvAreaBasis(raw?: string): ParsedAreaBasis {
  const low = String(raw || '').toLowerCase();
  if (/carpet/.test(low)) return 'carpet';
  if (/built[\s-]*up|builtup|\bbua\b/.test(low)) return 'built_up';
  if (/saleable|super[\s-]*built/.test(low)) return 'saleable';
  return 'unknown';
}

/**
 * Deterministically parses one or more `KEY: Value` structured blocks (`PROPERTY_UNIT`,
 * `COMMERCIAL_PROJECT`, `COWORKING_MANAGED`) with zero LLM calls.
 */
export function parseStructuredKeyValueBlocks(text: string): AiPropertyParsePayload {
  const rawBlocks = splitKeyValueBlocks(text);
  const units: ParsedPropertyUnit[] = [];
  const contacts_vault: ParsedContactVaultItem[] = [];
  const seenPhones = new Set<string>();
  const warnings: string[] = [];

  let project: ParsedProjectSummary = {
    name: null,
    developer: null,
    micro_market: null,
    maharera: null,
    phase_or_tower: null,
  };
  let overallKind: ParsedPropertyKind = 'supply';

  for (const block of rawBlocks) {
    const kv = parseKvBlockMap(block);
    const recordType = normalizeRecordType(kv.RECORD_TYPE);
    const projectName = kv.PROJECT || kv.BUILDING || kv.PROJECT_NAME || null;
    const locality = kv.LOCALITY || kv.MICRO_MARKET || kv.LOCATION || null;
    const developer = kv.DEVELOPER || kv.BUILDER || null;
    const reraRaw = kv.MAHARERA || kv.RERA || kv.RERA_NO || null;
    const reraMatch = reraRaw ? reraRaw.toUpperCase().match(/\bP5\d{9,11}\b/) : null;
    const tower = kv.TOWER || kv.PHASE || kv.WING || null;

    if (!project.name && projectName) project.name = projectName;
    if (!project.developer && developer) project.developer = developer;
    if (!project.micro_market && locality) project.micro_market = locality;
    if (!project.maharera && reraMatch) project.maharera = reraMatch[0];
    if (!project.phase_or_tower && tower) project.phase_or_tower = tower;

    if (recordType === 'COMMERCIAL_PROJECT' && rawBlocks.length === 1) {
      overallKind = 'project_proposal';
    }

    const rawPhone = kv.PHONE || kv.MOBILE || kv.CONTACT_PHONE || kv.OWNER_PHONE || kv.BROKER_PHONE || '';
    const phone10 = normalizeIndianPhone10(rawPhone);
    const contactName = kv.CONTACT_NAME || kv.OWNER || kv.OWNER_NAME || kv.BROKER || kv.CONTACT || null;
    if (phone10 && !seenPhones.has(phone10)) {
      seenPhones.add(phone10);
      contacts_vault.push({
        name: contactName,
        phone: phone10,
        firm: kv.FIRM || kv.COMPANY || null,
        role: kv.ROLE || (kv.BROKER ? 'Broker' : kv.OWNER || kv.OWNER_NAME ? 'Owner' : 'Contact'),
      });
    }

    const unit = emptyUnit();
    unit.record_type = recordType;
    unit.unit_number = kv.UNIT_NUMBER || kv.UNIT_NO || kv.UNIT || null;
    unit.floor = kv.FLOOR || null;
    unit.wing = kv.WING || kv.TOWER || null;
    unit.label = projectName && locality ? `${projectName} · ${locality}` : projectName;
    unit.asset_type =
      kv.ASSET_TYPE ||
      kv.TYPE ||
      (recordType === 'COWORKING_MANAGED' ? 'Coworking / Flex' : null);

    const carpetNum = parseIndianMoney(kv.CARPET || kv.CARPET_SQFT || kv.CARPET_AREA);
    const builtUpNum = parseIndianMoney(kv.BUILT_UP || kv.BUILTUP || kv.BUILT_UP_SQFT || kv.BUA);
    const saleableNum = parseIndianMoney(kv.SALEABLE || kv.SALEABLE_SQFT);
    const genericAreaNum = parseIndianMoney(kv.AREA || kv.AREA_SQFT);

    unit.carpet_sqft = carpetNum;
    unit.built_up_sqft = builtUpNum;
    unit.saleable_sqft = saleableNum;

    const explicitBasis = normalizeKvAreaBasis(kv.AREA_BASIS);
    if (explicitBasis !== 'unknown') {
      unit.area_basis = explicitBasis;
    } else if (carpetNum && !builtUpNum && !saleableNum) {
      unit.area_basis = 'carpet';
    } else if (builtUpNum && !carpetNum && !saleableNum) {
      unit.area_basis = 'built_up';
    } else if (saleableNum && !carpetNum && !builtUpNum) {
      unit.area_basis = 'saleable';
    } else {
      unit.area_basis = 'unknown';
    }

    const primaryArea = carpetNum ?? builtUpNum ?? saleableNum ?? genericAreaNum;
    unit.area_sqft = primaryArea;

    const explicitRent = parseIndianMoney(kv.MONTHLY_RENT || kv.RENT);
    const explicitPrice = parseIndianMoney(kv.ASKING_PRICE || kv.SALE_PRICE || kv.PRICE);
    const psf = parseIndianMoney(kv.PSF || kv.RATE_PSF || kv.RATE);
    const explicitDeposit = parseIndianMoney(kv.DEPOSIT || kv.SECURITY_DEPOSIT);
    const depositMonthsRaw = kv.DEPOSIT_MONTHS ? Number(String(kv.DEPOSIT_MONTHS).match(/\d+(?:\.\d+)?/)?.[0] || '') : NaN;
    const depositMonths = Number.isFinite(depositMonthsRaw) && depositMonthsRaw > 0 ? depositMonthsRaw : null;

    unit.transaction_type = normalizeKvTransaction(
      kv.TRANSACTION || kv.TX || kv.TRANSACTION_TYPE,
      Boolean(explicitRent || (psf && /lease|rent/i.test(kv.TRANSACTION || kv.TX || ''))),
      Boolean(explicitPrice || (psf && /sale|buy|outright/i.test(kv.TRANSACTION || kv.TX || '')))
    );

    const fin = computeDeterministicUnitFinancials({
      transactionType: unit.transaction_type,
      areaSqft: primaryArea,
      psf,
      rentMonthly: explicitRent,
      askingPrice: explicitPrice,
      deposit: explicitDeposit,
      depositMonths,
    });
    unit.rent_monthly = fin.rentMonthly;
    unit.asking_price = fin.askingPrice;
    unit.deposit = fin.deposit;
    unit.deposit_months = depositMonths;
    unit.gross_yield_pct = fin.grossYieldPct;

    if (psf) {
      unit.cost_breakdown = {
        psf,
        agreement_value: fin.askingPrice,
        stamp_duty: null,
        gst: null,
        gst_rate_pct: null,
        gst_segment_cue: 'commercial',
        registration: null,
        parking_cost: null,
        parking_note: kv.PARKING || null,
        other_charges: null,
        total_all_inclusive: null,
      };
    }

    unit.maintenance = parseIndianMoney(kv.MAINTENANCE);
    unit.cam = parseIndianMoney(kv.CAM);
    unit.escalation = kv.ESCALATION || null;
    unit.lock_in_years = kv.LOCK_IN ? (Number(kv.LOCK_IN.match(/\d+(?:\.\d+)?/)?.[0] || '') || null) : null;
    unit.lease_years = kv.LEASE_TERM ? (Number(kv.LEASE_TERM.match(/\d+(?:\.\d+)?/)?.[0] || '') || null) : null;
    unit.parking_note = kv.PARKING || null;

    // Keep exact pre-leased brand name strictly inside privateNotes; expose only public industry category.
    const rawBrand = kv.PRELEASED_BRAND || kv.TENANT_BRAND || kv.BRAND || kv.TENANT || null;
    if (rawBrand) {
      unit.tenant_name = null;
      unit.preleasedTenantCategory = kv.PRELEASED_CATEGORY || mapPreleasedTenantCategory(rawBrand);
      const brandNote = `Pre-leased tenant brand (internal vault): ${rawBrand}`;
      const existingNotes = kv.PRIVATE_NOTES || kv.NOTES || '';
      unit.privateNotes = existingNotes ? `${existingNotes}\n${brandNote}` : brandNote;
    } else {
      if (kv.PRELEASED_CATEGORY) unit.preleasedTenantCategory = kv.PRELEASED_CATEGORY;
      if (kv.PRIVATE_NOTES || kv.NOTES) unit.privateNotes = kv.PRIVATE_NOTES || kv.NOTES;
    }

    const rawFeatures = kv.HIGHLIGHTS || kv.FEATURES || '';
    if (rawFeatures) {
      unit.features = rawFeatures
        .split(/[,|;]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (kv.SEATS) {
      unit.features = [...unit.features, `${kv.SEATS} seats`];
    }

    if (unit.area_sqft && unit.area_basis === 'unknown') {
      warnings.push(`Area (${unit.area_sqft} sq.ft.) missing explicit basis (Carpet / Built-up / Saleable).`);
    }

    units.push(unit);
  }

  const partial = { kind: overallKind, brand: 'TLC' as const, project, units, contacts_vault };
  return {
    ...partial,
    missing_fields: computeParserMissingFields(partial),
    warnings,
  };
}

export interface DirectoryProjectGroundCandidate {
  id: string;
  officialName: string;
  alternateName?: string | null;
  locality?: string | null;
  zone?: string | null;
  reraNumber?: string | null;
}

export interface GroundedProjectResult<T extends DirectoryProjectGroundCandidate = DirectoryProjectGroundCandidate> {
  matchedProject: T | null;
  projectId: string | null;
  officialName: string | null;
  locality: string | null;
  microMarket: string | null;
  mahareraNo: string | null;
  unmatchedForReview: boolean;
}

function normProjToken(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/**
 * Matches an extracted building name/alias against active tlc_projects (CP-XXXX).
 * Flags unmatched buildings for Review Queue instead of silently creating duplicates.
 */
export function groundParsedProjectAgainstDirectory<T extends DirectoryProjectGroundCandidate>(
  input: { projectName?: string | null; microMarket?: string | null; maharera?: string | null },
  directoryProjects: readonly T[]
): GroundedProjectResult<T> {
  const target = normProjToken(input.projectName);
  const targetRera = String(input.maharera || '').trim().toUpperCase();
  if (!target && !targetRera) {
    return {
      matchedProject: null,
      projectId: null,
      officialName: null,
      locality: input.microMarket ?? null,
      microMarket: input.microMarket ?? null,
      mahareraNo: input.maharera ?? null,
      unmatchedForReview: false,
    };
  }

  const reraMatch = targetRera
    ? directoryProjects.find((p) => (p.reraNumber || '').trim().toUpperCase() === targetRera)
    : undefined;
  const exactMatch =
    reraMatch ||
    directoryProjects.find((p) => {
      const official = normProjToken(p.officialName);
      const alt = normProjToken(p.alternateName);
      return (official && official === target) || (alt && alt === target);
    });
  const fuzzyMatch =
    exactMatch ||
    (target.length >= 5
      ? directoryProjects.find((p) => {
          const official = normProjToken(p.officialName);
          const alt = normProjToken(p.alternateName);
          return (
            (official && (official.includes(target) || target.includes(official))) ||
            (alt && (alt.includes(target) || target.includes(alt)))
          );
        })
      : undefined);

  if (!fuzzyMatch) {
    return {
      matchedProject: null,
      projectId: null,
      officialName: input.projectName ?? null,
      locality: input.microMarket ?? null,
      microMarket: input.microMarket ?? null,
      mahareraNo: input.maharera ?? null,
      unmatchedForReview: true,
    };
  }

  return {
    matchedProject: fuzzyMatch,
    projectId: fuzzyMatch.id,
    officialName: fuzzyMatch.officialName,
    locality: fuzzyMatch.locality || input.microMarket || null,
    microMarket: fuzzyMatch.locality || fuzzyMatch.zone || input.microMarket || null,
    mahareraNo: fuzzyMatch.reraNumber || input.maharera || null,
    unmatchedForReview: false,
  };
}

/**
 * Generates a compact WhatsApp follow-up message asking the broker/owner ONLY for missing required fields.
 */
export function buildQuickAskBackWhatsAppText(input: {
  projectName?: string | null;
  missingFields: readonly string[];
}): string {
  const unique = Array.from(new Set(input.missingFields.map((f) => f.trim()).filter(Boolean)));
  const subject = input.projectName?.trim() ? ` for *${input.projectName.trim()}*` : '';
  if (unique.length === 0) {
    return `Thanks! We have all required details${subject} to publish on TLC.`;
  }
  const questions = unique.map((f) => {
    const low = f.toLowerCase();
    if (low.includes('area basis')) return 'Carpet or Built-up area?';
    if (low.includes('area')) return 'Exact Area (sq.ft)?';
    if (low.includes('price') || low.includes('rent')) return 'Exact Price / Monthly Rent?';
    if (low.includes('project')) return 'Project / Building Name?';
    if (low.includes('market') || low.includes('locality')) return 'Locality / Micro-market?';
    if (low.includes('phone') || low.includes('contact')) return 'Source 10-digit Contact Phone?';
    if (low.includes('asset') || low.includes('type')) return 'Asset Type (Office/Retail/etc.)?';
    return `${f}?`;
  });
  return `Hi, quick check${subject} before we publish on TLC — please share: ${questions.join(' · ')}`;
}


