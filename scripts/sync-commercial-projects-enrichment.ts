import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { AUTHORIZED_MASTER_SHEET_ID } from '../server/config.js';
import { normalizePuneLocality, slugifyLocality } from '../src/utils/marketPulse.js';

const { Pool } = pg;

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SheetCommercialProjectRow {
  id: string;
  officialName?: string;
  locality?: string;
  developerName?: string;
  reraNumber?: string;
  possessionStatus?: string;
  possessionDate?: string;
  assetTypes?: string[];
  highlights?: string[];
  loadingPct?: string;
  overviewDescription?: string;
  address?: string;
  coverImageUrl?: string;
  galleryImages?: string[];
  brochureUrl?: string;
  hasPrivatePdf?: boolean;
  mergedInto?: string;
  archived?: boolean;
  archiveReason?: string;
}

export interface ExistingDbProjectRow {
  id: string;
  official_name: string | null;
  location: string | null;
  publication_state: string | null;
  archive_reason: string | null;
  canonical_slug: string | null;
  merged_into_project_id: string | null;
  payload: Record<string, unknown>;
}

export interface ProjectSyncPlanAction {
  kind: 'update' | 'insert' | 'archive_merge' | 'skip';
  id: string;
  reason?: string;
  mergedInto?: string;
  nextOfficialName?: string;
  nextLocation?: string;
  nextCanonicalSlug?: string;
  nextPublicationState?: string;
  nextArchiveReason?: string | null;
  nextPayload?: Record<string, unknown>;
  changedFields?: string[];
}

export interface ProjectSyncSummary {
  totalSheetRows: number;
  matchedAndUpdated: number;
  newInserted: number;
  duplicatesArchived: number;
  skippedUnchanged: number;
  warnings: string[];
  actions: ProjectSyncPlanAction[];
}

const PROTECTED_MEDIA_KEYS = [
  'coverImageUrl',
  'cover_image_url',
  'galleryImages',
  'gallery_images',
  'brochureUrl',
  'brochure_url',
  'hasPrivatePdf',
  'has_private_pdf',
  'media',
  'photos',
] as const;

function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map(cleanText).filter(Boolean);
  }
  const text = cleanText(raw);
  if (!text) return [];
  return text
    .split(/[,;|]+/)
    .map(cleanText)
    .filter(Boolean);
}

function parseBool(raw: unknown): boolean {
  const value = cleanText(raw).toLowerCase();
  return value === 'true' || value === 'yes' || value === '1' || value === 'y' || value === 'archived';
}

export function buildProjectCanonicalSlug(officialName: string, locality?: string): string {
  const namePart = slugifyLocality(officialName);
  const locPart = locality ? slugifyLocality(locality) : '';
  if (!namePart) return locPart || 'commercial-project';
  if (!locPart || namePart.endsWith(`-${locPart}`) || namePart === locPart) {
    return namePart;
  }
  return `${namePart}-${locPart}`;
}

export function isCommercialProjectTabTitle(title: string): boolean {
  const l = title.toLowerCase();
  if (l.includes('resi') || l.includes('crm') || l.includes('broker') || l.includes('calling')) {
    return false;
  }
  return l.includes('commercial') && l.includes('project');
}

function buildHeaderIndex(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    const key = cleanText(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (key && !map.has(key)) map.set(key, idx);
  });
  return map;
}

function pickCell(row: string[], headers: Map<string, number>, aliases: string[]): string {
  for (const alias of aliases) {
    const idx = headers.get(alias);
    if (idx !== undefined && row[idx] !== undefined) {
      const val = cleanText(row[idx]);
      if (val) return val;
    }
  }
  return '';
}

