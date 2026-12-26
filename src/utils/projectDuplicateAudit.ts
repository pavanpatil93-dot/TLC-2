import type { DirectoryProject } from '../types/tlc.js';
import { CANONICAL_PUNE_LOCATIONS } from './matching.js';
import {
  formatProjectCodeLabel,
  hasConflictingPhaseOrTower,
  normalizeMahaRera,
  normalizeProjectCoreTokens,
} from './projectDuplicateMatcher.js';

export interface ProjectLinkCounts {
  properties: number;
  media: number;
  brochures: number;
  enquiries: number;
}

export interface AuditedProjectEntry {
  id: string;
  code: string;
  officialName: string;
  locality: string;
  maharera: string;
  publicationState: string;
  completenessScore: number;
  links: ProjectLinkCounts;
  totalLinks: number;
}

export interface DuplicateAuditCluster {
  master: AuditedProjectEntry;
  duplicates: AuditedProjectEntry[];
  reasons: string[];
}

export interface DuplicateAuditPair {
  a: AuditedProjectEntry;
  b: AuditedProjectEntry;
  reason: string;
  score: number;
}

export interface NonProjectFlagEntry {
  project: AuditedProjectEntry;
  reason: string;
}

export interface DuplicateProjectAuditReport {
  totalActiveProjects: number;
  groupA: DuplicateAuditCluster[];
  groupB: DuplicateAuditPair[];
  groupC: NonProjectFlagEntry[];
}

function isSameOrCompatibleLocality(locA?: string | null, locB?: string | null): boolean {
  const a = (locA || '').trim().toLowerCase();
  const b = (locB || '').trim().toLowerCase();
  if (!a || !b) return true;
  if (a === 'pune' || b === 'pune' || a === 'tbd' || b === 'tbd' || a === 'unknown' || b === 'unknown') {
    return true;
  }
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const norm = (s: string) =>
    s
      .replace(/hinjawadi/g, 'hinjewadi')
      .replace(/kalyaninagar/g, 'kalyani nagar')
      .replace(/vimannagar/g, 'viman nagar')
      .replace(/s\.?\s*b\.?\s*road/g, 'senapati bapat road')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const na = norm(a);
  const nb = norm(b);
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const stop = new Set(['road', 'marg', 'nagar', 'park', 'east', 'west', 'north', 'south', 'pune', 'near', 'main', 'bypass', 'chowk']);
  const ta = new Set(na.split(' ').filter((t) => t.length >= 4 && !stop.has(t)));
  const tb = nb.split(' ').filter((t) => t.length >= 4 && !stop.has(t));
  return tb.some((t) => ta.has(t));
}

function tokenJaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let overlap = 0;
  for (const t of setA) if (setB.has(t)) overlap += 1;
  return overlap / new Set([...setA, ...setB]).size;
}

function isNonProjectEntry(name: string): { flag: boolean; reason: string } {
  const clean = (name || '').trim();
  const low = clean.toLowerCase();
  if (!clean || clean.length < 3) return { flag: true, reason: 'Empty / <3 chars' };
  if (/^(test|demo|sample|untitled|tbd|n\/a|none|unknown|misc|other|temp|dummy)\b/i.test(clean)) {
    return { flag: true, reason: 'Placeholder / test name' };
  }
  const canonicalSet = new Set(CANONICAL_PUNE_LOCATIONS.map((l) => l.toLowerCase()));
  const stripped = low.replace(/[,.\-()]+/g, ' ').replace(/\bpune\b/g, '').replace(/\s+/g, ' ').trim();
  if (canonicalSet.has(low) || canonicalSet.has(stripped)) {
    return { flag: true, reason: 'Exact Pune micro-market / locality name' };
  }
  if (/^(?:east|west|north|south|central)\s+pune$/i.test(clean)) {
    return { flag: true, reason: 'Pune zone name' };
  }
  if (
    /^[a-z\s]+road$/i.test(clean) &&
    !/\b(plaza|tower|center|centre|park|square|hub|arcade|mall|court|chambers|house|building|point|one|capital)\b/i.test(
      clean
    )
  ) {
    return { flag: true, reason: 'Road / street name only' };
  }
  return { flag: false, reason: '' };
}

