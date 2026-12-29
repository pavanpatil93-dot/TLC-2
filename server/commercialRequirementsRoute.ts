import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { UserRole } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';

export const REQUIREMENT_TRANSACTIONS = ['Lease', 'Sale', 'Pre-Leased'] as const;
export const REQUIREMENT_PROPERTY_TYPES = [
  'Office',
  'Shop',
  'Showroom',
  'Warehouse',
  'Industrial',
] as const;
export const REQUIREMENT_STATUSES = ['pending_review', 'active', 'closed'] as const;
export const PITCH_ROLES = ['Owner', 'Authorized Broker', 'Developer Rep'] as const;

export type RequirementTransaction = (typeof REQUIREMENT_TRANSACTIONS)[number];
export type RequirementPropertyType = (typeof REQUIREMENT_PROPERTY_TYPES)[number];
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];
export type PitchRole = (typeof PITCH_ROLES)[number];

const INTERNAL_TEAM_ROLES = new Set<string>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.INVENTORY_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.RESIDENTIAL_MANAGER,
  'Staff',
  'Advisor',
]);

export interface CommercialRequirementRow {
  id: string;
  req_code: string;
  transaction_type: RequirementTransaction;
  property_type: RequirementPropertyType;
  micro_markets: string[];
  carpet_area_band: string;
  furnishing: string | null;
  workstations_cabins: string | null;
  budget_range_inr: string;
  move_in_timeline: string;
  public_notes: string | null;
  status: RequirementStatus;
  // Private client vault fields (NEVER exposed publicly)
  client_name: string | null;
  company_name: string | null;
  client_phone: string | null;
  client_email: string | null;
  created_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequirementPitchRow {
  id: string;
  requirement_id: string;
  req_code: string;
  submitter_name: string;
  submitter_phone: string;
  submitter_role: PitchRole;
  project_name: string;
  micro_market: string;
  carpet_area_sqft: string | null;
  asking_price_or_rent: string | null;
  existing_listing_id: string | null;
  availability_note: string | null;
  submitted_by_user_id: string | null;
  status: 'new' | 'reviewed' | 'shortlisted' | 'dismissed';
  created_at: string;
}

export interface PublicRequirementCard {
  id: string;
  reqCode: string;
  transactionType: RequirementTransaction;
  propertyType: RequirementPropertyType;
  microMarkets: string[];
  carpetAreaBand: string;
  furnishing: string | null;
  workstationsCabins: string | null;
  budgetRangeInr: string;
  moveInTimeline: string;
  publicNotes: string | null;
  status: RequirementStatus;
  pitchCount: number;
  createdAt: string;
}

/**
 * Strict allowlist projection for the public `/requirements` Reverse Requirement board.
 * NEVER exposes client_name, company_name, client_phone, client_email, or created_by.
 */
export function projectPublicRequirement(
  row: CommercialRequirementRow,
  pitchCount = 0
): PublicRequirementCard {
  return {
    id: row.id,
    reqCode: row.req_code,
    transactionType: row.transaction_type,
    propertyType: row.property_type,
    microMarkets: Array.isArray(row.micro_markets) ? row.micro_markets : [],
    carpetAreaBand: row.carpet_area_band,
    furnishing: row.furnishing || null,
    workstationsCabins: row.workstations_cabins || null,
    budgetRangeInr: row.budget_range_inr,
    moveInTimeline: row.move_in_timeline,
    publicNotes: row.public_notes || null,
    status: row.status,
    pitchCount: Number.isFinite(pitchCount) && pitchCount > 0 ? pitchCount : 0,
    createdAt: row.created_at,
  };
}

export function generateReqCode(seq?: number): string {
  const year = new Date().getFullYear();
  if (typeof seq === 'number' && Number.isFinite(seq) && seq > 0) {
    return `REQ-${year}-${String(seq).padStart(3, '0')}`;
  }
  const num = crypto.randomInt(100, 999);
  return `REQ-${year}-${num}`;
}

function normalizePhone(raw: unknown): string | null {
  const digits = String(raw || '').replace(/\D/g, '').slice(-10);
  return digits.length === 10 && /^[6-9]/.test(digits) ? digits : null;
}

function parseMicroMarkets(input: unknown): string[] {
  if (Array.isArray(input)) {
    return Array.from(new Set(input.map((v) => String(v || '').trim()).filter(Boolean)));
  }
  return Array.from(
    new Set(
      String(input || '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    )
  );
}

function isInternalTeam(principal: AuthenticatedPrincipal | null): boolean {
  if (!principal || principal.status !== 'Active') return false;
  return INTERNAL_TEAM_ROLES.has(String(principal.role || ''));
}

export interface CommercialRequirementsRouterDeps {
  pool?: Pool | null;
  resolvePrincipal: (req: Request) => Promise<AuthenticatedPrincipal | null>;
}

export function createCommercialRequirementsRouter(
  deps: CommercialRequirementsRouterDeps
): Router {
  const router = Router();
  const memoryReqs = new Map<string, CommercialRequirementRow>();
  const memoryPitches: RequirementPitchRow[] = [];

  // Public: list ONLY active, admin-approved requirements (strictly stripped of client PII)
  router.get('/api/requirements', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'public, max-age=30');
    const microMarket = String(req.query.microMarket || '').trim().toLowerCase();
    const transactionType = String(req.query.transactionType || '').trim();
    const propertyType = String(req.query.propertyType || '').trim();

    let rows: CommercialRequirementRow[] = [];
    const pitchCounts = new Map<string, number>();

    if (deps.pool) {
      const r = await deps.pool.query<CommercialRequirementRow & { pitch_count?: string }>(
        `SELECT r.*, COALESCE(p.cnt, 0)::text AS pitch_count
         FROM public.commercial_requirements r
         LEFT JOIN (
           SELECT requirement_id, COUNT(*) AS cnt
           FROM public.requirement_pitches
           GROUP BY requirement_id
         ) p ON p.requirement_id = r.id
         WHERE r.status = 'active'
         ORDER BY r.approved_at DESC NULLS LAST, r.created_at DESC
         LIMIT 200`
      );
      rows = r.rows;
      for (const item of r.rows) {
        pitchCounts.set(item.id, Number(item.pitch_count || 0));
      }
    } else {
      rows = Array.from(memoryReqs.values()).filter((r) => r.status === 'active');
      for (const pitch of memoryPitches) {
        pitchCounts.set(pitch.requirement_id, (pitchCounts.get(pitch.requirement_id) || 0) + 1);
      }
    }

    const filtered = rows
      .filter((r) => {
        if (transactionType && r.transaction_type !== transactionType) return false;
        if (propertyType && r.property_type !== propertyType) return false;
        if (
          microMarket &&
          !(r.micro_markets || []).some((m) => m.toLowerCase().includes(microMarket))
        ) {
          return false;
        }
        return true;
      })
      .map((r) => projectPublicRequirement(r, pitchCounts.get(r.id) || 0));

    res.json({ ok: true, requirements: filtered });
  });

  // Public: anonymous corporate requirement submission (saved as pending_review)
  router.post('/api/requirements/submit', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const tx = String(body.transactionType || 'Lease') as RequirementTransaction;
    const propType = String(body.propertyType || 'Office') as RequirementPropertyType;
    const microMarkets = parseMicroMarkets(body.microMarkets);
    const carpetAreaBand = String(body.carpetAreaBand || '').trim();
    const budgetRangeInr = String(body.budgetRangeInr || '').trim();
    const moveInTimeline = String(body.moveInTimeline || 'Immediate').trim();
    const clientPhone = normalizePhone(body.clientPhone);

    if (!REQUIREMENT_TRANSACTIONS.includes(tx)) {
      res.status(400).json({ ok: false, message: 'Invalid transaction type.' });
      return;
    }
    if (!REQUIREMENT_PROPERTY_TYPES.includes(propType)) {
      res.status(400).json({ ok: false, message: 'Invalid property type.' });
      return;
    }
    if (microMarkets.length === 0 || !carpetAreaBand || !budgetRangeInr) {
      res.status(400).json({
        ok: false,
        message: 'Preferred micro-market, carpet area band, and budget range are required.',
      });
      return;
    }
    if (!clientPhone) {
      res.status(400).json({
        ok: false,
        message: 'A valid 10-digit contact mobile number is required (kept strictly private).',
      });
      return;
    }

    const reqCode = generateReqCode();
    const now = new Date().toISOString();
    const row: CommercialRequirementRow = {
      id: crypto.randomUUID(),
      req_code: reqCode,
      transaction_type: tx,
      property_type: propType,
      micro_markets: microMarkets,
      carpet_area_band: carpetAreaBand,
      furnishing: String(body.furnishing || '').trim() || null,
      workstations_cabins: String(body.workstationsCabins || '').trim() || null,
      budget_range_inr: budgetRangeInr,
      move_in_timeline: moveInTimeline,
      public_notes: String(body.publicNotes || '').trim() || null,
      status: 'pending_review',
      client_name: String(body.clientName || '').trim() || null,
      company_name: String(body.companyName || '').trim() || null,
      client_phone: clientPhone,
      client_email: String(body.clientEmail || '').trim() || null,
      created_by: 'public_submission',
      approved_at: null,
      created_at: now,
      updated_at: now,
    };

    if (deps.pool) {
      const ins = await deps.pool.query<CommercialRequirementRow>(
        `INSERT INTO public.commercial_requirements
           (req_code, transaction_type, property_type, micro_markets, carpet_area_band,
            furnishing, workstations_cabins, budget_range_inr, move_in_timeline, public_notes,
            status, client_name, company_name, client_phone, client_email, created_by)
         VALUES ($1,$2,$3,$4::text[],$5,$6,$7,$8,$9,$10,'pending_review',$11,$12,$13,$14,'public_submission')
         RETURNING *`,
        [
          row.req_code,
          row.transaction_type,
          row.property_type,
          row.micro_markets,
          row.carpet_area_band,
          row.furnishing,
          row.workstations_cabins,
          row.budget_range_inr,
          row.move_in_timeline,
          row.public_notes,
          row.client_name,
          row.company_name,
          row.client_phone,
          row.client_email,
        ]
      );
      if (ins.rows[0]) {
        res.status(201).json({
          ok: true,
          reqCode: ins.rows[0].req_code,
          message:
            'Your requirement has been submitted for admin review. Your company & contact details remain strictly private.',
        });
        return;
      }
    } else {
      memoryReqs.set(row.id, row);
    }

    res.status(201).json({
      ok: true,
      reqCode: row.req_code,
      message:
        'Your requirement has been submitted for admin review. Your company & contact details remain strictly private.',
    });
  });

