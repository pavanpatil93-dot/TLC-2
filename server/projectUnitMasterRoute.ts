import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';

export const PROJECT_UNIT_ASSET_TYPES = ['office', 'retail', 'showroom', 'warehouse'] as const;
export const PROJECT_UNIT_TRANSACTION_TYPES = ['lease', 'sale', 'pre_leased'] as const;
export const PROJECT_UNIT_STATUSES = ['available', 'under_offer', 'leased', 'sold', 'archived'] as const;

export type ProjectUnitAssetType = (typeof PROJECT_UNIT_ASSET_TYPES)[number];
export type ProjectUnitTransactionType = (typeof PROJECT_UNIT_TRANSACTION_TYPES)[number];
export type ProjectUnitAvailabilityStatus = (typeof PROJECT_UNIT_STATUSES)[number];

export interface ProjectUnitMasterRow {
  id: string;
  project_id: string;
  wing: string | null;
  floor_label: string | null;
  unit_number: string | null;
  asset_type: ProjectUnitAssetType;
  transaction_type: ProjectUnitTransactionType;
  carpet_area_sqft: number | string | null;
  built_up_area_sqft: number | string | null;
  asking_rent_psf: number | string | null;
  asking_sale_psf: number | string | null;
  furnishing: string | null;
  availability_status: ProjectUnitAvailabilityStatus;
  owner_name: string | null;
  owner_phone: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface PublicProjectUnitSummary {
  id: string;
  projectId: string;
  wing: string | null;
  floorLabel: string | null;
  assetType: ProjectUnitAssetType;
  transactionType: ProjectUnitTransactionType;
  carpetAreaSqft: number | null;
  builtUpAreaSqft: number | null;
  askingRentPsf: number | null;
  askingSalePsf: number | null;
  furnishing: string | null;
  availabilityStatus: ProjectUnitAvailabilityStatus;
  updatedAt: string | null;
}

export interface VaultProjectUnitRecord extends PublicProjectUnitSummary {
  unitNumber: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  createdAt: string | null;
}

function toFiniteNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function toTrimmedStringOrNull(value: unknown, maxLen = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

/**
 * Strictly strips vault-private fields (unit_number, owner_name, owner_phone)
 * before returning unit master rows to public visitors.
 */
export function serializeProjectUnitForPublic(row: ProjectUnitMasterRow): PublicProjectUnitSummary {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    wing: row.wing ?? null,
    floorLabel: row.floor_label ?? null,
    assetType: row.asset_type,
    transactionType: row.transaction_type,
    carpetAreaSqft: toFiniteNumberOrNull(row.carpet_area_sqft),
    builtUpAreaSqft: toFiniteNumberOrNull(row.built_up_area_sqft),
    askingRentPsf: toFiniteNumberOrNull(row.asking_rent_psf),
    askingSalePsf: toFiniteNumberOrNull(row.asking_sale_psf),
    furnishing: row.furnishing ?? null,
    availabilityStatus: row.availability_status,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export function serializeProjectUnitForVault(row: ProjectUnitMasterRow): VaultProjectUnitRecord {
  return {
    ...serializeProjectUnitForPublic(row),
    unitNumber: row.unit_number ?? null,
    ownerName: row.owner_name ?? null,
    ownerPhone: row.owner_phone ?? null,
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

export function isProjectUnitVaultRole(role?: UserRole | string | null): boolean {
  return (
    role === UserRole.SUPER_ADMIN ||
    role === UserRole.ADMIN ||
    role === UserRole.COMMERCIAL_MANAGER ||
    role === UserRole.INVENTORY_MANAGER ||
    role === UserRole.SALES_EXECUTIVE ||
    role === UserRole.DEVELOPER
  );
}

function isMissingRelationError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function validateProjectUnitCreatePayload(body: unknown):
  | {
      ok: true;
      data: {
        wing: string | null;
        floorLabel: string | null;
        unitNumber: string | null;
        assetType: ProjectUnitAssetType;
        transactionType: ProjectUnitTransactionType;
        carpetAreaSqft: number | null;
        builtUpAreaSqft: number | null;
        askingRentPsf: number | null;
        askingSalePsf: number | null;
        furnishing: string | null;
        availabilityStatus: ProjectUnitAvailabilityStatus;
        ownerName: string | null;
        ownerPhone: string | null;
      };
    }
  | { ok: false; message: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const assetType = String(b.assetType ?? b.asset_type ?? '').trim().toLowerCase() as ProjectUnitAssetType;
  if (!PROJECT_UNIT_ASSET_TYPES.includes(assetType)) {
    return { ok: false, message: 'Select a valid asset type (office, retail, showroom, warehouse).' };
  }
  const transactionType = String(
    b.transactionType ?? b.transaction_type ?? ''
  ).trim().toLowerCase() as ProjectUnitTransactionType;
  if (!PROJECT_UNIT_TRANSACTION_TYPES.includes(transactionType)) {
    return { ok: false, message: 'Select a valid transaction type (lease, sale, pre_leased).' };
  }
  const rawStatus = String(
    b.availabilityStatus ?? b.availability_status ?? 'available'
  ).trim().toLowerCase() as ProjectUnitAvailabilityStatus;
  if (!PROJECT_UNIT_STATUSES.includes(rawStatus)) {
    return { ok: false, message: 'Select a valid availability status.' };
  }

  return {
    ok: true,
    data: {
      wing: toTrimmedStringOrNull(b.wing, 40),
      floorLabel: toTrimmedStringOrNull(b.floorLabel ?? b.floor_label, 60),
      unitNumber: toTrimmedStringOrNull(b.unitNumber ?? b.unit_number, 60),
      assetType,
      transactionType,
      carpetAreaSqft: toFiniteNumberOrNull(b.carpetAreaSqft ?? b.carpet_area_sqft),
      builtUpAreaSqft: toFiniteNumberOrNull(b.builtUpAreaSqft ?? b.built_up_area_sqft),
      askingRentPsf: toFiniteNumberOrNull(b.askingRentPsf ?? b.asking_rent_psf),
      askingSalePsf: toFiniteNumberOrNull(b.askingSalePsf ?? b.asking_sale_psf),
      furnishing: toTrimmedStringOrNull(b.furnishing, 60),
      availabilityStatus: rawStatus,
      ownerName: toTrimmedStringOrNull(b.ownerName ?? b.owner_name, 100),
      ownerPhone: toTrimmedStringOrNull(b.ownerPhone ?? b.owner_phone, 32),
    },
  };
}

export function createProjectUnitMasterRouter(deps: {
  pool?: Pool | null;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
}): Router {
  const router = Router();

  router.get('/api/projects/:projectId/units', async (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Project ID is required.' });
      return;
    }

    const principal = await deps.resolvePrincipal(req).catch(() => null);
    const canViewVault = Boolean(principal && isProjectUnitVaultRole(principal.role));

    if (canViewVault) {
      res.set('Cache-Control', 'private, no-store');
    } else {
      res.set('Cache-Control', 'public, max-age=60');
    }

    if (!deps.pool) {
      res.json({ ok: true, projectId, vault: canViewVault, units: [] });
      return;
    }

    try {
      const sql = canViewVault
        ? `SELECT id, project_id, wing, floor_label, unit_number, asset_type, transaction_type,
                  carpet_area_sqft, built_up_area_sqft, asking_rent_psf, asking_sale_psf,
                  furnishing, availability_status, owner_name, owner_phone, created_at, updated_at
             FROM public.tlc_project_unit_master
            WHERE project_id = $1
            ORDER BY availability_status = 'available' DESC, updated_at DESC`
        : `SELECT id, project_id, wing, floor_label, asset_type, transaction_type,
                  carpet_area_sqft, built_up_area_sqft, asking_rent_psf, asking_sale_psf,
                  furnishing, availability_status, updated_at
             FROM public.tlc_project_unit_master
            WHERE project_id = $1
              AND availability_status = 'available'
            ORDER BY carpet_area_sqft ASC NULLS LAST, updated_at DESC`;

      const result = await deps.pool.query<ProjectUnitMasterRow>(sql, [projectId]);
      const units = canViewVault
        ? result.rows.map(serializeProjectUnitForVault)
        : result.rows.map(serializeProjectUnitForPublic);

      res.json({ ok: true, projectId, vault: canViewVault, units });
    } catch (err) {
      if (isMissingRelationError(err)) {
        res.json({ ok: true, projectId, vault: canViewVault, units: [] });
        return;
      }
      console.error('[project-unit-master] GET error:', (err as Error)?.message || err);
      res.status(500).json({ ok: false, message: 'Failed to load project unit availability.' });
    }
  });

  router.post('/api/admin/projects/:projectId/units', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || !isProjectUnitVaultRole(principal.role)) {
      res.status(principal ? 403 : 401).json({ ok: false, message: 'Authorized staff or developer access required.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Project ID is required.' });
      return;
    }

    const parsed = validateProjectUnitCreatePayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ ok: false, message: parsed.message });
      return;
    }

    if (!deps.pool) {
      res.status(503).json({ ok: false, message: 'Database unavailable.' });
      return;
    }

    try {
      const id = crypto.randomUUID();
      const d = parsed.data;
      const ins = await deps.pool.query<ProjectUnitMasterRow>(
        `INSERT INTO public.tlc_project_unit_master (
           id, project_id, wing, floor_label, unit_number, asset_type, transaction_type,
           carpet_area_sqft, built_up_area_sqft, asking_rent_psf, asking_sale_psf,
           furnishing, availability_status, owner_name, owner_phone
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id, project_id, wing, floor_label, unit_number, asset_type, transaction_type,
                   carpet_area_sqft, built_up_area_sqft, asking_rent_psf, asking_sale_psf,
                   furnishing, availability_status, owner_name, owner_phone, created_at, updated_at`,
        [
          id,
          projectId,
          d.wing,
          d.floorLabel,
          d.unitNumber,
          d.assetType,
          d.transactionType,
          d.carpetAreaSqft,
          d.builtUpAreaSqft,
          d.askingRentPsf,
          d.askingSalePsf,
          d.furnishing,
          d.availabilityStatus,
          d.ownerName,
          d.ownerPhone,
        ]
      );
      res.status(201).json({ ok: true, unit: serializeProjectUnitForVault(ins.rows[0]) });
    } catch (err) {
      if (isMissingRelationError(err)) {
        res.status(503).json({ ok: false, message: 'Unit master table is not yet migrated.' });
        return;
      }
      console.error('[project-unit-master] POST error:', (err as Error)?.message || err);
      res.status(500).json({ ok: false, message: 'Failed to create project unit.' });
    }
  });

  router.patch('/api/admin/projects/:projectId/units/:unitId', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!principal || !isProjectUnitVaultRole(principal.role)) {
      res.status(principal ? 403 : 401).json({ ok: false, message: 'Authorized staff or developer access required.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    const unitId = String(req.params.unitId || '').trim();
    if (!projectId || !isUuidLike(unitId)) {
      res.status(400).json({ ok: false, message: 'Valid project ID and unit UUID are required.' });
      return;
    }

    if (!deps.pool) {
      res.status(503).json({ ok: false, message: 'Database unavailable.' });
      return;
    }

    const b = (req.body ?? {}) as Record<string, unknown>;
    const sets: string[] = [];
    const values: unknown[] = [];
    const pushSet = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if ('wing' in b) pushSet('wing', toTrimmedStringOrNull(b.wing, 40));
    if ('floorLabel' in b || 'floor_label' in b) {
      pushSet('floor_label', toTrimmedStringOrNull(b.floorLabel ?? b.floor_label, 60));
    }
    if ('unitNumber' in b || 'unit_number' in b) {
      pushSet('unit_number', toTrimmedStringOrNull(b.unitNumber ?? b.unit_number, 60));
    }
    if ('assetType' in b || 'asset_type' in b) {
      const assetType = String(b.assetType ?? b.asset_type ?? '').trim().toLowerCase() as ProjectUnitAssetType;
      if (!PROJECT_UNIT_ASSET_TYPES.includes(assetType)) {
        res.status(400).json({ ok: false, message: 'Invalid asset type.' });
        return;
      }
      pushSet('asset_type', assetType);
    }
    if ('transactionType' in b || 'transaction_type' in b) {
      const tx = String(b.transactionType ?? b.transaction_type ?? '').trim().toLowerCase() as ProjectUnitTransactionType;
      if (!PROJECT_UNIT_TRANSACTION_TYPES.includes(tx)) {
        res.status(400).json({ ok: false, message: 'Invalid transaction type.' });
        return;
      }
      pushSet('transaction_type', tx);
    }
    if ('carpetAreaSqft' in b || 'carpet_area_sqft' in b) {
      pushSet('carpet_area_sqft', toFiniteNumberOrNull(b.carpetAreaSqft ?? b.carpet_area_sqft));
    }
    if ('builtUpAreaSqft' in b || 'built_up_area_sqft' in b) {
      pushSet('built_up_area_sqft', toFiniteNumberOrNull(b.builtUpAreaSqft ?? b.built_up_area_sqft));
    }
    if ('askingRentPsf' in b || 'asking_rent_psf' in b) {
      pushSet('asking_rent_psf', toFiniteNumberOrNull(b.askingRentPsf ?? b.asking_rent_psf));
    }
    if ('askingSalePsf' in b || 'asking_sale_psf' in b) {
      pushSet('asking_sale_psf', toFiniteNumberOrNull(b.askingSalePsf ?? b.asking_sale_psf));
    }
    if ('furnishing' in b) pushSet('furnishing', toTrimmedStringOrNull(b.furnishing, 60));
    if ('availabilityStatus' in b || 'availability_status' in b) {
      const status = String(
        b.availabilityStatus ?? b.availability_status ?? ''
      ).trim().toLowerCase() as ProjectUnitAvailabilityStatus;
      if (!PROJECT_UNIT_STATUSES.includes(status)) {
        res.status(400).json({ ok: false, message: 'Invalid availability status.' });
        return;
      }
      pushSet('availability_status', status);
    }
    if ('ownerName' in b || 'owner_name' in b) {
      pushSet('owner_name', toTrimmedStringOrNull(b.ownerName ?? b.owner_name, 100));
    }
    if ('ownerPhone' in b || 'owner_phone' in b) {
      pushSet('owner_phone', toTrimmedStringOrNull(b.ownerPhone ?? b.owner_phone, 32));
    }

    if (sets.length === 0) {
      res.status(400).json({ ok: false, message: 'No updatable fields provided.' });
      return;
    }

    pushSet('updated_at', new Date().toISOString());
    values.push(projectId, unitId);

    try {
      const upd = await deps.pool.query<ProjectUnitMasterRow>(
        `UPDATE public.tlc_project_unit_master
            SET ${sets.join(', ')}
          WHERE project_id = $${values.length - 1}
            AND id = $${values.length}::uuid
          RETURNING id, project_id, wing, floor_label, unit_number, asset_type, transaction_type,
                    carpet_area_sqft, built_up_area_sqft, asking_rent_psf, asking_sale_psf,
                    furnishing, availability_status, owner_name, owner_phone, created_at, updated_at`,
        values
      );
      if (upd.rows.length === 0) {
        res.status(404).json({ ok: false, message: 'Project unit not found.' });
        return;
      }
      res.json({ ok: true, unit: serializeProjectUnitForVault(upd.rows[0]) });
    } catch (err) {
      if (isMissingRelationError(err)) {
        res.status(503).json({ ok: false, message: 'Unit master table is not yet migrated.' });
        return;
      }
      console.error('[project-unit-master] PATCH error:', (err as Error)?.message || err);
      res.status(500).json({ ok: false, message: 'Failed to update project unit.' });
    }
  });

  return router;
}
