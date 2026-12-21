import { createHash } from 'node:crypto';
import type { DeveloperProfile, DirectoryProject } from '../src/types/tlc.js';
import { resolveProjectPublicationState } from './projectDirectoryV1.js';

export function normalizeDeveloperKey(value?: string | null): string {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(ltd|limited|pvt|private|llp|inc|group|developers|builders|realty|estates|infra|projects)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function buildDeveloperSlug(name: string, id?: string): string {
  const base = String(name || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || String(id || 'developer').toLowerCase();
}

export function sanitizeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.') || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isGenericDeveloperLabel(name?: string | null): boolean {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return true;
  return [
    'to confirm',
    'tbd',
    'unknown',
    'na',
    'n/a',
    'none',
    'independent',
    'unattributed developer',
    'other',
  ].includes(n);
}

export interface DeveloperWithMetrics {
  developer: DeveloperProfile;
  associatedProjectCount: number;
  activeProjectCount: number;
  duplicateCandidates: Array<{
    developerId: string;
    name: string;
    hqCity: string;
    verificationStatus: string;
    score: number;
    reasons: string[];
  }>;
}

export function findDuplicateDevelopers(
  target: Partial<DeveloperProfile>,
  allDevelopers: readonly DeveloperProfile[],
  excludeId?: string
): DeveloperWithMetrics['duplicateCandidates'] {
  const targetKey = normalizeDeveloperKey(target.name);
  const targetTokens = new Set(targetKey.split(' ').filter((t) => t.length >= 2));
  const targetHost = (() => {
    const url = sanitizeHttpUrl(target.websiteUrl);
    if (!url) return '';
    try {
      return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      return '';
    }
  })();

  if (!targetKey && !targetHost) return [];

  const matches: DeveloperWithMetrics['duplicateCandidates'] = [];
  for (const other of allDevelopers) {
    if (excludeId && other.id === excludeId) continue;
    if (other.archiveStatus === 'Archived') continue;

    const reasons: string[] = [];
    let score = 0;

    const otherKey = normalizeDeveloperKey(other.name);
    if (targetKey && otherKey && targetKey === otherKey) {
      reasons.push('Normalized official name match');
      score = Math.max(score, 95);
    } else if (targetTokens.size > 0 && otherKey) {
      const otherTokens = new Set(otherKey.split(' ').filter((t) => t.length >= 2));
      let overlap = 0;
      for (const tok of targetTokens) {
        if (otherTokens.has(tok)) overlap++;
      }
      const union = targetTokens.size + otherTokens.size - overlap;
      const jaccard = union > 0 ? overlap / union : 0;
      if (jaccard >= 0.65) {
        reasons.push(`Similar developer name (${Math.round(jaccard * 100)}%)`);
        score = Math.max(score, Math.round(jaccard * 88));
      }
    }

    const otherUrl = sanitizeHttpUrl(other.websiteUrl);
    if (targetHost && otherUrl) {
      try {
        const otherHost = new URL(otherUrl).hostname.replace(/^www\./, '').toLowerCase();
        if (otherHost && otherHost === targetHost) {
          reasons.push('Identical official website domain');
          score = Math.max(score, 98);
        }
      } catch {
        // Ignore malformed host
      }
    }

    if (reasons.length > 0) {
      matches.push({
        developerId: other.id,
        name: other.name,
        hqCity: other.hqCity,
        verificationStatus: other.verificationStatus,
        score,
        reasons,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function buildDeveloperSummaries(
  developers: readonly DeveloperProfile[],
  projects: readonly DirectoryProject[]
): DeveloperWithMetrics[] {
  const commercial = projects.filter((p) => p.division === 'Commercial');

  return developers.map((developer) => {
    const devKey = normalizeDeveloperKey(developer.name);
    const linked = commercial.filter((p) => {
      if (p.developerId && p.developerId === developer.id) return true;
      return Boolean(devKey && normalizeDeveloperKey(p.developerName) === devKey);
    });
    const active = linked.filter((p) => {
      const state = resolveProjectPublicationState(p);
      return state === 'Published' || state === 'Approved';
    });

    return {
      developer,
      associatedProjectCount: linked.length,
      activeProjectCount: active.length,
      duplicateCandidates: findDuplicateDevelopers(developer, developers, developer.id),
    };
  });
}

export function parseDeveloperInput(
  raw: unknown,
  existing?: DeveloperProfile
): { ok: true; developer: DeveloperProfile } | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'Provide valid developer details.' };
  }
  const b = raw as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : existing?.name || '';
  if (!name || name.length > 160 || isGenericDeveloperLabel(name)) {
    return { ok: false, message: 'Provide a verified official developer name (non-generic).' };
  }

  const cleanText = (val: unknown, fallback: string, maxLen = 240): string | null => {
    if (val === undefined) return fallback;
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (trimmed.length > maxLen) return null;
    return trimmed;
  };

  const group = cleanText(b.group, existing?.group || '', 160);
  const specialization = cleanText(b.specialization, existing?.specialization || '', 240);
  const hqCity = cleanText(b.hqCity, existing?.hqCity || 'Pune', 120);
  const address = cleanText(b.address, existing?.address || '', 300);
  const description = cleanText(b.description, existing?.description || '', 800);
  if (
    group === null ||
    specialization === null ||
    hqCity === null ||
    address === null ||
    description === null
  ) {
    return { ok: false, message: 'One or more developer text fields exceed allowed length.' };
  }

  const websiteUrl =
    b.websiteUrl !== undefined ? sanitizeHttpUrl(b.websiteUrl) : existing?.websiteUrl || '';
  if (websiteUrl === null) {
    return { ok: false, message: 'Website URL must use a valid http:// or https:// domain.' };
  }

  const logoUrl = b.logoUrl !== undefined ? sanitizeHttpUrl(b.logoUrl) : existing?.logoUrl || '';
  if (logoUrl === null) {
    return { ok: false, message: 'Logo URL must use a valid http:// or https:// domain.' };
  }

  const verificationStatus =
    b.verificationStatus !== undefined
      ? String(b.verificationStatus)
      : existing?.verificationStatus || 'Needs Review';
  if (!['Developer Verified', 'Portal Listed', 'Needs Review'].includes(verificationStatus)) {
    return { ok: false, message: 'Invalid verification status.' };
  }

  let authorizedReps = existing?.authorizedReps || [];
  if (b.authorizedReps !== undefined) {
    if (!Array.isArray(b.authorizedReps) || b.authorizedReps.length > 25) {
      return { ok: false, message: 'Authorized representatives must be a list of up to 25 entries.' };
    }
    authorizedReps = b.authorizedReps
      .map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const r = item as Record<string, unknown>;
        const repName = typeof r.name === 'string' ? r.name.trim().slice(0, 120) : '';
        if (!repName) return null;
        return {
          name: repName,
          role: typeof r.role === 'string' ? r.role.trim().slice(0, 100) : 'Authorized Representative',
          phone: typeof r.phone === 'string' ? r.phone.trim().slice(0, 40) : '',
          email: typeof r.email === 'string' ? r.email.trim().slice(0, 120) : '',
          publicDisplay: r.publicDisplay === true,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  const nowIso = new Date().toISOString();
  const id =
    existing?.id ||
    `TLC-DEV-${createHash('sha256')
      .update(`${normalizeDeveloperKey(name)}:${nowIso}`)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase()}`;

  return {
    ok: true,
    developer: {
      id,
      name,
      canonicalSlug: existing?.canonicalSlug || buildDeveloperSlug(name, id),
      group,
      specialization,
      hqCity: hqCity || 'Pune',
      address,
      websiteUrl,
      logoUrl,
      description,
      verificationStatus: verificationStatus as DeveloperProfile['verificationStatus'],
      archiveStatus: existing?.archiveStatus || 'Active',
      authorizedReps,
      updatedAt: nowIso,
      createdAt: existing?.createdAt || nowIso,
    },
  };
}

export function sanitizeDeveloperForPublic(dev: DeveloperProfile): DeveloperProfile {
  const safeReps = Array.isArray(dev.authorizedReps)
    ? dev.authorizedReps
        .filter((rep) => rep.publicDisplay === true)
        .map((rep) => ({
          name: rep.name,
          role: rep.role,
          publicDisplay: true,
        }))
    : undefined;
  return {
    ...dev,
    ...(safeReps ? { authorizedReps: safeReps } : { authorizedReps: [] }),
  };
}
