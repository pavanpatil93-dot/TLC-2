import fs from 'node:fs';
import pg from 'pg';

const { Client } = pg;

interface AuditProject {
  id: string;
  official_name: string;
  location: string | null;
}

interface AuditSnapshot {
  groupA: Array<{
    master: AuditProject;
    duplicates: AuditProject[];
    reasons: string[];
  }>;
  groupC: Array<{
    project: AuditProject;
    reason: string;
  }>;
}

// Explicit safety exclusions requested by user
const EXCLUDED_IDS = new Set([
  'prj-cp-0036', // Kohinoor Business Tower Baner
  'prj-cp-0204', // KBT (ambiguous)
  'prj-cp-0204-2', // Kohinoor Business Tower (ambiguous)
  'prj-cp-0225', // Kohinoor business tower Mundhwa
  'prj-cp-0278', // Kohinoor Business Tower (KBT) Koregaon Park
  'prj-cp-0400', // Zen Square
  'prj-cp-0400-2', // hq 1
  'prj-cp-0303-2', // Majestique Vista (distinct from Majestique Tower)
]);

// Matching -2 suffix pairs not already inside Group A
const EXTRA_SUFFIX_MERGES: Array<{ duplicateId: string; masterId: string; reason: string }> = [
  { duplicateId: 'prj-cp-0027-2', masterId: 'prj-cp-0027', reason: 'Matching -2 suffix (Cybercity)' },
  { duplicateId: 'prj-cp-0098-2', masterId: 'prj-cp-0098', reason: 'Matching -2 suffix (Aurora Towers)' },
  { duplicateId: 'prj-cp-0136-2', masterId: 'prj-cp-0136', reason: 'Matching -2 suffix (Atrium)' },
  { duplicateId: 'prj-cp-0152-2', masterId: 'prj-cp-0152', reason: 'Matching -2 suffix (Bizzbay)' },
  { duplicateId: 'prj-cp-0240-2', masterId: 'prj-cp-0234', reason: 'Matching -2 suffix (IBZ -> iLife Business Zone)' },
  { duplicateId: 'prj-cp-0293-2', masterId: 'prj-cp-0293', reason: 'Matching -2 suffix (Tower of Ascend)' },
  { duplicateId: 'prj-cp-0367-2', masterId: 'prj-cp-0367', reason: 'Matching -2 suffix (Panchshil Futura)' },
  // Explicit Group B approved merge: CP-0318 -> CP-0270 (CP-0270-2 does not exist in DB)
  { duplicateId: 'prj-cp-0318', masterId: 'prj-cp-0270', reason: 'Approved Group B merge (platinum capital -> Advani Platinum Capital)' },
];

const AUDIT_SNAPSHOT_PATH =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/8c51c1a1-f6ec-4ea3-8312-c3e3e97f308e/scratch/duplicate-audit-phase1.json';

function isPlaceholder(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const s = val.trim().toLowerCase();
  return (
    !s ||
    s === 'pune' ||
    s === 'tbd' ||
    s === 'n/a' ||
    s === 'na' ||
    s === 'none' ||
    s === 'on request' ||
    s === 'verification pending' ||
    s === 'verification_pending' ||
    s === 'exempt' ||
    s === 'location not specified' ||
    s === '0-0 sq.ft'
  );
}