export function parseCommercialProjectSheetRows(rows: string[][]): SheetCommercialProjectRow[] {
  if (rows.length < 2) return [];
  const headers = buildHeaderIndex(rows[0]);
  const out: SheetCommercialProjectRow[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !cleanText(c))) continue;

    const id = pickCell(row, headers, ['id', 'project id', 'cp id', 'code', 'project code']).toUpperCase();
    if (!id) continue;

    const mergedInto = pickCell(row, headers, [
      'merged into',
      'merged into project id',
      'canonical project id',
      'duplicate of',
    ]).toUpperCase();

    const statusRaw = pickCell(row, headers, ['status', 'active status', 'project status', 'publication state']).toLowerCase();
    const archivedFlag = pickCell(row, headers, ['archived', 'is archived']);
    const archived = parseBool(archivedFlag) || Boolean(mergedInto) || /archived|merged|duplicate|removed/.test(statusRaw);

    const localityRaw = pickCell(row, headers, ['locality', 'micro market', 'micromarket', 'location', 'area']);
    const locality = localityRaw ? normalizePuneLocality(localityRaw) : '';

    const coverImageUrl = pickCell(row, headers, ['cover image url', 'cover url', 'cover photo', 'hero image']);
    const galleryImages = splitList(pickCell(row, headers, ['gallery images', 'gallery urls', 'photos']));
    const brochureUrl = pickCell(row, headers, ['brochure url', 'brochure pdf', 'brochure']);
    const hasPrivatePdfRaw = pickCell(row, headers, ['has private pdf', 'private pdf']);

    out.push({
      id,
      officialName: pickCell(row, headers, ['official name', 'project name', 'project', 'building name', 'name']) || undefined,
      locality: locality || undefined,
      developerName: pickCell(row, headers, ['developer name', 'developer', 'builder', 'builder name']) || undefined,
      reraNumber: pickCell(row, headers, ['rera number', 'maharera', 'maharera number', 'rera']) || undefined,
      possessionStatus: pickCell(row, headers, ['possession status', 'construction status', 'completion status']) || undefined,
      possessionDate: pickCell(row, headers, ['possession date', 'completion date']) || undefined,
      assetTypes: splitList(pickCell(row, headers, ['asset types', 'asset type', 'property types', 'subcategory'])),
      highlights: splitList(pickCell(row, headers, ['highlights', 'key highlights', 'amenities'])),
      loadingPct: pickCell(row, headers, ['loading', 'loading pct', 'loading percent']) || undefined,
      overviewDescription: pickCell(row, headers, ['overview', 'overview description', 'description']) || undefined,
      address: pickCell(row, headers, ['address', 'full address']) || undefined,
      coverImageUrl: coverImageUrl || undefined,
      galleryImages: galleryImages.length ? galleryImages : undefined,
      brochureUrl: brochureUrl || undefined,
      hasPrivatePdf: hasPrivatePdfRaw ? parseBool(hasPrivatePdfRaw) : undefined,
      mergedInto: mergedInto || undefined,
      archived,
      archiveReason: pickCell(row, headers, ['archive reason', 'merge reason', 'notes']) || undefined,
    });
  }

  return out;
}

function isNonEmptyValue(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === 'boolean') return true;
  if (typeof val === 'number') return Number.isFinite(val);
  return true;
}

/**
 * Pure planner that computes exact update/insert/archive_merge/skip actions without touching the DB.
 * - Never overwrites existing non-empty media/brochure fields with blank values from the sheet.
 * - Never breaks existing canonical slugs.
 * - Never hard-deletes duplicate projects; marks publication_state='archived' and records merged_into_project_id.
 */
