import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const BACKUP_DIR = path.resolve(process.cwd(), 'backups', 'pre-reset');
const JSON_PATH = path.join(BACKUP_DIR, 'all_properties_full.json');
const CSV_PATH = path.join(BACKUP_DIR, 'all_properties_full.csv');

const CONFIRM_WIPE = process.argv.includes('--confirm-wipe');

const PROTECTED_TABLES = [
  'tlc_projects',
  'tlc_broker_profiles',
  'tlc_developers',
  'tlc_user_profiles',
  'tlc_central_media',
] as const;

function resolveConnectionString(): { url: string; source: string } {
  const candidates: Array<[string, string | undefined]> = [
    ['DATABASE_URL', process.env.DATABASE_URL],
    ['TLC_DATABASE_URL', process.env.TLC_DATABASE_URL],
    ['TLC_DATABASE_POOLER_URL', process.env.TLC_DATABASE_POOLER_URL],
  ];
  for (const [source, value] of candidates) {
    if (value && value.trim()) {
      return { url: value.trim(), source };
    }
  }
  throw new Error(
    'No database connection URL found. Set DATABASE_URL, TLC_DATABASE_URL, or TLC_DATABASE_POOLER_URL.'
  );
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str: string;
  if (value instanceof Date) {
    str = value.toISOString();
  } else if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function flattenPropertyRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'payload') continue;
    out[`col_${key}`] = value;
  }
  const payload =
    row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : null;
  if (payload) {
    for (const [key, value] of Object.entries(payload)) {
      out[key] = value;
    }
  }
  return out;
}

function buildCsv(rows: Record<string, unknown>[]): string {
  const flattened = rows.map(flattenPropertyRow);
  const headerSet = new Set<string>();
  for (const row of flattened) {
    for (const key of Object.keys(row)) {
      headerSet.add(key);
    }
  }
  const headers = [...headerSet];
  if (headers.length === 0) {
    return 'id,property_code,project_name,location\n';
  }
  const lines = [headers.map(csvCell).join(',')];
  for (const row of flattened) {
    lines.push(headers.map((h) => csvCell(row[h])).join(','));
  }
  return lines.join('\n') + '\n';
}

async function tableExists(pool: Pool, tableName: string): Promise<boolean> {
  const res = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass($1) AS exists`,
    [`public.${tableName}`]
  );
  return Boolean(res.rows[0]?.exists);
}

async function countTable(pool: Pool, tableName: string): Promise<number | null> {
  if (!(await tableExists(pool, tableName))) return null;
  const res = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM public."${tableName}"`
  );
  return Number(res.rows[0]?.count ?? 0);
}

