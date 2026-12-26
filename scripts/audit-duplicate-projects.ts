import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { CANONICAL_PUNE_LOCATIONS } from '../src/utils/matching.js';
import {
  formatProjectCodeLabel,
  hasConflictingPhaseOrTower,
  normalizeMahaRera,
  normalizeProjectCoreTokens,
} from '../src/utils/projectDuplicateMatcher.js';

const { Client } = pg;

interface ProjectRow {
  id: string;
  official_name: string;
  location: string | null;
  city: string | null;
  publication_state: string;
  merged_into_project_id: string | null;
  completeness_score: number | null;
  maharera: string;
  alternate_name: string | null;
  aliases: string[];
  developer_name: string | null;
  props_count: number;
  media_count: number;
  brochure_count: number;
  enq_count: number;
  total_links: number;
  base_code: string;
}

function getBaseProjectId(id: string): string {
  // Only strip duplicate copy suffix (e.g. prj-cp-0270-2 -> prj-cp-0270), never the core project number!
  return id.replace(/((?:cp|rp)-\d{3,5})-\d+$/i, '$1');
}

function extractMahaRera(row: { payload?: Record<string, unknown> | null }): string {
  const p = row.payload || {};
  const candidates = [p.reraNumber, p.mahareraNumber, p.rera, p.maharera];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) {
      const norm = normalizeMahaRera(c);
      if (
        norm &&
        !/^(ONREQUEST|VERIFICATIONPENDING|UNDERPROCESS|APPLIED|NOTREGISTERED|TOBEAPPLIED|WILLBEUPDATED)/.test(norm) &&
        /^P\d{10,12}$/.test(norm)
      ) {
        return norm;
      }
    }
  }
  return '';
}

function extractAliases(row: { payload?: Record<string, unknown> | null }): string[] {
  const p = row.payload || {};
  const out: string[] = [];
  if (typeof p.alternateName === 'string' && p.alternateName.trim()) {
    out.push(p.alternateName.trim());
  }
  if (Array.isArray(p.aliases)) {
    for (const a of p.aliases) {
      if (typeof a === 'string' && a.trim()) out.push(a.trim());
    }
  }
  return Array.from(new Set(out));
}

function isSameOrCompatibleLocality(locA: string | null, locB: string | null): boolean {
  const a = (locA || '').trim().toLowerCase();
  const b = (locB || '').trim().toLowerCase();
  if (!a || !b) return true;
  if (a === 'pune' || b === 'pune' || a === 'tbd' || b === 'tbd' || a === 'unknown' || b === 'unknown') {
    return true;
  }
  if (a === b || a.includes(b) || b.includes(a)) return true;
  // Common spelling equivalence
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
  // Share significant token (length >= 4)
  const stop = new Set(['road', 'marg', 'nagar', 'park', 'east', 'west', 'north', 'south', 'pune', 'near', 'main', 'bypass', 'chowk']);
  const ta = new Set(na.split(' ').filter((t) => t.length >= 4 && !stop.has(t)));
  const tb = nb.split(' ').filter((t) => t.length >= 4 && !stop.has(t));
  return tb.some((t) => ta.has(t));
}

function isDifferentCity(cityA: string | null, cityB: string | null): boolean {
  const a = (cityA || '').trim().toLowerCase();
  const b = (cityB || '').trim().toLowerCase();
  if (!a || !b) return false;
  return a !== b;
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
  if (/^[a-z\s]+road$/i.test(clean) && !/\b(plaza|tower|center|centre|park|square|hub|arcade|mall|court|chambers|house|building|point|one|capital)\b/i.test(clean)) {
    return { flag: true, reason: 'Road / street name only' };
  }
  if (/\b(various|multiple\s+locations|all\s+over\s+pune|standalone\s+building|independent\s+building|commercial\s+space|office\s+space|shop\s+on|warehouse\s+in|open\s+plot|na\s+plot)\b/i.test(clean)) {
    return { flag: true, reason: 'Generic non-project descriptor' };
  }
  return { flag: false, reason: '' };
}

function scoreMaster(p: ProjectRow): number {
  let s = 0;
  if (p.publication_state === 'Published') s += 10000;
  s += p.total_links * 500;
  s += p.props_count * 200;
  s += p.media_count * 100;
  s += p.brochure_count * 150;
  if (p.maharera) s += 300;
  s += p.completeness_score || 0;
  // Prefer canonical ID without -2/-3 suffix
  if (!/-\d+$/.test(p.id)) s += 120;
  // Prefer cleaner shorter ID when tied
  s -= p.id.length;
  return s;
}

function tokenJaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let overlap = 0;
  for (const t of setA) if (setB.has(t)) overlap += 1;
  return overlap / new Set([...setA, ...setB]).size;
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

async function main() {
  const client = new Client({
    connectionString: process.env.TLC_DATABASE_POOLER_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    await client.query('BEGIN READ ONLY');

    const projRes = await client.query(`
      SELECT
        id,
        official_name,
        location,
        city,
        publication_state,
        merged_into_project_id,
        completeness_score,
        payload
      FROM tlc_projects
      ORDER BY id ASC
    `);

    const propsRes = await client.query(`
      SELECT payload->>'projectId' AS project_id, count(*)::int AS c
      FROM tlc_properties
      WHERE COALESCE(payload->>'projectId', '') <> ''
      GROUP BY payload->>'projectId'
    `);
    const propsMap = new Map<string, number>();
    for (const r of propsRes.rows) propsMap.set(r.project_id, r.c);

    const mediaRes = await client.query(`
      SELECT project_id, count(*)::int AS c
      FROM tlc_central_media
      WHERE project_id IS NOT NULL AND project_id <> ''
      GROUP BY project_id
    `);
    const mediaMap = new Map<string, number>();
    for (const r of mediaRes.rows) mediaMap.set(r.project_id, r.c);

    const brochureRes = await client.query(`
      SELECT project_id, count(*)::int AS c
      FROM project_brochure_pages
      WHERE project_id IS NOT NULL AND project_id <> ''
      GROUP BY project_id
    `);
    const brochureMap = new Map<string, number>();
    for (const r of brochureRes.rows) brochureMap.set(r.project_id, r.c);

    const enqCountRes = await client.query('SELECT count(*)::int AS c FROM tlc_enquiries');
    const totalEnq = enqCountRes.rows[0]?.c || 0;

    const projects: ProjectRow[] = projRes.rows.map((r) => {
      const payload = (r.payload || {}) as Record<string, unknown>;
      const props_count = propsMap.get(r.id) || 0;
      const media_count = mediaMap.get(r.id) || 0;
      const brochure_count = brochureMap.get(r.id) || 0;
      const enq_count = 0; // tlc_leads table does not exist; tlc_enquiries has 0 rows
      const aliases = extractAliases({ payload });
      return {
        id: r.id,
        official_name: r.official_name || '',
        location: r.location || null,
        city: r.city || null,
        publication_state: r.publication_state || 'Published',
        merged_into_project_id: r.merged_into_project_id || null,
        completeness_score: r.completeness_score ?? null,
        maharera: extractMahaRera({ payload }),
        alternate_name: typeof payload.alternateName === 'string' ? payload.alternateName : null,
        aliases,
        developer_name: typeof payload.developerName === 'string' ? payload.developerName : null,
        props_count,
        media_count,
        brochure_count,
        enq_count,
        total_links: props_count + media_count + brochure_count + enq_count,
        base_code: getBaseProjectId(r.id),
      };
    });

    const active = projects.filter(
      (p) => p.publication_state !== 'Archived' && p.publication_state !== 'Withdrawn' && !p.merged_into_project_id
    );

    const byId = new Map(active.map((p) => [p.id, p]));
    const coreCache = new Map(
      active.map((p) => [p.id, normalizeProjectCoreTokens(p.official_name, p.location)])
    );

    const highUf = new UnionFind();
    const highReasons = new Map<string, Set<string>>();
    const addHighEdge = (a: string, b: string, reason: string) => {
      highUf.union(a, b);
      const key = [a, b].sort().join('::');
      if (!highReasons.has(key)) highReasons.set(key, new Set());
      highReasons.get(key)!.add(reason);
    };

    const medPairs: Array<{ a: ProjectRow; b: ProjectRow; reason: string; score: number }> = [];
    const suffixPairs: Array<{ a: ProjectRow; b: ProjectRow; reason: string }> = [];

    // 1. Exact MahaRERA grouping (even if locality text differs)
    const reraGroups = new Map<string, ProjectRow[]>();
    for (const p of active) {
      if (!p.maharera) continue;
      if (!reraGroups.has(p.maharera)) reraGroups.set(p.maharera, []);
      reraGroups.get(p.maharera)!.push(p);
    }
    for (const [rera, list] of reraGroups) {
      if (list.length < 2) continue;
      for (let i = 1; i < list.length; i += 1) {
        addHighEdge(list[0].id, list[i].id, `Same MahaRERA (${rera})`);
      }
    }

    // 2. Suffix ID check (e.g. prj-cp-0270 vs prj-cp-0270-2)
    const baseGroups = new Map<string, ProjectRow[]>();
    for (const p of active) {
      if (!baseGroups.has(p.base_code)) baseGroups.set(p.base_code, []);
      baseGroups.get(p.base_code)!.push(p);
    }
    for (const [, list] of baseGroups) {
      if (list.length < 2) continue;
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          suffixPairs.push({
            a: list[i],
            b: list[j],
            reason: `ID suffix duplicate (${list[i].id} / ${list[j].id})`,
          });
        }
      }
    }

    // 3. Pairwise normalized name / alias / acronym check with HARD SAFETY EXCLUSIONS
    for (let i = 0; i < active.length; i += 1) {
      const a = active[i];
      const coreA = coreCache.get(a.id)!;
      if (coreA.tokens.length === 0) continue;

      for (let j = i + 1; j < active.length; j += 1) {
        const b = active[j];
        const coreB = coreCache.get(b.id)!;
        if (coreB.tokens.length === 0) continue;

        // Already grouped by MahaRERA? skip
        if (a.maharera && b.maharera && a.maharera === b.maharera) continue;

        // HARD EXCLUSION: Distinct phases / towers / wings / Free Zone / SEZ
        if (hasConflictingPhaseOrTower(a.official_name, b.official_name)) continue;

        // HARD EXCLUSION: Clearly different cities unless MahaRERA matches
        if (isDifferentCity(a.city, b.city)) continue;

        const sameLoc = isSameOrCompatibleLocality(a.location, b.location);
        const hasCombinedAmpersand = /\s[&/]\s|\band\b/i.test(a.official_name) !== /\s[&/]\s|\band\b/i.test(b.official_name);

        // Exact normalized core match
        if (coreA.coreText && coreA.coreText === coreB.coreText) {
          if (sameLoc) {
            if (hasCombinedAmpersand) {
              medPairs.push({ a, b, reason: 'Combined / ampersand name overlap', score: 0.9 });
            } else {
              addHighEdge(a.id, b.id, 'Exact normalized name');
            }
          } else {
            medPairs.push({
              a,
              b,
              reason: `Same name, different locality (${a.location || '?'} vs ${b.location || '?'})`,
              score: 0.78,
            });
          }
          continue;
        }

        // Alias match
        const aliasSetA = new Set(
          a.aliases.map((al) => normalizeProjectCoreTokens(al, a.location).coreText).filter(Boolean)
        );
        const aliasSetB = new Set(
          b.aliases.map((al) => normalizeProjectCoreTokens(al, b.location).coreText).filter(Boolean)
        );
        if (aliasSetA.has(coreB.coreText) || aliasSetB.has(coreA.coreText)) {
          if (sameLoc) {
            addHighEdge(a.id, b.id, 'Exact alias match');
          } else {
            medPairs.push({ a, b, reason: 'Alias match, different locality', score: 0.75 });
          }
          continue;
        }

        // Acronym match (only when same locality and initials length >= 3)
        const acronymMatch =
          (coreA.acronyms.length > 0 && coreA.acronyms.includes(coreB.acronymFromCore) && coreB.acronymFromCore.length >= 3) ||
          (coreB.acronyms.length > 0 && coreB.acronyms.includes(coreA.acronymFromCore) && coreA.acronymFromCore.length >= 3) ||
          (coreA.tokens.length === 1 && coreA.tokens[0].length >= 3 && coreA.tokens[0] === coreB.acronymFromCore) ||
          (coreB.tokens.length === 1 && coreB.tokens[0].length >= 3 && coreB.tokens[0] === coreA.acronymFromCore);
        if (acronymMatch && sameLoc) {
          addHighEdge(a.id, b.id, 'Acronym match');
          continue;
        }

        if (!sameLoc) continue;

        const jaccard = tokenJaccard(coreA.tokens, coreB.tokens);
        const smaller = Math.min(coreA.tokens.length, coreB.tokens.length);
        const overlap = coreA.tokens.filter((t) => coreB.tokens.includes(t)).length;
        const containment = smaller > 0 ? overlap / smaller : 0;

        if (
          jaccard >= 0.75 &&
          !hasCombinedAmpersand &&
          coreA.tokens.length >= 2 &&
          coreB.tokens.length >= 2
        ) {
          // If one has a distinct trailing numeric identifier (like "42" vs "43"), keep in Group B
          const numsA = coreA.tokens.filter((t) => /^\d+$/.test(t)).join(',');
          const numsB = coreB.tokens.filter((t) => /^\d+$/.test(t)).join(',');
          if (numsA !== numsB) {
            medPairs.push({ a, b, reason: `High overlap but different numbers (${jaccard.toFixed(2)})`, score: jaccard });
          } else {
            addHighEdge(a.id, b.id, `High token overlap (${jaccard.toFixed(2)})`);
          }
        } else if (
          jaccard >= 0.55 ||
          (smaller >= 2 && containment === 1 && Math.abs(coreA.tokens.length - coreB.tokens.length) <= 2)
        ) {
          medPairs.push({
            a,
            b,
            reason: hasCombinedAmpersand
              ? 'Combined / multi-building name overlap'
              : `Partial name overlap (jaccard=${jaccard.toFixed(2)}, contain=${containment.toFixed(2)})`,
            score: Math.max(jaccard, containment * 0.7),
          });
        }
      }
    }

    // Build Group A clusters
    const highClustersMap = new Map<string, ProjectRow[]>();
    for (const p of active) {
      const root = highUf.find(p.id);
      if (!highClustersMap.has(root)) highClustersMap.set(root, []);
      highClustersMap.get(root)!.push(p);
    }

    const groupA: Array<{
      master: ProjectRow;
      duplicates: ProjectRow[];
      reasons: string[];
    }> = [];
    const groupedAIds = new Set<string>();

    for (const [, members] of highClustersMap) {
      if (members.length < 2) continue;
      // Double-check if MahaRERA doesn't match and there's a phase conflict inside cluster
      const sorted = [...members].sort((x, y) => scoreMaster(y) - scoreMaster(x));
      const master = sorted[0];
      const duplicates = sorted.slice(1);
      const reasonsSet = new Set<string>();
      for (const [k, rs] of highReasons) {
        const [x, y] = k.split('::');
        if (members.some((m) => m.id === x) && members.some((m) => m.id === y)) {
          for (const r of rs) reasonsSet.add(r);
        }
      }
      groupA.push({ master, duplicates, reasons: Array.from(reasonsSet) });
      for (const m of members) groupedAIds.add(m.id);
    }

    // Deduplicate Group B (exclude pairs already merged into same Group A cluster)
    const seenB = new Set<string>();
    const groupB: Array<{ a: ProjectRow; b: ProjectRow; reason: string; score: number }> = [];
    for (const pair of medPairs.sort((x, y) => y.score - x.score)) {
      const key = [pair.a.id, pair.b.id].sort().join('::');
      if (seenB.has(key)) continue;
      if (highUf.find(pair.a.id) === highUf.find(pair.b.id)) continue;
      seenB.add(key);
      groupB.push(pair);
    }

    // Group C — Non-project / micro-location entries
    const groupC: Array<{ project: ProjectRow; reason: string }> = [];
    for (const p of active) {
      const check = isNonProjectEntry(p.official_name);
      if (check.flag) groupC.push({ project: p, reason: check.reason });
    }

    // Print summary report
    console.log('=== AUDIT SUMMARY ===');
    console.log(`Total tlc_projects rows: ${projects.length}`);
    console.log(`Active (non-archived/withdrawn/unmerged): ${active.length}`);
    console.log(`Archived/Withdrawn: ${projects.length - active.length}`);
    console.log(`tlc_leads table: NOT FOUND (tlc_enquiries rows: ${totalEnq})`);
    console.log(`ID suffix pairs (-2 etc.): ${suffixPairs.length}`);
    console.log(`Group A clusters (High-Confidence): ${groupA.length} (${groupA.reduce((acc, c) => acc + c.duplicates.length, 0)} duplicate rows)`);
    console.log(`Group B pairs (Needs Confirmation): ${groupB.length}`);
    console.log(`Group C rows (Non-Project / Micro-Location): ${groupC.length}`);

    if (suffixPairs.length > 0) {
      console.log('\n=== ID SUFFIX PAIRS ===');
      for (const sp of suffixPairs) {
        console.log(`- ${sp.a.id} ("${sp.a.official_name}", ${sp.a.location}, links=${sp.a.total_links}) <-> ${sp.b.id} ("${sp.b.official_name}", ${sp.b.location}, links=${sp.b.total_links})`);
      }
    }

    console.log('\n=== GROUP A — HIGH-CONFIDENCE DUPLICATES ===');
    console.log('| # | Master (Keep) | Duplicate(s) to Merge | Locality | MahaRERA | Links (Props/Media/Broch/Enq) | Match Reason |');
    console.log('|---|---|---|---|---|---|---|');
    groupA.forEach((c, idx) => {
      const mLabel = `**${formatProjectCodeLabel(c.master.id)}** (\`${c.master.id}\`) ${c.master.official_name}`;
      const dLabel = c.duplicates
        .map((d) => `${formatProjectCodeLabel(d.id)} (\`${d.id}\`) ${d.official_name} [${d.props_count}/${d.media_count}/${d.brochure_count}/${d.enq_count}]`)
        .join('<br>');
      console.log(
        `| ${idx + 1} | ${mLabel} | ${dLabel} | ${c.master.location || '-'} | ${c.master.maharera || '-'} | ${c.master.props_count}/${c.master.media_count}/${c.master.brochure_count}/${c.master.enq_count} | ${c.reasons.join('; ')} |`
      );
    });

    console.log('\n=== GROUP B — NEEDS CONFIRMATION ===');
    console.log('| # | Project 1 | Project 2 | Localities | MahaRERA | Links (P1 vs P2) | Reason |');
    console.log('|---|---|---|---|---|---|---|');
    groupB.slice(0, 60).forEach((p, idx) => {
      console.log(
        `| ${idx + 1} | **${formatProjectCodeLabel(p.a.id)}** (\`${p.a.id}\`) ${p.a.official_name} | **${formatProjectCodeLabel(p.b.id)}** (\`${p.b.id}\`) ${p.b.official_name} | ${p.a.location || '-'} vs ${p.b.location || '-'} | ${p.a.maharera || '-'} / ${p.b.maharera || '-'} | ${p.a.props_count}/${p.a.media_count}/${p.a.brochure_count} vs ${p.b.props_count}/${p.b.media_count}/${p.b.brochure_count} | ${p.reason} |`
      );
    });
    if (groupB.length > 60) console.log(`... (${groupB.length - 60} more pairs omitted from stdout, saved in JSON snapshot)`);

    console.log('\n=== GROUP C — NON-PROJECT / MICRO-LOCATION ENTRIES ===');
    console.log('| # | Code | ID | Name | Locality | Links (Props/Media/Broch/Enq) | Flag Reason |');
    console.log('|---|---|---|---|---|---|---|');
    groupC.forEach((c, idx) => {
      const p = c.project;
      console.log(
        `| ${idx + 1} | ${formatProjectCodeLabel(p.id)} | \`${p.id}\` | ${p.official_name} | ${p.location || '-'} | ${p.props_count}/${p.media_count}/${p.brochure_count}/${p.enq_count} | ${c.reason} |`
      );
    });

    // Save full JSON snapshot to scratch artifact directory (read-only output)
    const outPath =
      '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/8c51c1a1-f6ec-4ea3-8312-c3e3e97f308e/scratch/duplicate-audit-phase1.json';
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          summary: {
            totalRows: projects.length,
            activeRows: active.length,
            archivedOrWithdrawnRows: projects.length - active.length,
            tlcLeadsExists: false,
            tlcEnquiriesRows: totalEnq,
            suffixPairsCount: suffixPairs.length,
            groupAClusters: groupA.length,
            groupADuplicateRows: groupA.reduce((acc, c) => acc + c.duplicates.length, 0),
            groupBPairs: groupB.length,
            groupCRows: groupC.length,
          },
          suffixPairs,
          groupA,
          groupB,
          groupC,
        },
        null,
        2
      )
    );
    console.log(`\nSaved full read-only snapshot to ${outPath}`);

    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('AUDIT FAILED:', err.message);
  process.exit(1);
});