function scoreMaster(e: AuditedProjectEntry): number {
  let s = 0;
  if (e.publicationState === 'Published') s += 10000;
  s += e.totalLinks * 500;
  s += e.links.properties * 200;
  s += e.links.media * 100;
  s += e.links.brochures * 150;
  if (e.maharera) s += 300;
  s += e.completenessScore;
  if (!/-\d+$/.test(e.id)) s += 120;
  s -= e.id.length;
  return s;
}

class UnionFind {
  parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

/**
 * Reusable pure duplicate-project auditor sharing exact rules with `projectDuplicateMatcher.ts`:
 * - Strict MahaRERA normalization (placeholders rejected)
 * - Phase/tower/wing/Free Zone hard exclusions
 * - City/locality safety exclusions
 */
export function buildDuplicateProjectAudit(
  projects: readonly DirectoryProject[],
  linkCountsByProjectId: Record<string, Partial<ProjectLinkCounts>> = {}
): DuplicateProjectAuditReport {
  const entries: AuditedProjectEntry[] = projects
    .filter(
      (p) =>
        p &&
        p.officialName &&
        p.publicationState !== 'Archived' &&
        p.publicationState !== 'Withdrawn' &&
        !p.mergedIntoProjectId
    )
    .map((p) => {
      const rawLinks = linkCountsByProjectId[p.id] || {};
      const links: ProjectLinkCounts = {
        properties: rawLinks.properties || 0,
        media: rawLinks.media || 0,
        brochures: rawLinks.brochures || 0,
        enquiries: rawLinks.enquiries || 0,
      };
      return {
        id: p.id,
        code: formatProjectCodeLabel(p.id),
        officialName: p.officialName,
        locality: p.locality || '',
        maharera: normalizeMahaRera(p.reraNumber),
        publicationState: p.publicationState || 'Published',
        completenessScore: p.completenessScore || 0,
        links,
        totalLinks: links.properties + links.media + links.brochures + links.enquiries,
      };
    });

  const coreCache = new Map(
    entries.map((e) => [e.id, normalizeProjectCoreTokens(e.officialName, e.locality)])
  );
  const uf = new UnionFind();
  const reasonsMap = new Map<string, Set<string>>();
  const addHighEdge = (a: string, b: string, reason: string) => {
    uf.union(a, b);
    const k = [a, b].sort().join('::');
    if (!reasonsMap.has(k)) reasonsMap.set(k, new Set());
    reasonsMap.get(k)!.add(reason);
  };

  const groupBCandidates: DuplicateAuditPair[] = [];

  // 1. Exact valid MahaRERA match
  const reraGroups = new Map<string, AuditedProjectEntry[]>();
  for (const e of entries) {
    if (!e.maharera) continue;
    if (!reraGroups.has(e.maharera)) reraGroups.set(e.maharera, []);
    reraGroups.get(e.maharera)!.push(e);
  }
  for (const [rera, list] of reraGroups) {
    if (list.length < 2) continue;
    for (let i = 1; i < list.length; i += 1) {
      addHighEdge(list[0].id, list[i].id, `Same MahaRERA (${rera})`);
    }
  }

  // 2. Pairwise normalized name checks with hard safety exclusions
  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    const coreA = coreCache.get(a.id)!;
    if (coreA.tokens.length === 0) continue;

    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      const coreB = coreCache.get(b.id)!;
      if (coreB.tokens.length === 0) continue;
      if (a.maharera && b.maharera && a.maharera === b.maharera) continue;
      if (hasConflictingPhaseOrTower(a.officialName, b.officialName)) continue;

      const sameLoc = isSameOrCompatibleLocality(a.locality, b.locality);
      const hasCombined =
        /\s[&/]\s|\band\b/i.test(a.officialName) !== /\s[&/]\s|\band\b/i.test(b.officialName);

      if (coreA.coreText && coreA.coreText === coreB.coreText) {
        if (sameLoc && !hasCombined) {
          addHighEdge(a.id, b.id, 'Exact normalized name');
        } else {
          groupBCandidates.push({
            a,
            b,
            reason: hasCombined
              ? 'Combined / multi-building name overlap'
              : `Same name, different locality (${a.locality || '-'} vs ${b.locality || '-'})`,
            score: hasCombined ? 0.9 : 0.78,
          });
        }
        continue;
      }

      if (!sameLoc) continue;

      const jaccard = tokenJaccard(coreA.tokens, coreB.tokens);
      const smaller = Math.min(coreA.tokens.length, coreB.tokens.length);
      const overlap = coreA.tokens.filter((t) => coreB.tokens.includes(t)).length;
      const containment = smaller > 0 ? overlap / smaller : 0;

      if (jaccard >= 0.75 && !hasCombined && coreA.tokens.length >= 2 && coreB.tokens.length >= 2) {
        addHighEdge(a.id, b.id, `High token overlap (${jaccard.toFixed(2)})`);
      } else if (
        jaccard >= 0.55 ||
        (smaller >= 2 && containment === 1 && Math.abs(coreA.tokens.length - coreB.tokens.length) <= 2)
      ) {
        groupBCandidates.push({
          a,
          b,
          reason: hasCombined
            ? 'Combined / multi-building name overlap'
            : `Partial name overlap (jaccard=${jaccard.toFixed(2)})`,
          score: Math.max(jaccard, containment * 0.7),
        });
      }
    }
  }

  const clusterMap = new Map<string, AuditedProjectEntry[]>();
  for (const e of entries) {
    const root = uf.find(e.id);
    if (!clusterMap.has(root)) clusterMap.set(root, []);
    clusterMap.get(root)!.push(e);
  }

  const groupA: DuplicateAuditCluster[] = [];
  for (const [, members] of clusterMap) {
    if (members.length < 2) continue;
    const sorted = [...members].sort((x, y) => scoreMaster(y) - scoreMaster(x));
    const reasons = new Set<string>();
    for (const [k, rs] of reasonsMap) {
      const [x, y] = k.split('::');
      if (members.some((m) => m.id === x) && members.some((m) => m.id === y)) {
        for (const r of rs) reasons.add(r);
      }
    }
    groupA.push({
      master: sorted[0],
      duplicates: sorted.slice(1),
      reasons: Array.from(reasons),
    });
  }

  const seenB = new Set<string>();
  const groupB: DuplicateAuditPair[] = [];
  for (const pair of groupBCandidates.sort((x, y) => y.score - x.score)) {
    const k = [pair.a.id, pair.b.id].sort().join('::');
    if (seenB.has(k) || uf.find(pair.a.id) === uf.find(pair.b.id)) continue;
    seenB.add(k);
    groupB.push(pair);
  }

  const groupC: NonProjectFlagEntry[] = [];
  for (const e of entries) {
    const flag = isNonProjectEntry(e.officialName);
    if (flag.flag) groupC.push({ project: e, reason: flag.reason });
  }

  return {
    totalActiveProjects: entries.length,
    groupA,
    groupB,
    groupC,
  };
}

