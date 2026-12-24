import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../types/tlc.js';
import {
  isCommercialLandOrPlot,
  isPreLeasedInvestmentBlockedFromPublic,
  isTestOrDummyProperty,
} from './commercialSales.js';

const PUBLIC_TABS = new Set<InventoryTab>([InventoryTab.OFFICE_LEASE, InventoryTab.OFFICE_OUTRIGHT, InventoryTab.SHOP_LEASE, InventoryTab.SHOP_OUTRIGHT, InventoryTab.PRE_LEASED]);
const PUBLIC_AVAILABILITY = new Set<AvailabilityStatus>([AvailabilityStatus.AVAILABLE, AvailabilityStatus.ON_HOLD, AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.TOKEN_RECEIVED]);

/** Public discovery matches only caller-supplied public fields. No private fields or external services. */
function normalizeSearch(value: string): string { return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim(); }

// Whole-token, curated aliases only. Retain the literal path for property codes and names.
const SEARCH_ALIASES: Readonly<Record<string,string>> = Object.freeze({
  kp: 'koregaon park', koregaonpark: 'koregaon park', koregoan: 'koregaon',
  bkc: 'bandra kurla complex', hinjawadi: 'hinjewadi',
  viman: 'viman nagar', vimannagar: 'viman nagar', kalyaninagar: 'kalyani nagar',
  sb: 'senapati bapat', sbroad: 'senapati bapat',
  fc: 'fergusson college', fcroad: 'fergusson college',
  jm: 'jangali maharaj', jmroad: 'jangali maharaj',
  mg: 'mahatma gandhi', mgroad: 'mahatma gandhi',
  yerwada: 'yerawada', pimpri: 'pcmc', chinchwad: 'pcmc',
  koreagaon: 'koregaon', banerroad: 'baner road', phursungi: 'fursungi',
  keshavnagar: 'keshav nagar', wadgaonsheri: 'wadgaon sheri',
  wagoli: 'wagholi', karadi: 'kharadi', margarpatta: 'magarpatta',
  hadpsar: 'hadapsar', balewadihighstreet: 'balewadi',
  shivajinagar: 'shivaji nagar', pimplesaudagar: 'pimple saudagar',
});
function expandPublicAliases(value:string):string {
  return value.split(' ').map(token => Object.prototype.hasOwnProperty.call(SEARCH_ALIASES,token) ? SEARCH_ALIASES[token] : token).join(' ');
}
export function matchesPublicSearch(query: string, fields: readonly string[]): boolean {
  const normalized = normalizeSearch(query); if (!normalized) return !query.trim();
  const haystack=normalizeSearch(fields.join(' '));
  const expandedHaystack=expandPublicAliases(haystack);
  return normalized.split(/\s+/).every(token=>haystack.includes(token)) ||
    expandPublicAliases(normalized).split(/\s+/).every(token=>expandedHaystack.includes(token));
}

/**
 * Defensive UI boundary for a mixed public/staff workspace. The server remains
 * authoritative; never use this as an authorization or publication decision.
 * Reverification projections must not become public results or shortlist rows.
 */
