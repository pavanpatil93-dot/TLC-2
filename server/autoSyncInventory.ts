import crypto from 'node:crypto';
import fs from 'node:fs';
import { Pool } from 'pg';
import { AUTHORIZED_MASTER_SHEET_ID } from './config.js';

export interface AutoSyncOptions {
  databaseUrl?: string;
  pool?: Pool | null;
  sheetId?: string;
  serviceAccountKeyPath?: string;
  projectsCsvUrl?: string;
  propertiesCsvUrl?: string;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
}

export interface NormalizedSyncProject {
  id: string;
  officialName: string;
  locality: string;
  developerName: string;
  reraNumber: string;
  status: string;
  brochureUrl: string;
  floorPlanUrl: string;
  division: 'Commercial';
  privateContacts: {
    developerRepPhone?: string;
    ownerPhone?: string;
  };
  rawPayload: Record<string, unknown>;
}

export interface NormalizedSyncProperty {
  id: string;
  propertyCode: string;
  projectId: string;
  projectName: string;
  location: string;
  propertyType: string;
  transactionType: string;
  carpetAreaSqFt: number;
  builtUpAreaSqFt: number;
  priceOrRent: number;
  verificationStatus: 'Verified';
  availabilityStatus: string;
  archiveStatus: 'Active';
  portfolio: 'Commercial';
  brochureUrl: string;
  floorPlanUrl: string;
  vaultContacts: {
    ownerName?: string;
    ownerPhone?: string;
    brokerName?: string;
    brokerPhone?: string;
  };
  rawPayload: Record<string, unknown>;
}

export interface AutoSyncSummary {
  dryRun: boolean;
  source: 'service-account' | 'csv-export' | 'none';
  projectsScanned: number;
  projectsEligible: number;
  projectsAdded: number;
  projectsUpdated: number;
  propertiesScanned: number;
  propertiesEligible: number;
  propertiesAdded: number;
  propertiesUpdated: number;
  skippedCount: number;
  warnings: string[];
  timestamp: string;
}

const SKIP_STATUS_RX =
  /\b(draft|provisional|closed|archived|leased|sold|inactive|withdrawn|deleted|rejected|pending)\b/i;

const TEST_ID_RX = /^(?:test|sample|demo|dummy)[-_\s]/i;

export function parseSimpleCsv(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let curRow: string[] = [];
  let curField = '';
  let inQuotes = false;
  const text = String(csvText || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        curField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      curRow.push(curField.trim());
      curField = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      curRow.push(curField.trim());
      if (curRow.some((c) => c.length > 0)) rows.push(curRow);
      curRow = [];
      curField = '';
    } else {
      curField += ch;
    }
  }
  curRow.push(curField.trim());
  if (curRow.some((c) => c.length > 0)) rows.push(curRow);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((vals) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = (vals[idx] || '').trim();
    });
    return rec;
  });
}

function pick(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const v = row[k.toLowerCase()];
    if (v && v.trim()) return v.trim();
  }
  return '';
}