export interface SheetSyncMissingProject {
  id: string;
  code: string;
  officialName: string;
  locality: string;
  maharera: string;
}

/**
 * Dry-run diff identifying active Supabase projects that are missing from the TLC Master Sheet
 * so removed/merged rows are surfaced for 1-click archiving instead of becoming ghost duplicates.
 */
export function diffProjectsMissingFromSheet(
  supabaseProjects: readonly DirectoryProject[],
  sheetProjects: readonly DirectoryProject[]
): SheetSyncMissingProject[] {
  const sheetIds = new Set(sheetProjects.map((p) => p.id.trim().toLowerCase()).filter(Boolean));
  const sheetReras = new Set(
    sheetProjects.map((p) => normalizeMahaRera(p.reraNumber)).filter(Boolean)
  );
  const sheetNames = new Set(
    sheetProjects
      .map((p) => normalizeProjectCoreTokens(p.officialName, p.locality).coreText)
      .filter(Boolean)
  );

  return supabaseProjects
    .filter((p) => {
      if (!p || !p.officialName) return false;
      if (p.publicationState === 'Archived' || p.publicationState === 'Withdrawn') return false;
      if (p.mergedIntoProjectId) return false;
      if (sheetIds.has(p.id.trim().toLowerCase())) return false;
      const rera = normalizeMahaRera(p.reraNumber);
      if (rera && sheetReras.has(rera)) return false;
      const core = normalizeProjectCoreTokens(p.officialName, p.locality).coreText;
      if (core && sheetNames.has(core)) return false;
      return true;
    })
    .map((p) => ({
      id: p.id,
      code: formatProjectCodeLabel(p.id),
      officialName: p.officialName,
      locality: p.locality || '',
      maharera: normalizeMahaRera(p.reraNumber),
    }));
}