async function main(): Promise<void> {
  const { url, source } = resolveConnectionString();
  const isLocal = /localhost|127\.0\.0\.1/i.test(url);
  const pool = new Pool({
    connectionString: url,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
    query_timeout: 60_000,
  });

  try {
    console.log(`[backup-and-wipe] Connecting using ${source} (confirmWipe=${CONFIRM_WIPE})...`);

    const hasProperties = await tableExists(pool, 'tlc_properties');
    if (!hasProperties) {
      throw new Error('Table public.tlc_properties does not exist in target database.');
    }

    const hasReverification = await tableExists(pool, 'tlc_reverification_requests');
    const hasWaIntake = await tableExists(pool, 'whatsapp_intake_queue');

    // Collect pre-wipe counts for protected tables
    const protectedBefore: Record<string, number | null> = {};
    for (const table of PROTECTED_TABLES) {
      protectedBefore[table] = await countTable(pool, table);
    }

    // Export ALL rows from properties and related draft/intake tables
    const propsRes = await pool.query<Record<string, unknown>>(
      `SELECT * FROM public.tlc_properties ORDER BY id`
    );
    const properties = propsRes.rows;

    const reverificationRequests = hasReverification
      ? (await pool.query<Record<string, unknown>>(`SELECT * FROM public.tlc_reverification_requests`)).rows
      : [];

    const whatsappIntakeQueue = hasWaIntake
      ? (await pool.query<Record<string, unknown>>(`SELECT * FROM public.whatsapp_intake_queue`)).rows
      : [];

    const staleWaDraftCount = whatsappIntakeQueue.filter((row) => {
      const status = String(row.status ?? '').toLowerCase();
      return status !== 'published';
    }).length;

    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const backupPayload = {
      exportedAt: new Date().toISOString(),
      connectionSource: source,
      counts: {
        properties: properties.length,
        reverificationRequests: reverificationRequests.length,
        whatsappIntakeQueue: whatsappIntakeQueue.length,
        staleWhatsappDrafts: staleWaDraftCount,
        protectedTables: protectedBefore,
      },
      properties,
      reverificationRequests,
      whatsappIntakeQueue,
    };

    fs.writeFileSync(JSON_PATH, JSON.stringify(backupPayload, null, 2), 'utf8');
    fs.writeFileSync(CSV_PATH, buildCsv(properties), 'utf8');

    // Verify backup files exist, are non-empty, and match exported counts
    const jsonStat = fs.statSync(JSON_PATH);
    const csvStat = fs.statSync(CSV_PATH);
    if (jsonStat.size <= 0 || csvStat.size <= 0) {
      throw new Error('Backup verification failed: one or more backup files are empty.');
    }
    const parsedCheck = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8')) as {
      properties?: unknown[];
    };
    if (!Array.isArray(parsedCheck.properties) || parsedCheck.properties.length !== properties.length) {
      throw new Error('Backup verification failed: JSON property row count mismatch.');
    }

    console.log('[backup-and-wipe] Backup verified successfully:');
    console.log(`  - JSON: ${JSON_PATH} (${jsonStat.size} bytes)`);
    console.log(`  - CSV : ${CSV_PATH} (${csvStat.size} bytes)`);
    console.log(`  - properties exported            : ${properties.length}`);
    console.log(`  - reverification_requests backup : ${reverificationRequests.length}`);
    console.log(`  - whatsapp_intake_queue backup   : ${whatsappIntakeQueue.length} (${staleWaDraftCount} non-published drafts)`);
    console.log('[backup-and-wipe] Protected table counts (before):');
    for (const [table, count] of Object.entries(protectedBefore)) {
      console.log(`  - ${table}: ${count === null ? '(table not present)' : count}`);
    }

    if (!CONFIRM_WIPE) {
      console.log(
        '\n[backup-and-wipe] Backup-only mode complete. No records were deleted.\n' +
          'Re-run with --confirm-wipe after inspecting the backup to wipe ONLY properties and stale intake drafts.'
      );
      return;
    }

    // Perform properties-only wipe inside a single transaction
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (hasReverification) {
        const delRev = await client.query(`DELETE FROM public.tlc_reverification_requests`);
        console.log(`[backup-and-wipe] Deleted ${delRev.rowCount ?? 0} rows from tlc_reverification_requests.`);
      }
      if (hasWaIntake) {
        const delWa = await client.query(
          `DELETE FROM public.whatsapp_intake_queue WHERE LOWER(COALESCE(status, '')) <> 'published'`
        );
        console.log(`[backup-and-wipe] Deleted ${delWa.rowCount ?? 0} non-published draft rows from whatsapp_intake_queue.`);
      }
      const delProps = await client.query(`DELETE FROM public.tlc_properties`);
      console.log(`[backup-and-wipe] Deleted ${delProps.rowCount ?? 0} rows from tlc_properties.`);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Print final verification counts
    const propertiesAfter = await countTable(pool, 'tlc_properties');
    const projectsAfter = await countTable(pool, 'tlc_projects');
    const brokersAfter = await countTable(pool, 'tlc_broker_profiles');
    const developersAfter = await countTable(pool, 'tlc_developers');
    const usersAfter = await countTable(pool, 'tlc_user_profiles');
    const mediaAfter = await countTable(pool, 'tlc_central_media');

    console.log('\n[backup-and-wipe] Final verification counts:');
    console.log(`  properties: ${propertiesAfter}`);
    console.log(`  projects: ${projectsAfter ?? 'N/A'} (unchanged: ${projectsAfter === protectedBefore.tlc_projects})`);
    console.log(`  brokers: ${brokersAfter ?? 'N/A'} (unchanged: ${brokersAfter === protectedBefore.tlc_broker_profiles})`);
    console.log(`  developers: ${developersAfter ?? 'N/A'} (unchanged: ${developersAfter === protectedBefore.tlc_developers})`);
    console.log(`  user_profiles: ${usersAfter ?? 'N/A'} (unchanged: ${usersAfter === protectedBefore.tlc_user_profiles})`);
    console.log(`  central_media: ${mediaAfter ?? 'N/A'} (unchanged: ${mediaAfter === protectedBefore.tlc_central_media})`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[backup-and-wipe] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