function toNum(raw: string): number {
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeDriveOrHttpUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

export function normalizeCanonicalProjectRow(
  row: Record<string, string>
): NormalizedSyncProject | null {
  const id = pick(row, ['project_id', 'project id', 'id', 'canonical_id', 'cp_id']).toUpperCase();
  const officialName = pick(row, ['official_name', 'project_name', 'project name', 'name']);
  if (!id || !officialName) return null;
  if (TEST_ID_RX.test(id) || TEST_ID_RX.test(officialName)) return null;

  const divisionRaw = pick(row, ['division', 'portfolio', 'segment']);
  if (divisionRaw && /residential/i.test(divisionRaw)) return null;

  const statusText = pick(row, ['status', 'listing_status', 'lifecycle_status', 'approval_status', 'verification_status']);
  if (statusText && SKIP_STATUS_RX.test(statusText)) return null;

  const locality = pick(row, ['locality', 'micro_market', 'location', 'area']) || 'Pune';
  const developerName = pick(row, ['developer_name', 'developer', 'builder']) || '';
  const reraNumber = pick(row, ['rera_number', 'maharera', 'rera']) || '';
  const brochureUrl = sanitizeDriveOrHttpUrl(
    pick(row, ['brochure_url', 'brochure', 'brochure_drive_url', 'google_drive_brochure'])
  );
  const floorPlanUrl = sanitizeDriveOrHttpUrl(
    pick(row, ['floor_plan_url', 'floor_plan', 'floorplan_url', 'google_drive_floor_plan'])
  );
  const developerRepPhone = pick(row, ['developer_rep_phone', 'dev_phone', 'rep_phone', 'poc_phone']);
  const ownerPhone = pick(row, ['owner_phone', 'landlord_phone']);

  return {
    id,
    officialName,
    locality,
    developerName,
    reraNumber,
    status: statusText || 'Active',
    brochureUrl,
    floorPlanUrl,
    division: 'Commercial',
    privateContacts: {
      ...(developerRepPhone ? { developerRepPhone } : {}),
      ...(ownerPhone ? { ownerPhone } : {}),
    },
    rawPayload: {
      id,
      officialName,
      locality,
      developerName,
      reraNumber,
      status: statusText || 'Active',
      brochureUrl: brochureUrl || null,
      floorPlanUrl: floorPlanUrl || null,
      division: 'Commercial',
      // Keep confidential contacts isolated in private vault sub-object
      vaultContacts: {
        ...(developerRepPhone ? { developerRepPhone } : {}),
        ...(ownerPhone ? { ownerPhone } : {}),
      },
      syncedFrom: 'google-sheet-auto-sync',
    },
  };
}

export function normalizeCanonicalPropertyRow(
  row: Record<string, string>
): NormalizedSyncProperty | null {
  const propertyCode = pick(row, ['property_code', 'property code', 'code', 'unit_id', 'id']).toUpperCase();
  const projectName = pick(row, ['project_name', 'project name', 'building', 'official_name']);
  if (!propertyCode || !projectName) return null;
  if (TEST_ID_RX.test(propertyCode) || TEST_ID_RX.test(projectName)) return null;

  const portfolio = pick(row, ['portfolio', 'division', 'segment']);
  if (portfolio && /residential/i.test(portfolio)) return null;

  const statusBlob = [
    pick(row, ['status', 'availability_status', 'availability']),
    pick(row, ['verification_status', 'verification']),
    pick(row, ['archive_status', 'archive']),
    pick(row, ['approval_status', 'approval']),
  ]
    .filter(Boolean)
    .join(' ');
  if (statusBlob && SKIP_STATUS_RX.test(statusBlob)) return null;

  const projectId = pick(row, ['project_id', 'project id', 'canonical_project_id', 'cp_id']).toUpperCase();
  const location = pick(row, ['location', 'micro_market', 'locality']) || 'Pune';
  const propertyType = pick(row, ['property_type', 'asset_type', 'type']) || 'Office';
  const transactionType = pick(row, ['transaction_type', 'transaction', 'deal_type']) || 'Lease';
  const carpetAreaSqFt = toNum(pick(row, ['carpet_area_sqft', 'carpet_area', 'carpet']));
  const builtUpAreaSqFt = toNum(pick(row, ['built_up_area_sqft', 'built_up_area', 'built_up', 'chargeable_area']));
  const priceOrRent = toNum(pick(row, ['price_or_rent', 'rent', 'price', 'asking_price', 'monthly_rent']));
  const brochureUrl = sanitizeDriveOrHttpUrl(pick(row, ['brochure_url', 'brochure', 'google_drive_brochure']));
  const floorPlanUrl = sanitizeDriveOrHttpUrl(pick(row, ['floor_plan_url', 'floor_plan', 'google_drive_floor_plan']));

  const ownerName = pick(row, ['owner_name', 'landlord_name', 'owner']);
  const ownerPhone = pick(row, ['owner_phone', 'landlord_phone', 'contact_phone']);
  const brokerName = pick(row, ['broker_name', 'cp_name']);
  const brokerPhone = pick(row, ['broker_phone', 'cp_phone']);

  return {
    id: propertyCode,
    propertyCode,
    projectId,
    projectName,
    location,
    propertyType,
    transactionType,
    carpetAreaSqFt,
    builtUpAreaSqFt,
    priceOrRent,
    verificationStatus: 'Verified',
    availabilityStatus: 'Available',
    archiveStatus: 'Active',
    portfolio: 'Commercial',
    brochureUrl,
    floorPlanUrl,
    vaultContacts: {
      ...(ownerName ? { ownerName } : {}),
      ...(ownerPhone ? { ownerPhone } : {}),
      ...(brokerName ? { brokerName } : {}),
      ...(brokerPhone ? { brokerPhone } : {}),
    },
    rawPayload: {
      id: propertyCode,
      propertyCode,
      projectId: projectId || null,
      projectName,
      location,
      propertyType,
      transactionType,
      carpetAreaSqFt,
      builtUpAreaSqFt,
      priceOrRent,
      verificationStatus: 'Verified',
      availabilityStatus: 'Available',
      archiveStatus: 'Active',
      portfolio: 'Commercial',
      brochureUrl: brochureUrl || null,
      floorPlanUrl: floorPlanUrl || null,
      // Strictly isolated vault contacts (never serialized by public projections)
      vaultContacts: {
        ...(ownerName ? { ownerName } : {}),
        ...(ownerPhone ? { ownerPhone } : {}),
        ...(brokerName ? { brokerName } : {}),
        ...(brokerPhone ? { brokerPhone } : {}),
      },
      syncedFrom: 'google-sheet-auto-sync',
    },
  };
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getGoogleAccessTokenFromServiceAccount(
  sa: { client_email: string; private_key: string },
  fetchImpl: typeof fetch
): Promise<string | null> {
  try {
    const now = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = base64Url(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      })
    );
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${header}.${claim}`);
    const sig = base64Url(signer.sign(sa.private_key));
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${header}.${claim}.${sig}`,
      }).toString(),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string };
    return json.access_token || null;
  } catch {
    return null;
  }
}

