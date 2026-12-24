import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import {
  createResidentialExchangeMiddleware,
  type AuthenticatedPrincipal,
  type ResidentialProfileVerification,
} from './roles.js';

export interface ResidentialAggregateRecord {
  id: string;
  exchangeSegment: 'Residential Rental Exchange' | 'Residential Resale Exchange';
  projectId: string;
  projectName: string;
  location: string;
  configuration: string;
  furnishing: string;
  observationCount: number;
  activeBrokerCount: number;
  avgAreaSqFt: number | null;
  minAskingInr: number | null;
  medianAskingInr: number | null;
  maxAskingInr: number | null;
  lastObservedDate: string;
  status: string;
  isHistoricalObservation: true;
  confirmedAvailable: false;
}

export interface ResidentialRequirementRecord {
  id: string;
  title: string;
  transactionType: 'Lease' | 'Sale';
  location: string;
  configuration: string;
  budgetMin: number | null;
  budgetMax: number | null;
  notes: string;
  postedByAccountId: string;
  postedByName: string;
  status: 'Active' | 'Closed';
  createdAt: string;
}

export interface ResidentialExchangeStore {
  listAggregates(filters: {
    segment?: string;
    location?: string;
    q?: string;
  }): Promise<ResidentialAggregateRecord[]>;
  listRequirements(): Promise<ResidentialRequirementRecord[]>;
  createRequirement(record: ResidentialRequirementRecord): Promise<ResidentialRequirementRecord>;
}

export function createInMemoryResidentialExchangeStore(
  seedAggregates: ResidentialAggregateRecord[] = [],
): ResidentialExchangeStore {
  const aggregates = [...seedAggregates];
  const requirements: ResidentialRequirementRecord[] = [];
  return {
    async listAggregates(filters) {
      return aggregates.filter((row) => {
        if (filters.segment && row.exchangeSegment !== filters.segment) return false;
        if (
          filters.location &&
          !row.location.toLowerCase().includes(filters.location.trim().toLowerCase())
        ) {
          return false;
        }
        if (
          filters.q &&
          !`${row.projectName} ${row.location} ${row.configuration}`
            .toLowerCase()
            .includes(filters.q.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      });
    },
    async listRequirements() {
      return [...requirements];
    },
    async createRequirement(record) {
      requirements.unshift(record);
      return record;
    },
  };
}

export function createPostgresResidentialExchangeStore(pool: Pool): ResidentialExchangeStore {
  const fallbackMemory = createInMemoryResidentialExchangeStore();
  return {
    async listAggregates(filters) {
      const clauses: string[] = [];
      const params: unknown[] = [];
      if (filters.segment) {
        params.push(filters.segment);
        clauses.push(`exchange_segment = $${params.length}`);
      }
      if (filters.location?.trim()) {
        params.push(`%${filters.location.trim()}%`);
        clauses.push(`location ILIKE $${params.length}`);
      }
      if (filters.q?.trim()) {
        params.push(`%${filters.q.trim()}%`);
        clauses.push(
          `(project_name ILIKE $${params.length} OR location ILIKE $${params.length} OR configuration ILIKE $${params.length})`,
        );
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const result = await pool.query(
        `SELECT id, exchange_segment, project_id, project_name, location, configuration, furnishing,
                observation_count, active_broker_count, avg_area_sqft, min_asking_inr,
                median_asking_inr, max_asking_inr, last_observed_date, status
         FROM public.tlc_residential_exchange_aggregates
         ${whereSql}
         ORDER BY observation_count DESC, project_name ASC
         LIMIT 200`,
        params,
      );
      return result.rows.map((r) => ({
        id: String(r.id),
        exchangeSegment: r.exchange_segment as ResidentialAggregateRecord['exchangeSegment'],
        projectId: String(r.project_id ?? ''),
        projectName: String(r.project_name),
        location: String(r.location ?? 'Pune'),
        configuration: String(r.configuration ?? 'Unspecified'),
        furnishing: String(r.furnishing ?? 'Unspecified'),
        observationCount: Number(r.observation_count ?? 0),
        activeBrokerCount: Number(r.active_broker_count ?? 0),
        avgAreaSqFt: r.avg_area_sqft != null ? Number(r.avg_area_sqft) : null,
        minAskingInr: r.min_asking_inr != null ? Number(r.min_asking_inr) : null,
        medianAskingInr: r.median_asking_inr != null ? Number(r.median_asking_inr) : null,
        maxAskingInr: r.max_asking_inr != null ? Number(r.max_asking_inr) : null,
        lastObservedDate: String(r.last_observed_date ?? ''),
        status: String(
          r.status || 'Historical Asking Aggregate (Unverified - No Individual Listing)',
        ),
        isHistoricalObservation: true,
        confirmedAvailable: false,
      }));
    },
    async listRequirements() {
      return fallbackMemory.listRequirements();
    },
    async createRequirement(record) {
      return fallbackMemory.createRequirement(record);
    },
  };
}

export function createResidentialExchangeRouter(deps: {
  store: ResidentialExchangeStore;
  resolveProfile: (
    principal: AuthenticatedPrincipal,
  ) => Promise<ResidentialProfileVerification | null>;
}): Router {
  const router = Router();
  const guard = createResidentialExchangeMiddleware(deps.resolveProfile);

  router.use((req, res, next) => {
    void guard(
      req as Request & { principal?: AuthenticatedPrincipal | null },
      res as unknown as {
        setHeader(name: string, value: string): unknown;
        status(code: number): { json(payload: unknown): unknown };
      },
      next,
    );
  });

  router.get('/aggregates', async (req: Request, res: Response) => {
    try {
      const items = await deps.store.listAggregates({
        segment: typeof req.query.segment === 'string' ? req.query.segment : undefined,
        location: typeof req.query.location === 'string' ? req.query.location : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      res.json({
        ok: true,
        privateExchangeOnly: true,
        noindex: true,
        count: items.length,
        items,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load residential exchange aggregates.' });
    }
  });

  router.get('/requirements', async (_req: Request, res: Response) => {
    try {
      const items = await deps.store.listRequirements();
      res.json({
        ok: true,
        privateExchangeOnly: true,
        noindex: true,
        count: items.length,
        items,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load residential requirements.' });
    }
  });

  router.post('/requirements', async (req: Request, res: Response) => {
    const principal = (req as Request & { principal?: AuthenticatedPrincipal | null }).principal!;
    const body = (req.body ?? {}) as Partial<ResidentialRequirementRecord>;
    const title = String(body.title || '').trim();
    const location = String(body.location || '').trim();
    if (!title || !location) {
      res.status(400).json({ ok: false, message: 'Title and location are required.' });
      return;
    }
    const record: ResidentialRequirementRecord = {
      id: `resi-req-${crypto.randomUUID().slice(0, 8)}`,
      title,
      transactionType: body.transactionType === 'Sale' ? 'Sale' : 'Lease',
      location,
      configuration: String(body.configuration || 'Unspecified').trim(),
      budgetMin: typeof body.budgetMin === 'number' && Number.isFinite(body.budgetMin) ? body.budgetMin : null,
      budgetMax: typeof body.budgetMax === 'number' && Number.isFinite(body.budgetMax) ? body.budgetMax : null,
      notes: String(body.notes || '').trim(),
      postedByAccountId: principal.id,
      postedByName: principal.name || 'Verified Partner',
      status: 'Active',
      createdAt: new Date().toISOString(),
    };
    const created = await deps.store.createRequirement(record);
    res.status(201).json({ ok: true, requirement: created });
  });

  return router;
}