async function main() {
  const execute = process.argv.includes('--execute');
  const snapshot: AuditSnapshot = JSON.parse(fs.readFileSync(AUDIT_SNAPSHOT_PATH, 'utf8'));

  // Build deduplicated merge map: duplicateId -> { masterId, reason }
  const mergeMap = new Map<string, { masterId: string; reason: string }>();

  for (const cluster of snapshot.groupA) {
    if (EXCLUDED_IDS.has(cluster.master.id)) continue;
    for (const dup of cluster.duplicates) {
      if (EXCLUDED_IDS.has(dup.id)) continue;
      if (dup.id === cluster.master.id) continue;
      mergeMap.set(dup.id, {
        masterId: cluster.master.id,
        reason: `Group A: ${cluster.reasons.join('; ')}`,
      });
    }
  }

  for (const extra of EXTRA_SUFFIX_MERGES) {
    if (EXCLUDED_IDS.has(extra.duplicateId) || EXCLUDED_IDS.has(extra.masterId)) continue;
    if (!mergeMap.has(extra.duplicateId)) {
      mergeMap.set(extra.duplicateId, { masterId: extra.masterId, reason: extra.reason });
    }
  }

  const archiveOnlyIds = snapshot.groupC.map((g) => g.project.id).filter((id) => !mergeMap.has(id));

  console.log(`MODE: ${execute ? 'EXECUTE (TRANSACTIONAL)' : 'DRY-RUN'}`);
  console.log(`Planned duplicate merges: ${mergeMap.size}`);
  console.log(`Planned Group C archives: ${archiveOnlyIds.length}`);

  const client = new Client({
    connectionString: process.env.TLC_DATABASE_POOLER_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  let propertiesRepointed = 0;
  let mediaRepointed = 0;
  let brochuresRepointed = 0;
  let enquiriesRepointed = 0;
  let mergedCount = 0;
  let archivedGroupCCount = 0;
  let missingSkipped = 0;

  try {
    await client.query(execute ? 'BEGIN' : 'BEGIN READ ONLY');

    const allInvolvedIds = Array.from(
      new Set([
        ...mergeMap.keys(),
        ...Array.from(mergeMap.values()).map((v) => v.masterId),
        ...archiveOnlyIds,
      ])
    );
    const bulkRes = await client.query(
      `SELECT id, official_name, location, city, complete_address, pincode, overview_description,
              building_grade, green_certification, oc_status, cc_status, fire_noc_status,
              loading_percent, floor_to_floor_height, indicative_lease_rate, indicative_sale_rate,
              payload, publication_state, merged_into_project_id
       FROM tlc_projects
       WHERE id = ANY($1::text[])`,
      [allInvolvedIds]
    );
    const rowById = new Map<string, any>(bulkRes.rows.map((r) => [r.id, r]));

    // Preload linked property/media/brochure counts in 3 fast queries
    const propsAll = await client.query(`
      SELECT id, payload->>'projectId' AS project_id, LOWER(TRIM(COALESCE(payload->>'projectName',''))) AS norm_name
      FROM tlc_properties
    `);
    const mediaAll = await client.query(`
      SELECT project_id, count(*)::int AS c FROM tlc_central_media WHERE project_id IS NOT NULL GROUP BY project_id
    `);
    const brochureAll = await client.query(`
      SELECT project_id, count(*)::int AS c FROM project_brochure_pages WHERE project_id IS NOT NULL GROUP BY project_id
    `);
    const enqAll = await client.query(`
      SELECT payload->>'projectId' AS project_id, count(*)::int AS c FROM tlc_enquiries WHERE COALESCE(payload->>'projectId','') <> '' GROUP BY payload->>'projectId'
    `);
    const mediaMap = new Map<string, number>(mediaAll.rows.map((r) => [r.project_id, r.c]));
    const brochureMap = new Map<string, number>(brochureAll.rows.map((r) => [r.project_id, r.c]));
    const enqMap = new Map<string, number>(enqAll.rows.map((r) => [r.project_id, r.c]));

    const claimedPropIds = new Set<string>();

    for (const [dupId, { masterId, reason }] of mergeMap.entries()) {
      const dupRow = rowById.get(dupId);
      const masterRow = rowById.get(masterId);
      if (!dupRow || !masterRow) {
        console.log(`  [SKIP] missing row for ${dupId} -> ${masterId}`);
        missingSkipped += 1;
        continue;
      }
      if (dupRow.publication_state === 'Archived' && dupRow.merged_into_project_id === masterId) {
        console.log(`  [SKIP] already merged ${dupId} -> ${masterId}`);
        continue;
      }

      const dupPayload = (dupRow.payload || {}) as Record<string, unknown>;
      const masterPayload = (masterRow.payload || {}) as Record<string, unknown>;
      const existingAliases = new Set<string>(
        Array.isArray(masterPayload.aliases)
          ? masterPayload.aliases.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          : []
      );
      if (dupRow.official_name && dupRow.official_name.trim() !== masterRow.official_name?.trim()) {
        existingAliases.add(dupRow.official_name.trim());
      }
      if (typeof dupPayload.alternateName === 'string' && dupPayload.alternateName.trim()) {
        existingAliases.add(dupPayload.alternateName.trim());
      }
      if (Array.isArray(dupPayload.aliases)) {
        for (const a of dupPayload.aliases) {
          if (typeof a === 'string' && a.trim()) existingAliases.add(a.trim());
        }
      }

      const nextPayload: Record<string, unknown> = {
        ...masterPayload,
        aliases: Array.from(existingAliases),
      };
      if (isPlaceholder(nextPayload.reraNumber) && !isPlaceholder(dupPayload.reraNumber)) {
        nextPayload.reraNumber = dupPayload.reraNumber;
      }
      if (isPlaceholder(nextPayload.developerName) && !isPlaceholder(dupPayload.developerName)) {
        nextPayload.developerName = dupPayload.developerName;
      }
      if (isPlaceholder(nextPayload.areaRange) && !isPlaceholder(dupPayload.areaRange)) {
        nextPayload.areaRange = dupPayload.areaRange;
      }
      if (isPlaceholder(nextPayload.priceRange) && !isPlaceholder(dupPayload.priceRange)) {
        nextPayload.priceRange = dupPayload.priceRange;
      }
      masterRow.payload = nextPayload;

      if (isPlaceholder(masterRow.location) && !isPlaceholder(dupRow.location)) {
        masterRow.location = dupRow.location;
      }
      if (isPlaceholder(masterRow.city) && !isPlaceholder(dupRow.city)) {
        masterRow.city = dupRow.city;
      }

      const dupNormName = String(dupRow.official_name || '').trim().toLowerCase();
      const matchedPropIds = propsAll.rows
        .filter(
          (p) =>
            !claimedPropIds.has(p.id) &&
            (p.project_id === dupId || (!p.project_id && dupNormName && p.norm_name === dupNormName))
        )
        .map((p) => p.id);
      for (const pid of matchedPropIds) claimedPropIds.add(pid);

      const propHits = matchedPropIds.length;
      const mediaHits = mediaMap.get(dupId) || 0;
      const brochureHits = brochureMap.get(dupId) || 0;
      const enqHits = enqMap.get(dupId) || 0;

      propertiesRepointed += propHits;
      mediaRepointed += mediaHits;
      brochuresRepointed += brochureHits;
      enquiriesRepointed += enqHits;

      if (execute) {
        if (propHits > 0) {
          await client.query(
            `UPDATE tlc_properties
             SET payload = jsonb_set(
               jsonb_set(payload, '{projectId}', to_jsonb($2::text), true),
               '{projectName}', to_jsonb($3::text), true
             ),
             updated_at = now()
             WHERE id = ANY($1::text[])`,
            [matchedPropIds, masterId, masterRow.official_name]
          );
        }
        if (mediaHits > 0) {
          await client.query(
            `UPDATE tlc_central_media
             SET project_id = $2,
                 payload = CASE
                   WHEN payload IS NOT NULL THEN jsonb_set(payload, '{projectId}', to_jsonb($2::text), true)
                   ELSE payload
                 END,
                 updated_at = now()
             WHERE project_id = $1`,
            [dupId, masterId]
          );
        }
        if (brochureHits > 0) {
          await client.query(
            `UPDATE project_brochure_pages SET project_id = $2, updated_at = now() WHERE project_id = $1`,
            [dupId, masterId]
          );
        }
        if (enqHits > 0) {
          await client.query(
            `UPDATE tlc_enquiries
             SET payload = jsonb_set(payload, '{projectId}', to_jsonb($2::text), true)
             WHERE payload->>'projectId' = $1`,
            [dupId, masterId]
          );
        }
        await client.query(
          `UPDATE tlc_projects
           SET location = $2,
               city = $3,
               payload = $4::jsonb,
               updated_at = now()
           WHERE id = $1`,
          [masterId, masterRow.location, masterRow.city, JSON.stringify(masterRow.payload)]
        );
        await client.query(
          `UPDATE tlc_projects
           SET publication_state = 'Archived',
               merged_into_project_id = $2,
               archive_reason = $3,
               archived_at = now(),
               archived_by = 'tlc-duplicate-audit-phase2',
               updated_at = now()
           WHERE id = $1`,
          [dupId, masterId, `Merged into ${masterId} (${reason})`.slice(0, 240)]
        );
      }

      mergedCount += 1;
      if (propHits > 0 || mediaHits > 0 || brochureHits > 0) {
        console.log(
          `  [MERGE] ${dupId} -> ${masterId} | props=${propHits} media=${mediaHits} brochures=${brochureHits} enq=${enqHits}`
        );
      }
    }

    for (const id of archiveOnlyIds) {
      const row = rowById.get(id);
      if (!row || row.publication_state === 'Archived') continue;
      if (execute) {
        await client.query(
          `UPDATE tlc_projects
           SET publication_state = 'Archived',
               archive_reason = 'Non-project / micro-location entry archived in Phase 2 audit',
               archived_at = now(),
               archived_by = 'tlc-duplicate-audit-phase2',
               updated_at = now()
           WHERE id = $1`,
          [id]
        );
      }
      archivedGroupCCount += 1;
      console.log(`  [ARCHIVE-C] ${id} ("${row.official_name}")`);
    }

    // Also link existing properties on masterRow prj-cp-0270 if missing projectId
    if (execute) {
      await client.query(
        `UPDATE tlc_properties
         SET payload = jsonb_set(payload, '{projectId}', to_jsonb('prj-cp-0270'::text), true),
             updated_at = now()
         WHERE COALESCE(payload->>'projectId','') = ''
           AND LOWER(TRIM(COALESCE(payload->>'projectName',''))) = LOWER('Advani Platinum Capital')`
      );
    }

    await client.query(execute ? 'COMMIT' : 'ROLLBACK');

    console.log('\n=== PHASE 2 RESULT ===');
    console.log(JSON.stringify({
      mode: execute ? 'COMMITTED' : 'DRY_RUN_ROLLED_BACK',
      mergedDuplicates: mergedCount,
      missingSkipped,
      archivedGroupC: archivedGroupCCount,
      propertiesRepointed,
      mediaRepointed,
      brochuresRepointed,
      enquiriesRepointed,
    }, null, 2));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('PHASE 2 MERGE FAILED:', err.message);
  process.exit(1);
});