async function fetchSheetRows(options: AutoSyncOptions): Promise<{
  source: AutoSyncSummary['source'];
  projectRows: Array<Record<string, string>>;
  propertyRows: Array<Record<string, string>>;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const doFetch = options.fetchImpl ?? fetch;
  const sheetId = (options.sheetId || process.env.TLC_MASTER_SHEET_ID || AUTHORIZED_MASTER_SHEET_ID).trim();

  // Strategy 1: Service Account JSON key path
  const keyPath = (options.serviceAccountKeyPath || process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || '').trim();
  if (keyPath && fs.existsSync(keyPath)) {
    try {
      const sa = JSON.parse(fs.readFileSync(keyPath, 'utf8')) as {
        client_email?: string;
        private_key?: string;
      };
      if (sa.client_email && sa.private_key) {
        const token = await getGoogleAccessTokenFromServiceAccount(
          { client_email: sa.client_email, private_key: sa.private_key },
          doFetch
        );
        if (token) {
          const readTab = async (tabName: string) => {
            const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(tabName)}`;
            const res = await doFetch(url, { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) return [] as Array<Record<string, string>>;
            const json = (await res.json()) as { values?: string[][] };
            const values = json.values || [];
            if (values.length < 2) return [];
            const headers = values[0].map((h) => String(h || '').trim().toLowerCase());
            return values.slice(1).map((vals) => {
              const rec: Record<string, string> = {};
              headers.forEach((h, i) => {
                if (h) rec[h] = String(vals[i] || '').trim();
              });
              return rec;
            });
          };
          const [projectRows, propertyRows] = await Promise.all([
            readTab(process.env.TLC_PROJECTS_SHEET_TAB || 'Commercial Projects'),
            readTab(process.env.TLC_PROPERTIES_SHEET_TAB || 'Properties'),
          ]);
          return { source: 'service-account', projectRows, propertyRows, warnings };
        }
      }
    } catch (err) {
      warnings.push(`Service account read failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  // Strategy 2: CSV Export URL fallback
  const projectsCsvUrl = (
    options.projectsCsvUrl ||
    process.env.TLC_MASTER_SHEET_PROJECTS_CSV_URL ||
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(process.env.TLC_PROJECTS_SHEET_TAB || 'Commercial Projects')}`
  ).trim();
  const propertiesCsvUrl = (
    options.propertiesCsvUrl ||
    process.env.TLC_MASTER_SHEET_PROPERTIES_CSV_URL ||
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(process.env.TLC_PROPERTIES_SHEET_TAB || 'Properties')}`
  ).trim();

  try {
    const [pRes, uRes] = await Promise.all([
      doFetch(projectsCsvUrl, { signal: AbortSignal.timeout(20_000) }),
      doFetch(propertiesCsvUrl, { signal: AbortSignal.timeout(20_000) }),
    ]);
    const pText = pRes.ok ? await pRes.text() : '';
    const uText = uRes.ok ? await uRes.text() : '';
    if (!pRes.ok) warnings.push(`Projects CSV returned HTTP ${pRes.status}`);
    if (!uRes.ok) warnings.push(`Properties CSV returned HTTP ${uRes.status}`);
    return {
      source: 'csv-export',
      projectRows: parseSimpleCsv(pText),
      propertyRows: parseSimpleCsv(uText),
      warnings,
    };
  } catch (err) {
    warnings.push(`CSV export fetch failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    return { source: 'none', projectRows: [], propertyRows: [], warnings };
  }
}

export async function runAutoSyncInventory(options: AutoSyncOptions = {}): Promise<AutoSyncSummary> {
  const dryRun = Boolean(options.dryRun);
  const fetched = await fetchSheetRows(options);

  const projects: NormalizedSyncProject[] = [];
  const properties: NormalizedSyncProperty[] = [];
  let skippedCount = 0;

  const seenProjectIds = new Set<string>();
  for (const row of fetched.projectRows) {
    const norm = normalizeCanonicalProjectRow(row);
    if (!norm || seenProjectIds.has(norm.id)) {
      skippedCount += 1;
      continue;
    }
    seenProjectIds.add(norm.id);
    projects.push(norm);
  }

  const seenPropertyCodes = new Set<string>();
  for (const row of fetched.propertyRows) {
    const norm = normalizeCanonicalPropertyRow(row);
    if (!norm || seenPropertyCodes.has(norm.propertyCode)) {
      skippedCount += 1;
      continue;
    }
    seenPropertyCodes.add(norm.propertyCode);
    properties.push(norm);
  }

  let projectsAdded = 0;
  let projectsUpdated = 0;
  let propertiesAdded = 0;
  let propertiesUpdated = 0;

  let ownPool: Pool | null = null;
  const pool =
    options.pool ??
    ((options.databaseUrl || process.env.DATABASE_URL || '').trim()
      ? (ownPool = new Pool({ connectionString: (options.databaseUrl || process.env.DATABASE_URL || '').trim() }))
      : null);

  try {
    if (pool) {
      const existingProjects = await pool
        .query<{ id: string }>(`SELECT id FROM public.tlc_projects`)
        .then((r) => new Set(r.rows.map((x) => x.id.toUpperCase())))
        .catch(() => new Set<string>());
      const existingProps = await pool
        .query<{ property_code: string }>(`SELECT property_code FROM public.tlc_properties`)
        .then((r) => new Set(r.rows.map((x) => x.property_code.toUpperCase())))
        .catch(() => new Set<string>());

      for (const proj of projects) {
        if (existingProjects.has(proj.id)) projectsUpdated += 1;
        else projectsAdded += 1;
        if (!dryRun) {
          await pool.query(
            `INSERT INTO public.tlc_projects (id, official_name, location, payload, updated_at)
             VALUES ($1, $2, $3, $4::jsonb, NOW())
             ON CONFLICT (id) DO UPDATE SET
               official_name = EXCLUDED.official_name,
               location = EXCLUDED.location,
               payload = public.tlc_projects.payload || EXCLUDED.payload,
               updated_at = NOW()`,
            [proj.id, proj.officialName, proj.locality, JSON.stringify(proj.rawPayload)]
          );
        }
      }

      for (const prop of properties) {
        if (existingProps.has(prop.propertyCode)) propertiesUpdated += 1;
        else propertiesAdded += 1;
        if (!dryRun) {
          await pool.query(
            `INSERT INTO public.tlc_properties (id, property_code, verification_status, availability_status, payload, updated_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
             ON CONFLICT (property_code) DO UPDATE SET
               verification_status = EXCLUDED.verification_status,
               availability_status = EXCLUDED.availability_status,
               payload = public.tlc_properties.payload || EXCLUDED.payload,
               updated_at = NOW()`,
            [
              prop.id,
              prop.propertyCode,
              prop.verificationStatus,
              prop.availabilityStatus,
              JSON.stringify(prop.rawPayload),
            ]
          );
        }
      }
    } else {
      projectsAdded = projects.length;
      propertiesAdded = properties.length;
      fetched.warnings.push('No DATABASE_URL pool configured; ran in read-only count mode.');
    }
  } finally {
    if (ownPool) await ownPool.end().catch(() => {});
  }

  return {
    dryRun,
    source: fetched.source,
    projectsScanned: fetched.projectRows.length,
    projectsEligible: projects.length,
    projectsAdded,
    projectsUpdated,
    propertiesScanned: fetched.propertyRows.length,
    propertiesEligible: properties.length,
    propertiesAdded,
    propertiesUpdated,
    skippedCount,
    warnings: fetched.warnings,
    timestamp: new Date().toISOString(),
  };
}
