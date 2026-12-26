import type { DirectoryProject } from '../types/tlc';

export type DuplicateMatchReason = 'Same MahaRERA' | 'Similar Name';
export type DuplicateMatchConfidence = 'exact-rera' | 'high-name' | 'medium-name';

export interface ProjectDuplicateMatch {
  project: DirectoryProject;
  projectCodeLabel: string;
  reason: DuplicateMatchReason;
  confidence: DuplicateMatchConfidence;
  score: number;
  isStrong: boolean;
}

export interface DuplicateCandidateInput {
  projectName?: string | null;
  mahareraNumber?: string | null;
  microMarket?: string | null;
}

const SPELLING_VARIANTS: Record<string, string> = {
  centre: 'center',
  centres: 'center',
  centers: 'center',
  bldg: 'building',
  bldgs: 'building',
  towers: 'tower',
  twr: 'tower',
  plazas: 'plaza',
  sqft: 'sqft',
  corp: 'corporate',
  biz: 'business',
  techpark: 'tech park',
  itpark: 'it park',
  sez: 'sez',
  mkt: 'market',
  ave: 'avenue',
  rd: 'road',
  opp: 'opposite',
  nr: 'near',
};

const NOISE_STOPWORDS = new Set([
  'the',
  'by',
  'at',
  'in',
  'on',
  'of',
  'and',
  'pune',
  'commercial',
  'project',
  'building',
  'complex',
  'realty',
  'developers',
  'developer',
  'properties',
  'llp',
  'pvt',
  'ltd',
]);

const KNOWN_QUALIFIER_WORDS = new Set([
  'east',
  'west',
  'north',
  'south',
  'central',
  'hadapsar',
  'kharadi',
  'baner',
  'balewadi',
  'wakad',
  'hinjewadi',
  'hinjawadi',
  'viman',
  'nagar',
  'kalyani',
  'koregaon',
  'mundhwa',
  'magarpatta',
  'aundh',
  'shivajinagar',
  'yerwada',
  'wagholi',
  'pimpri',
  'chinchwad',
  'pcmc',
  'bavdhan',
  'kothrud',
  'camp',
  'deccan',
  'fursungi',
  'senapati',
  'bapat',
  'sb',
  'balewadi',
]);

const ROMAN_TO_INT: Record<string, string> = {
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
};

/**
 * Formats an internal project ID like `prj-cp-0197` into a compact display badge `CP-0197`.
 */
export function formatProjectCodeLabel(id?: string | null): string {
  const raw = (id || '').trim();
  if (!raw) return 'CP';
  const cpMatch = raw.match(/(?:^|-)cp-(\d+[a-z0-9-]*)$/i);
  if (cpMatch) return `CP-${cpMatch[1].toUpperCase()}`;
  const cleaned = raw.replace(/^prj-/i, '').toUpperCase();
  return cleaned.length > 14 ? cleaned.slice(0, 14) : cleaned;
}

/**
 * Normalizes a MahaRERA registration number for exact comparison.
 * Strips whitespace, hyphens, slashes, and ignores placeholders like "N/A" or "Exempt".
 */
export function normalizeMahaRera(raw?: string | null): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned || cleaned.length < 11) return '';
  if (
    /^(NA|NONE|EXEMPT|PENDING|PRERERA|NOTAPPLICABLE|TBD|ONREQUEST|VERIFICATIONPENDING|UNDERPROCESS|APPLIED|NOTREGISTERED|TOBEAPPLIED|WILLBEUPDATED)/.test(
      cleaned
    )
  ) {
    return '';
  }
  return /^P\d{10,12}$/.test(cleaned) ? cleaned : '';
}

export interface PhaseTowerSignature {
  phases: string[];
  towers: string[];
  wings: string[];
  hasFreeZone: boolean;
}

/**
 * Extracts explicit phase, tower, wing, and "Free Zone" markers so distinct
 * buildings/phases (e.g., Phase 1 vs Phase 2, Tower A vs Tower B, Free Zone vs IT Park)
 * are kept separate instead of falsely flagged as duplicates.
 */
export function extractPhaseTowerSignature(name: string): PhaseTowerSignature {
  const low = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ');

  const phases = new Set<string>();
  const phaseRe = /\b(?:phase|ph)\s*([0-9]+|ix|viii|vii|vi|iv|v|iii|ii|i)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = phaseRe.exec(low)) !== null) {
    const token = m[1].toLowerCase();
    phases.add(ROMAN_TO_INT[token] || token);
  }

  const towers = new Set<string>();
  const towerRe = /\btower\s*([a-z0-9]+)\b/gi;
  while ((m = towerRe.exec(low)) !== null) {
    const token = m[1].toLowerCase();
    towers.add(ROMAN_TO_INT[token] || token);
  }

  const wings = new Set<string>();
  const wingRe = /\bwing\s*([a-z0-9]+)\b/gi;
  while ((m = wingRe.exec(low)) !== null) {
    wings.add(m[1].toLowerCase());
  }

  const hasFreeZone = /\bfree\s*zone\b|\bsez\b/i.test(low);

  return {
    phases: Array.from(phases).sort(),
    towers: Array.from(towers).sort(),
    wings: Array.from(wings).sort(),
    hasFreeZone,
  };
}