export function buildCommercialProjectSyncPlan(
  sheetRows: readonly SheetCommercialProjectRow[],
  existingProjects: readonly ExistingDbProjectRow[]
): ProjectSyncSummary {
  const byId = new Map<string, ExistingDbProjectRow>();
  for (const row of existingProjects) {
    byId.set(row.id.toUpperCase(), row);
  }

  const actions: ProjectSyncPlanAction[] = [];
  const warnings: string[] = [];
  let matchedAndUpdated = 0;
  let newInserted = 0;
  let duplicatesArchived = 0;
  let skippedUnchanged = 0;

  for (const sheet of sheetRows) {
    const id = cleanText(sheet.id).toUpperCase();
    if (!id) {
      warnings.push('Skipped row with empty project id.');
      continue;
    }

    const existing = byId.get(id);
    const normalizedLocality = sheet.locality ? normalizePuneLocality(sheet.locality) : undefined;

    if (sheet.archived || sheet.mergedInto) {
      const targetId = sheet.mergedInto ? cleanText(sheet.mergedInto).toUpperCase() : undefined;
      if (targetId && targetId === id) {
        warnings.push(`Row ${id} lists merged_into pointing to itself; skipping merge.`);
        skippedUnchanged += 1;
        actions.push({ kind: 'skip', id, reason: 'self_merge' });
        continue;
      }
      if (!existing) {
        warnings.push(`Archived/merged row ${id} does not exist in tlc_projects; skipping.`);
        skippedUnchanged += 1;
        actions.push({ kind: 'skip', id, reason: 'missing_archive_target' });
        continue;
      }
      if (targetId && !byId.has(targetId) && !sheetRows.some((r) => r.id.toUpperCase() === targetId)) {
        warnings.push(`Row ${id} references unknown merge target ${targetId}; skipping property re-point.`);
        skippedUnchanged += 1;
        actions.push({ kind: 'skip', id, reason: 'unknown_merge_target' });
        continue;
      }

      const alreadyArchived =
        String(existing.publication_state || '').toLowerCase() === 'archived' &&
        (!targetId || String(existing.merged_into_project_id || '').toUpperCase() === targetId);
      if (alreadyArchived) {
        skippedUnchanged += 1;
        actions.push({ kind: 'skip', id, reason: 'already_archived' });
        continue;
      }

      const archiveReason =
        sheet.archiveReason ||
        (targetId ? `Merged into ${targetId} via Commercial Projects Master Sheet sync` : 'Archived via Commercial Projects Master Sheet sync');
      const nextPayload: Record<string, unknown> = {
        ...existing.payload,
        publicationState: 'archived',
        archiveReason,
        ...(targetId ? { mergedIntoProjectId: targetId } : {}),
      };
      duplicatesArchived += 1;
      actions.push({
        kind: 'archive_merge',
        id,
        mergedInto: targetId,
        nextPublicationState: 'archived',
        nextArchiveReason: archiveReason,
        nextPayload,
      });
      continue;
    }

    if (!existing) {
      if (!sheet.officialName) {
        warnings.push(`New project row ${id} is missing official_name; skipping insert.`);
        skippedUnchanged += 1;
        actions.push({ kind: 'skip', id, reason: 'missing_official_name' });
        continue;
      }
      const canonicalSlug = buildProjectCanonicalSlug(sheet.officialName, normalizedLocality);
      const nextPayload: Record<string, unknown> = {
        id,
        officialName: sheet.officialName,
        locality: normalizedLocality || 'Pune',
        division: 'Commercial',
        category: 'Commercial',
        canonicalSlug,
        ...(sheet.developerName ? { developerName: sheet.developerName } : {}),
        ...(sheet.reraNumber ? { reraNumber: sheet.reraNumber } : {}),
        ...(sheet.possessionStatus ? { constructionStatus: sheet.possessionStatus } : {}),
        ...(sheet.possessionDate ? { possessionDate: sheet.possessionDate } : {}),
        ...(sheet.assetTypes?.length ? { assetTypes: sheet.assetTypes } : {}),
        ...(sheet.highlights?.length ? { highlights: sheet.highlights } : {}),
        ...(sheet.loadingPct ? { loadingPct: sheet.loadingPct } : {}),
        ...(sheet.overviewDescription ? { overviewDescription: sheet.overviewDescription } : {}),
        ...(sheet.address ? { address: sheet.address } : {}),
        ...(sheet.coverImageUrl ? { coverImageUrl: sheet.coverImageUrl } : {}),
        ...(sheet.galleryImages?.length ? { galleryImages: sheet.galleryImages } : {}),
        ...(sheet.brochureUrl ? { brochureUrl: sheet.brochureUrl } : {}),
        ...(typeof sheet.hasPrivatePdf === 'boolean' ? { hasPrivatePdf: sheet.hasPrivatePdf } : {}),
      };
      newInserted += 1;
      actions.push({
        kind: 'insert',
        id,
        nextOfficialName: sheet.officialName,
        nextLocation: normalizedLocality || 'Pune',
        nextCanonicalSlug: canonicalSlug,
        nextPayload,
      });
      continue;
    }

    // Update existing row: preserve existing canonical_slug & all non-empty media/brochure fields
    const nextPayload: Record<string, unknown> = { ...(existing.payload || {}) };
    const changedFields: string[] = [];

    const setIfNonEmpty = (key: string, value: unknown) => {
      if (!isNonEmptyValue(value)) return;
      const prev = nextPayload[key];
      if (JSON.stringify(prev) !== JSON.stringify(value)) {
        nextPayload[key] = value;
        changedFields.push(key);
      }
    };

    const nextOfficialName = sheet.officialName || existing.official_name || '';
    const nextLocation = normalizedLocality || existing.location || '';
    const nextCanonicalSlug =
      existing.canonical_slug ||
      (typeof existing.payload?.canonicalSlug === 'string' && existing.payload.canonicalSlug.trim()
        ? existing.payload.canonicalSlug.trim()
        : buildProjectCanonicalSlug(nextOfficialName || id, nextLocation));

    if (sheet.officialName && sheet.officialName !== existing.official_name) {
      changedFields.push('official_name');
    }
    if (normalizedLocality && normalizedLocality !== existing.location) {
      changedFields.push('location');
    }
    if (!existing.canonical_slug && nextCanonicalSlug) {
      changedFields.push('canonical_slug');
    }

    setIfNonEmpty('officialName', sheet.officialName);
    setIfNonEmpty('locality', normalizedLocality);
    setIfNonEmpty('developerName', sheet.developerName);
    setIfNonEmpty('reraNumber', sheet.reraNumber);
    setIfNonEmpty('constructionStatus', sheet.possessionStatus);
    setIfNonEmpty('possessionDate', sheet.possessionDate);
    setIfNonEmpty('assetTypes', sheet.assetTypes?.length ? sheet.assetTypes : undefined);
    setIfNonEmpty('highlights', sheet.highlights?.length ? sheet.highlights : undefined);
    setIfNonEmpty('loadingPct', sheet.loadingPct);
    setIfNonEmpty('overviewDescription', sheet.overviewDescription);
    setIfNonEmpty('address', sheet.address);

    // Media safety: only write sheet media/brochure if existing DB field is empty
    for (const mediaKey of ['coverImageUrl', 'galleryImages', 'brochureUrl', 'hasPrivatePdf'] as const) {
      const incoming = sheet[mediaKey];
      const existingVal = existing.payload?.[mediaKey];
      const snakeKey =
        mediaKey === 'coverImageUrl'
          ? 'cover_image_url'
          : mediaKey === 'galleryImages'
            ? 'gallery_images'
            : mediaKey === 'brochureUrl'
              ? 'brochure_url'
              : 'has_private_pdf';
      const existingSnakeVal = existing.payload?.[snakeKey];
      if (!isNonEmptyValue(incoming)) continue;
      if (isNonEmptyValue(existingVal) || isNonEmptyValue(existingSnakeVal)) continue;
      nextPayload[mediaKey] = incoming;
      changedFields.push(mediaKey);
    }

    // Double-check no protected existing media key was cleared
    for (const key of PROTECTED_MEDIA_KEYS) {
      if (isNonEmptyValue(existing.payload?.[key]) && !isNonEmptyValue(nextPayload[key])) {
        nextPayload[key] = existing.payload[key];
      }
    }

    if (changedFields.length === 0) {
      skippedUnchanged += 1;
      actions.push({ kind: 'skip', id, reason: 'unchanged' });
    } else {
      matchedAndUpdated += 1;
      actions.push({
        kind: 'update',
        id,
        nextOfficialName,
        nextLocation,
        nextCanonicalSlug,
        nextPayload,
        changedFields,
      });
    }
  }

  return {
    totalSheetRows: sheetRows.length,
    matchedAndUpdated,
    newInserted,
    duplicatesArchived,
    skippedUnchanged,
    warnings,
    actions,
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function fetchGoogleReadOnlyToken(email: string, privateKey: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const assertion = `${signingInput}.${base64UrlEncode(signer.sign(privateKey))}`;

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) throw new Error(`Google OAuth token error: HTTP ${res.status}`);
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('Google OAuth response missing access_token');
  return data.access_token;
}

async function fetchCommercialProjectsTabRows(): Promise<string[][]> {
  const sheetId =
    process.env.TLC_MASTER_SHEET_ID || process.env.TLC_GOOGLE_MASTER_SHEET_ID || AUTHORIZED_MASTER_SHEET_ID;
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '';
  const rawKey = process.env.TLC_GOOGLE_PRIVATE_KEY || process.env.GOOGLE_PRIVATE_KEY || '';
  const privateKey = rawKey.replace(/\\n/g, '\n');

  if (!email || !privateKey) {
    throw new Error(
      'Missing Google Service Account credentials (TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL / TLC_GOOGLE_PRIVATE_KEY). Pass --input <path.json> to test offline.'
    );
  }

  const token = await fetchGoogleReadOnlyToken(email, privateKey);
  const metaRes = await fetch(
    `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(sheetId)}?fields=sheets.properties.title`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }
  );
  if (!metaRes.ok) throw new Error(`Google Sheets metadata error: HTTP ${metaRes.status}`);
  const meta = (await metaRes.json()) as { sheets?: Array<{ properties?: { title?: string } }> };
  const targetTitle = meta.sheets
    ?.map((s) => s.properties?.title || '')
    .find((t) => isCommercialProjectTabTitle(t));

  if (!targetTitle) {
    throw new Error('Could not find the Commercial Projects tab in TLC Master Sheet.');
  }

  const valuesRes = await fetch(
    `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(`'${targetTitle}'`)}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) }
  );
  if (!valuesRes.ok) throw new Error(`Google Sheets values error: HTTP ${valuesRes.status}`);
  const payload = (await valuesRes.json()) as { values?: string[][] };
  return payload.values || [];
}

async function runCli() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const inputIdx = args.indexOf('--input');
  const inputPath = inputIdx >= 0 ? args[inputIdx + 1] : undefined;

  const dbUrl = process.env.TLC_DATABASE_POOLER_URL || process.env.TLC_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Missing database URL (TLC_DATABASE_POOLER_URL or DATABASE_URL).');
  }

  let sheetRows: SheetCommercialProjectRow[];
  if (inputPath) {
    const raw = fs.readFileSync(path.resolve(inputPath), 'utf8');
    const parsed = JSON.parse(raw);
    sheetRows = Array.isArray(parsed) && Array.isArray(parsed[0])
      ? parseCommercialProjectSheetRows(parsed)
      : (parsed as SheetCommercialProjectRow[]);
  } else {
    const matrix = await fetchCommercialProjectsTabRows();
    sheetRows = parseCommercialProjectSheetRows(matrix);
  }

  const pool = new Pool({ connectionString: dbUrl });
  try {
    const dbRes = await pool.query<ExistingDbProjectRow>(
      `SELECT id, official_name, location, publication_state, archive_reason, canonical_slug, merged_into_project_id, COALESCE(payload, '{}'::jsonb) AS payload
       FROM public.tlc_projects`
    );
    const summary = buildCommercialProjectSyncPlan(sheetRows, dbRes.rows);

    console.table([
      {
        mode: apply ? 'APPLY' : 'DRY-RUN',
        'Total Sheet Rows': summary.totalSheetRows,
        'Matched & Updated': summary.matchedAndUpdated,
        'New Inserted': summary.newInserted,
        'Duplicates Archived': summary.duplicatesArchived,
        'Skipped (Unchanged)': summary.skippedUnchanged,
        Warnings: summary.warnings.length,
      },
    ]);

    if (summary.warnings.length > 0) {
      console.warn('\nWarnings:');
      summary.warnings.forEach((w) => console.warn(`  - ${w}`));
    }

    if (!apply) {
      console.log('\nDry-run complete. Re-run with --apply to write changes to public.tlc_projects.');
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const action of summary.actions) {
        if (action.kind === 'skip') continue;
        if (action.kind === 'archive_merge') {
          if (action.mergedInto) {
            await client.query(
              `UPDATE public.tlc_properties
               SET project_id = $2, updated_at = NOW()
               WHERE project_id = $1`,
              [action.id, action.mergedInto]
            );
          }
          await client.query(
            `UPDATE public.tlc_projects
             SET publication_state = 'archived',
                 archive_reason = $2,
                 merged_into_project_id = COALESCE($3, merged_into_project_id),
                 payload = $4::jsonb,
                 updated_at = NOW()
             WHERE id = $1`,
            [action.id, action.nextArchiveReason ?? null, action.mergedInto ?? null, JSON.stringify(action.nextPayload ?? {})]
          );
        } else if (action.kind === 'insert') {
          await client.query(
            `INSERT INTO public.tlc_projects (id, official_name, location, canonical_slug, payload, updated_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
             ON CONFLICT (id) DO NOTHING`,
            [action.id, action.nextOfficialName, action.nextLocation, action.nextCanonicalSlug, JSON.stringify(action.nextPayload ?? {})]
          );
        } else if (action.kind === 'update') {
          await client.query(
            `UPDATE public.tlc_projects
             SET official_name = $2,
                 location = $3,
                 canonical_slug = COALESCE(canonical_slug, $4),
                 payload = $5::jsonb,
                 updated_at = NOW()
             WHERE id = $1`,
            [action.id, action.nextOfficialName, action.nextLocation, action.nextCanonicalSlug, JSON.stringify(action.nextPayload ?? {})]
          );
        }
      }
      await client.query('COMMIT');
      console.log('\nApplied Commercial Projects enrichment sync cleanly.');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  runCli().catch((err) => {
    console.error('[sync-commercial-projects-enrichment] Failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