  // Public: "I Have This Space" private pitch submission (never exposes client identity)
  router.post('/api/requirements/:id/pitch', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const requirementId = String(req.params.id || '').trim();
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const submitterName = String(body.submitterName || '').trim();
    const submitterPhone = normalizePhone(body.submitterPhone);
    const submitterRole = String(body.submitterRole || 'Authorized Broker') as PitchRole;
    const projectName = String(body.projectName || '').trim();
    const microMarket = String(body.microMarket || '').trim();

    if (submitterName.length < 2 || !submitterPhone) {
      res.status(400).json({ ok: false, message: 'Valid name and 10-digit mobile number are required.' });
      return;
    }
    if (!PITCH_ROLES.includes(submitterRole)) {
      res.status(400).json({ ok: false, message: 'Invalid submitter role.' });
      return;
    }
    if (!projectName || !microMarket) {
      res.status(400).json({ ok: false, message: 'Project name and micro-market are required.' });
      return;
    }

    let reqCode = '';
    if (deps.pool) {
      const found = await deps.pool.query<{ id: string; req_code: string; status: string }>(
        `SELECT id, req_code, status FROM public.commercial_requirements WHERE id = $1 LIMIT 1`,
        [requirementId]
      );
      if (!found.rows[0] || found.rows[0].status !== 'active') {
        res.status(404).json({ ok: false, message: 'Active requirement not found.' });
        return;
      }
      reqCode = found.rows[0].req_code;
      await deps.pool.query(
        `INSERT INTO public.requirement_pitches
           (requirement_id, req_code, submitter_name, submitter_phone, submitter_role,
            project_name, micro_market, carpet_area_sqft, asking_price_or_rent,
            existing_listing_id, availability_note, submitted_by_user_id, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'new')`,
        [
          requirementId,
          reqCode,
          submitterName,
          submitterPhone,
          submitterRole,
          projectName,
          microMarket,
          String(body.carpetAreaSqft || '').trim() || null,
          String(body.askingPriceOrRent || '').trim() || null,
          String(body.existingListingId || '').trim() || null,
          String(body.availabilityNote || '').trim() || null,
          principal ? String((principal as { userId?: string; id?: string }).userId || '') || null : null,
        ]
      );
    } else {
      const found = memoryReqs.get(requirementId);
      if (!found || found.status !== 'active') {
        res.status(404).json({ ok: false, message: 'Active requirement not found.' });
        return;
      }
      reqCode = found.req_code;
      memoryPitches.push({
        id: crypto.randomUUID(),
        requirement_id: requirementId,
        req_code: reqCode,
        submitter_name: submitterName,
        submitter_phone: submitterPhone,
        submitter_role: submitterRole,
        project_name: projectName,
        micro_market: microMarket,
        carpet_area_sqft: String(body.carpetAreaSqft || '').trim() || null,
        asking_price_or_rent: String(body.askingPriceOrRent || '').trim() || null,
        existing_listing_id: String(body.existingListingId || '').trim() || null,
        availability_note: String(body.availabilityNote || '').trim() || null,
        submitted_by_user_id: null,
        status: 'new',
        created_at: new Date().toISOString(),
      });
    }

    res.status(201).json({
      ok: true,
      reqCode,
      message:
        'Thank you! Your space pitch has been routed privately to The Leasing Company advisory desk.',
    });
  });

  // Admin: list all requirements + private client info + incoming pitches
  router.get('/api/admin/requirements', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeam(principal)) {
      res.status(403).json({ ok: false, message: 'TLC admin access required.' });
      return;
    }

    if (deps.pool) {
      const [reqRes, pitchRes] = await Promise.all([
        deps.pool.query<CommercialRequirementRow>(
          `SELECT * FROM public.commercial_requirements ORDER BY created_at DESC LIMIT 250`
        ),
        deps.pool.query<RequirementPitchRow>(
          `SELECT * FROM public.requirement_pitches ORDER BY created_at DESC LIMIT 500`
        ),
      ]);
      const pitchesByReq = new Map<string, RequirementPitchRow[]>();
      for (const pitch of pitchRes.rows) {
        const list = pitchesByReq.get(pitch.requirement_id) || [];
        list.push(pitch);
        pitchesByReq.set(pitch.requirement_id, list);
      }
      res.json({
        ok: true,
        requirements: reqRes.rows.map((row) => ({
          ...row,
          pitches: pitchesByReq.get(row.id) || [],
        })),
      });
      return;
    }

    res.json({
      ok: true,
      requirements: Array.from(memoryReqs.values()).map((row) => ({
        ...row,
        pitches: memoryPitches.filter((p) => p.requirement_id === row.id),
      })),
    });
  });

  // Admin: create requirement
  router.post('/api/admin/requirements', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeam(principal)) {
      res.status(403).json({ ok: false, message: 'TLC admin access required.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const tx = String(body.transactionType || 'Lease') as RequirementTransaction;
    const propType = String(body.propertyType || 'Office') as RequirementPropertyType;
    const status = (body.status === 'active' || body.status === 'closed' ? body.status : 'pending_review') as RequirementStatus;
    const microMarkets = parseMicroMarkets(body.microMarkets);
    const reqCode = String(body.reqCode || '').trim() || generateReqCode();
    const createdBy = String((principal as { email?: string })?.email || 'tlc-admin');

    if (!deps.pool) {
      const now = new Date().toISOString();
      const row: CommercialRequirementRow = {
        id: crypto.randomUUID(),
        req_code: reqCode,
        transaction_type: tx,
        property_type: propType,
        micro_markets: microMarkets,
        carpet_area_band: String(body.carpetAreaBand || '').trim(),
        furnishing: String(body.furnishing || '').trim() || null,
        workstations_cabins: String(body.workstationsCabins || '').trim() || null,
        budget_range_inr: String(body.budgetRangeInr || '').trim(),
        move_in_timeline: String(body.moveInTimeline || 'Immediate').trim(),
        public_notes: String(body.publicNotes || '').trim() || null,
        status,
        client_name: String(body.clientName || '').trim() || null,
        company_name: String(body.companyName || '').trim() || null,
        client_phone: String(body.clientPhone || '').trim() || null,
        client_email: String(body.clientEmail || '').trim() || null,
        created_by: createdBy,
        approved_at: status === 'active' ? now : null,
        created_at: now,
        updated_at: now,
      };
      memoryReqs.set(row.id, row);
      res.status(201).json({ ok: true, requirement: row });
      return;
    }

    const ins = await deps.pool.query<CommercialRequirementRow>(
      `INSERT INTO public.commercial_requirements
         (req_code, transaction_type, property_type, micro_markets, carpet_area_band,
          furnishing, workstations_cabins, budget_range_inr, move_in_timeline, public_notes,
          status, client_name, company_name, client_phone, client_email, created_by, approved_at)
       VALUES ($1,$2,$3,$4::text[],$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
               CASE WHEN $11 = 'active' THEN NOW() ELSE NULL END)
       RETURNING *`,
      [
        reqCode,
        tx,
        propType,
        microMarkets,
        String(body.carpetAreaBand || '').trim(),
        String(body.furnishing || '').trim() || null,
        String(body.workstationsCabins || '').trim() || null,
        String(body.budgetRangeInr || '').trim(),
        String(body.moveInTimeline || 'Immediate').trim(),
        String(body.publicNotes || '').trim() || null,
        status,
        String(body.clientName || '').trim() || null,
        String(body.companyName || '').trim() || null,
        String(body.clientPhone || '').trim() || null,
        String(body.clientEmail || '').trim() || null,
        createdBy,
      ]
    );
    res.status(201).json({ ok: true, requirement: ins.rows[0] });
  });

  // Admin: update / approve / close requirement
  router.patch('/api/admin/requirements/:id', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeam(principal)) {
      res.status(403).json({ ok: false, message: 'TLC admin access required.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nextStatus =
      body.status && REQUIREMENT_STATUSES.includes(body.status as RequirementStatus)
        ? (body.status as RequirementStatus)
        : null;

    if (!deps.pool) {
      const existing = memoryReqs.get(id);
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Requirement not found.' });
        return;
      }
      if (nextStatus) existing.status = nextStatus;
      if (body.budgetRangeInr !== undefined) existing.budget_range_inr = String(body.budgetRangeInr || '');
      if (body.carpetAreaBand !== undefined) existing.carpet_area_band = String(body.carpetAreaBand || '');
      existing.updated_at = new Date().toISOString();
      res.json({ ok: true, requirement: existing });
      return;
    }

    const r = await deps.pool.query<CommercialRequirementRow>(
      `UPDATE public.commercial_requirements
       SET status = COALESCE($1, status),
           approved_at = CASE WHEN $1 = 'active' AND approved_at IS NULL THEN NOW() ELSE approved_at END,
           carpet_area_band = COALESCE($2, carpet_area_band),
           budget_range_inr = COALESCE($3, budget_range_inr),
           move_in_timeline = COALESCE($4, move_in_timeline),
           public_notes = COALESCE($5, public_notes),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        nextStatus,
        body.carpetAreaBand !== undefined ? String(body.carpetAreaBand).trim() : null,
        body.budgetRangeInr !== undefined ? String(body.budgetRangeInr).trim() : null,
        body.moveInTimeline !== undefined ? String(body.moveInTimeline).trim() : null,
        body.publicNotes !== undefined ? String(body.publicNotes).trim() : null,
        id,
      ]
    );
    if (!r.rows[0]) {
      res.status(404).json({ ok: false, message: 'Requirement not found.' });
      return;
    }
    res.json({ ok: true, requirement: r.rows[0] });
  });

  // Admin: delete requirement
  router.delete('/api/admin/requirements/:id', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = await deps.resolvePrincipal(req).catch(() => null);
    if (!isInternalTeam(principal)) {
      res.status(403).json({ ok: false, message: 'TLC admin access required.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    if (!deps.pool) {
      memoryReqs.delete(id);
      res.json({ ok: true });
      return;
    }
    await deps.pool.query(`DELETE FROM public.commercial_requirements WHERE id = $1`, [id]);
    res.json({ ok: true });
  });

  return router;
}