export function isPublicDiscoveryRowForView(
  p: PropertyItem,
  options: { includeLandOrPlot?: boolean } = {}
): boolean {
  if (p.portfolio !== 'Commercial' || !PUBLIC_TABS.has(p.tab)) return false;
  if ('availabilityRequiresReconfirmation' in p) return false;
  if (p.archiveStatus !== ArchiveStatus.ACTIVE || p.sourceMissingFromMasterSheet || p.approvalStatus !== 'Approved') return false;
  if (!PUBLIC_AVAILABILITY.has(p.availabilityStatus)) return false;
  if (!p.projectName?.trim() || !p.location?.trim()) return false;
  if (p.priceMode==='on-request') {
    if ([p.priceOrRent,p.rent,p.priceSale,p.roiPercent,p.deposit,p.agreementValue].some(v=>v!=null) || p.depositText) return false;
  } else if ((p.priceMode!==undefined && p.priceMode!=='public') || !Number.isFinite(p.priceOrRent) || p.priceOrRent<=0) return false;
  const hasArea =
    [p.carpetAreaSqFt, p.builtUpAreaSqFt, p.saleableAreaSqFt].some(area => typeof area === 'number' && Number.isFinite(area) && area > 0) ||
    (options.includeLandOrPlot === true &&
      [p.landAreaGuntha, p.landAreaAcres].some(area => typeof area === 'number' && Number.isFinite(area) && area > 0));
  if (!hasArea) return false;
  if (isTestOrDummyProperty(p)) return false;
  if (isPreLeasedInvestmentBlockedFromPublic(p)) return false;
  if (options.includeLandOrPlot !== true && isCommercialLandOrPlot(p)) return false;
  // Public projection shape: reject raw/privileged rows instead of attempting
  // to sanitize them on the client. This is defense in depth, not provenance.
  if (p.ownerName !== 'TLC Protected Owner' || p.ownerPhone !== '' || p.unitNumber !== '' || p.remarks !== '' ||
      p.brokerName || p.brokerPhone || p.tenantName || p.sourceRef || p.approvalNote ||
      p.submittedById || p.submittedByName || p.submittedByRole || p.adminFollowUpAt || p.sourceMissingDetectedAt) return false;
  // Match DEV1 inventory publication: approval never substitutes for verification.
  return p.verificationStatus === VerificationStatus.VERIFIED && p.source === 'TLC Verified Inventory';
}

export function isPublicDiscoveryRow(p: PropertyItem): boolean {
  return isPublicDiscoveryRowForView(p, { includeLandOrPlot: false });
}

export function discoveryRows(rows: readonly PropertyItem[], isStaff: boolean): readonly PropertyItem[] {
  return isStaff ? rows.filter((p) => !isTestOrDummyProperty(p)) : rows.filter(isPublicDiscoveryRow);
}