/**
 * Returns true if two project names explicitly represent distinct phases,
 * towers, wings, or Free Zone vs non-Free Zone campuses.
 */
export function hasConflictingPhaseOrTower(nameA: string, nameB: string): boolean {
  const sigA = extractPhaseTowerSignature(nameA);
  const sigB = extractPhaseTowerSignature(nameB);

  // If both specify phase(s) and share none -> distinct phases (e.g., Phase 1 vs Phase 2)
  if (
    sigA.phases.length > 0 &&
    sigB.phases.length > 0 &&
    !sigA.phases.some((p) => sigB.phases.includes(p))
  ) {
    return true;
  }

  // If both specify tower(s) and share none -> distinct towers (e.g., Tower A vs Tower B)
  if (
    sigA.towers.length > 0 &&
    sigB.towers.length > 0 &&
    !sigA.towers.some((t) => sigB.towers.includes(t))
  ) {
    return true;
  }

  // If both specify wing(s) and share none -> distinct wings
  if (
    sigA.wings.length > 0 &&
    sigB.wings.length > 0 &&
    !sigA.wings.some((w) => sigB.wings.includes(w))
  ) {
    return true;
  }

  // If one explicitly says "Free Zone" / "SEZ" and the other does not -> keep separate
  if (sigA.hasFreeZone !== sigB.hasFreeZone) {
    return true;
  }

  return false;
}

/**
 * Normalizes a commercial project name for fuzzy duplicate checks:
 * - NFKC + lowercase + strips punctuation
 * - Removes short parenthetical acronyms (e.g. `(EBC)`) & locality qualifiers (e.g. `(Hadapsar)`)
 * - Normalizes spelling variants (`centre` -> `center`, `bldg` -> `building`, etc.)
 */
export function normalizeProjectCoreTokens(name: string, localityHint?: string | null): {
  coreText: string;
  tokens: string[];
  acronyms: string[];
  acronymFromCore: string;
} {
  const raw = (name || '').normalize('NFKC');
  const acronyms: string[] = [];

  // Pull parenthetical content: keep phase/tower markers, record acronyms, drop pure locality tags
  const strippedParens = raw.replace(/\(([^)]*)\)/g, (_full, inner: string) => {
    const clean = inner.trim();
    const low = clean.toLowerCase();
    if (/\b(?:phase|ph|tower|wing|free\s*zone|sez)\b/i.test(low)) {
      return ` ${clean} `;
    }
    const alphaOnly = clean.replace(/[^A-Za-z]/g, '');
    if (alphaOnly.length >= 2 && alphaOnly.length <= 5 && clean === clean.toUpperCase()) {
      acronyms.push(alphaOnly.toLowerCase());
      return ' ';
    }
    const words = low.split(/\s+/).filter(Boolean);
    if (words.length > 0 && words.every((w) => KNOWN_QUALIFIER_WORDS.has(w))) {
      return ' ';
    }
    if (localityHint) {
      const locLow = localityHint.trim().toLowerCase();
      if (locLow && low === locLow) return ' ';
    }
    return ` ${clean} `;
  });

  const normalizedWords = strippedParens
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => {
      const mapped = SPELLING_VARIANTS[w] || w;
      return mapped.split(/\s+/);
    });

  const locTokens = new Set(
    (localityHint || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2)
  );

  // Strip trailing/standalone locality words when other meaningful tokens remain
  const filtered = normalizedWords.filter((t) => {
    if (NOISE_STOPWORDS.has(t)) return false;
    if (t.length >= 2 && t.length <= 5 && /^[a-z]+$/.test(t) && acronyms.includes(t)) return false;
    return true;
  });

  const nonLoc = filtered.filter((t) => !locTokens.has(t));
  const finalTokens = nonLoc.length >= 2 ? nonLoc : filtered.length > 0 ? filtered : normalizedWords;
  const dedupTokens = Array.from(new Set(finalTokens));

  const acronymFromCore = dedupTokens
    .filter((t) => !/^\d+$/.test(t))
    .map((t) => t[0])
    .join('');

  return {
    coreText: dedupTokens.join(' '),
    tokens: dedupTokens,
    acronyms,
    acronymFromCore,
  };
}

function tokenJaccardScore(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : overlap / union;
}