/** Local relevance only; never an investment/availability or CRM matching score. */
function nearWord(a: string, b: string): boolean {
  if (!/^[a-z]{5,40}$/.test(a) || !/^[a-z]{5,40}$/.test(b) || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff = [...a].map((ch, i) => ch !== b[i] ? i : -1).filter(i => i >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [short, long] = a.length < b.length ? [a,b] : [b,a];
  let i = 0; while (i < short.length && short[i] === long[i]) i++;
  return short.slice(i) === long.slice(i + 1);
}

type SearchNormalizer = (value: string) => string;
export interface PublicSearchEntry {
  property: PropertyItem;
  identity: readonly string[];
  fields: readonly string[];
  tokenSet?: ReadonlySet<string>;
  identityWords?: readonly string[];
  compactIdentity?: ReadonlySet<string>;
  normalizedCode?: string;
  normalizedProject?: string;
  normalizedLocation?: string;
}
const compactSearch = (value: string) => value.replace(/\s+/g, '');

export function buildPublicSearchIndex(rows: readonly PropertyItem[], canonicalLocation: SearchNormalizer, canonicalProject: SearchNormalizer, options: { includeLandOrPlot?: boolean } = {}): PublicSearchEntry[] {
  return rows.filter(p => isPublicDiscoveryRowForView(p, options)).map(property => {
    const identity = [...new Set([property.projectName, property.location, canonicalLocation(property.location), canonicalProject(property.projectName)].map(normalizeSearch).filter(Boolean).flatMap(value=>[value,expandPublicAliases(value)]))];
    const fields=[...identity,...[property.propertyCode,property.propertyType,property.subType,property.transactionType,property.furnishing].map(value=>normalizeSearch(String(value??'')))];
    return {property,identity,fields,tokenSet:new Set(fields.flatMap(f=>f.split(' '))),identityWords:[...new Set(identity.flatMap(f=>f.split(' ')))],compactIdentity:new Set(identity.map(compactSearch)),normalizedCode:normalizeSearch(property.propertyCode),normalizedProject:normalizeSearch(property.projectName),normalizedLocation:normalizeSearch(property.location)};
  });
}

function tokenWeight(token:string,entry:PublicSearchEntry):number {
  const {identity,fields}=entry;
  if(entry.tokenSet?.has(token)??fields.some(field=>field.split(' ').includes(token)))return 12;
  if(entry.compactIdentity?.has(token)??identity.some(field=>field===token||compactSearch(field)===token))return 11;
  if(fields.some(field=>field.includes(token)))return 7;
  if((entry.identityWords??identity.flatMap(field=>field.split(' '))).some(word=>nearWord(token,word)))return 3;
  return 0;
}

function compilePublicQuery(query:string):{q:string;tokens:string[]}|null{
  if(query.length>160)return null;
  const q=normalizeSearch(query);
  if(!q)return query.trim()?null:{q:'',tokens:[]};
  const tokens=q.split(/\s+/);
  return tokens.length>24?null:{q,tokens};
}
function scoreCompiled(entry:PublicSearchEntry,compiled:ReturnType<typeof compilePublicQuery>):number|null{
  if(!compiled)return null;
  const {q,tokens}=compiled;
  if(!q)return 0;
  let sum=0;
  for(const token of tokens){const weight=tokenWeight(token,entry);if(!weight)return null;sum+=weight;}
  const code=entry.normalizedCode??normalizeSearch(entry.property.propertyCode);
  const project=entry.normalizedProject??normalizeSearch(entry.property.projectName);
  const location=entry.normalizedLocation??normalizeSearch(entry.property.location);
  const bonus=code===q?100:project===q?80:location===q?60:entry.identity.includes(q)?45:entry.identity.some(field=>field.startsWith(q))?25:0;
  return sum+bonus;
}
function scoreWithAliases(entry:PublicSearchEntry,compiled:ReturnType<typeof compilePublicQuery>):number|null {
  const literal=scoreCompiled(entry,compiled);
  if (!compiled || !compiled.q) return literal;
  const expanded=expandPublicAliases(compiled.q);
  if (expanded===compiled.q) return literal;
  const alternate=scoreCompiled(entry,{q:expanded,tokens:expanded.split(' ')});
  return literal===null ? alternate : alternate===null ? literal : Math.max(literal,alternate);
}
export function publicSearchScore(query:string,entry:PublicSearchEntry):number|null{return scoreWithAliases(entry,compilePublicQuery(query));}
export function scorePublicSearchIndex(query:string,index:readonly PublicSearchEntry[]):Map<string,number|null>{
  if(!query.trim())return new Map();
  const compiled=compilePublicQuery(query);
  return new Map(index.map(entry=>[entry.property.id,scoreWithAliases(entry,compiled)]));
}

export interface PublicSearchSuggestion { kind: 'Project' | 'Location'; label: string; }
export function publicSearchSuggestions(query: string, index: readonly PublicSearchEntry[], canonicalLocation: SearchNormalizer, options: { includeLandOrPlot?: boolean } = {}): PublicSearchSuggestion[] {
  if (query.length > 160) return [];
  const q = normalizeSearch(query);
  if (q.length < 2) return [];
  const candidates = new Map<string, PublicSearchSuggestion & { score: number }>();
  for (const entry of index) {
    // Defend against accidentally passing an unscoped index; labels are only
    // the actual eligible public project's name or its public location.
    if (!isPublicDiscoveryRowForView(entry.property, options)) continue;
    const p = entry.property;
    for (const [kind, label] of [['Project', p.projectName], ['Location', canonicalLocation(p.location) || p.location]] as const) {
      const field = normalizeSearch(label);
      if (!field || field === q) continue;
      const score = field.startsWith(q) ? 100 : field.includes(q) ? 70 :
        compactSearch(field).startsWith(compactSearch(q)) ? 60 :
        q.split(' ').every(token => field.split(' ').some(word => word.startsWith(token) || nearWord(token, word))) ? 30 : 0;
      if (!score) continue;
      const key = kind + ':' + field;
      const previous = candidates.get(key);
      if (!previous || label.localeCompare(previous.label, 'en') < 0) candidates.set(key, {kind, label, score});
    }
  }
  return [...candidates.values()].sort((a,b) => b.score - a.score || a.label.localeCompare(b.label, 'en') || a.kind.localeCompare(b.kind, 'en')).slice(0, 6).map(({kind,label}) => ({kind,label}));
}