/**
 * Checks a candidate project name / MahaRERA / micro-market against existing projects
 * in real time and returns likely duplicate candidates ranked strongest first.
 */
export function findLikelyDuplicateProjects(
  candidate: DuplicateCandidateInput,
  existingProjects: readonly DirectoryProject[],
  limit = 3
): ProjectDuplicateMatch[] {
  const candRera = normalizeMahaRera(candidate.mahareraNumber);
  const candNameRaw = (candidate.projectName || '').trim();
  const candCore = normalizeProjectCoreTokens(candNameRaw, candidate.microMarket);
  const candFirstAlphaWord = candNameRaw
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)[0] || '';

  if (!candRera && candCore.tokens.length === 0) return [];

  const matches: ProjectDuplicateMatch[] = [];

  for (const project of existingProjects) {
    if (!project || !project.officialName) continue;
    if (project.mergedIntoProjectId) continue;

    // 1. Exact MahaRERA match (strongest signal)
    const projRera = normalizeMahaRera(project.reraNumber);
    if (candRera && projRera && candRera === projRera) {
      matches.push({
        project,
        projectCodeLabel: formatProjectCodeLabel(project.id),
        reason: 'Same MahaRERA',
        confidence: 'exact-rera',
        score: 1.0,
        isStrong: true,
      });
      continue;
    }

    if (!candNameRaw) continue;

    // 2. Respect distinct phases / towers / wings / Free Zone
    if (
      hasConflictingPhaseOrTower(candNameRaw, project.officialName) &&
      (!project.alternateName || hasConflictingPhaseOrTower(candNameRaw, project.alternateName))
    ) {
      continue;
    }

    const nameCandidates = [project.officialName, project.alternateName].filter(
      (n): n is string => Boolean(n && n.trim())
    );

    let bestScore = 0;
    let bestConfidence: DuplicateMatchConfidence | null = null;

    for (const targetName of nameCandidates) {
      const projCore = normalizeProjectCoreTokens(targetName, project.locality);
      if (projCore.tokens.length === 0) continue;

      // Exact normalized core match (e.g., "Epitome Business Center (EBC)" vs "Epitome Business Centre (Hadapsar)")
      if (candCore.coreText && candCore.coreText === projCore.coreText) {
        bestScore = 0.96;
        bestConfidence = 'high-name';
        break;
      }

      // Acronym match (e.g., candidate "EBC" matches initials of "Epitome Business Centre")
      const acronymMatch =
        (candCore.acronyms.length > 0 && candCore.acronyms.includes(projCore.acronymFromCore)) ||
        (candCore.tokens.length === 1 &&
          candCore.tokens[0].length >= 3 &&
          candCore.tokens[0].length <= 5 &&
          candCore.tokens[0] === projCore.acronymFromCore) ||
        (projCore.acronyms.length > 0 && projCore.acronyms.includes(candCore.acronymFromCore)) ||
        (candFirstAlphaWord.length >= 3 &&
          candFirstAlphaWord.length <= 5 &&
          candFirstAlphaWord === projCore.acronymFromCore);

      if (acronymMatch && projCore.acronymFromCore.length >= 3) {
        const score = 0.86;
        if (score > bestScore) {
          bestScore = score;
          bestConfidence = 'high-name';
        }
        continue;
      }

      const jaccard = tokenJaccardScore(candCore.tokens, projCore.tokens);
      const smaller = Math.min(candCore.tokens.length, projCore.tokens.length);
      const overlapCount = candCore.tokens.filter((t) => projCore.tokens.includes(t)).length;
      const containment = smaller > 0 ? overlapCount / smaller : 0;

      // High-confidence: strong Jaccard or multi-token subset containment
      if (jaccard >= 0.72 || (smaller >= 2 && containment === 1 && Math.abs(candCore.tokens.length - projCore.tokens.length) <= 1)) {
        const score = Math.max(jaccard, 0.82);
        if (score > bestScore) {
          bestScore = score;
          bestConfidence = 'high-name';
        }
      } else if (jaccard >= 0.55 || (smaller >= 2 && containment >= 0.75)) {
        const score = Math.max(jaccard, 0.62);
        if (score > bestScore) {
          bestScore = score;
          bestConfidence = 'medium-name';
        }
      }
    }

    if (bestConfidence && bestScore > 0) {
      matches.push({
        project,
        projectCodeLabel: formatProjectCodeLabel(project.id),
        reason: 'Similar Name',
        confidence: bestConfidence,
        score: bestScore,
        isStrong: bestConfidence === 'high-name',
      });
    }
  }

  return matches
    .sort((a, b) => {
      if (a.isStrong !== b.isStrong) return a.isStrong ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.project.officialName.localeCompare(b.project.officialName);
    })
    .slice(0, limit);
}
