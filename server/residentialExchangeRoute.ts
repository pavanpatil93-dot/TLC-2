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
  updateRequirementStatus?(
    id: string,
    status: ResidentialRequirementRecord['status'],
  ): Promise<ResidentialRequirementRecord | null>;
}

export interface ResidentialAggregateMatch {
  aggregate: ResidentialAggregateRecord;
  matchScore: number;
  matchReasons: string[];
}

export interface ResidentialPeerRequirementMatch {
  requirementId: string;
  title: string;
  transactionType: 'Lease' | 'Sale';
  location: string;
  configuration: string;
  budgetMin: number | null;
  budgetMax: number | null;
  postedByName: string;
  matchScore: number;
  matchReasons: string[];
}

export function matchResidentialRequirement(
  requirement: ResidentialRequirementRecord,
  aggregates: readonly ResidentialAggregateRecord[],
  allRequirements: readonly ResidentialRequirementRecord[] = [],
): {
  aggregateMatches: ResidentialAggregateMatch[];
  peerRequirementMatches: ResidentialPeerRequirementMatch[];
  totalMatches: number;
} {
  const targetSegment: ResidentialAggregateRecord['exchangeSegment'] =
    requirement.transactionType === 'Lease'
      ? 'Residential Rental Exchange'
      : 'Residential Resale Exchange';
  const reqLoc = requirement.location.trim().toLowerCase();
  const reqConfig = requirement.configuration.trim().toLowerCase();

  const aggregateMatches: ResidentialAggregateMatch[] = [];
  for (const agg of aggregates) {
    if (agg.exchangeSegment !== targetSegment) continue;
    let score = 35;
    const reasons: string[] = [`Segment matched (${targetSegment})`];
    const aggLoc = agg.location.trim().toLowerCase();
    if (reqLoc && aggLoc && (aggLoc.includes(reqLoc) || reqLoc.includes(aggLoc))) {
      score += 30;
      reasons.push(`Location matched (${agg.location})`);
    } else if (reqLoc && aggLoc) {
      continue;
    }

    const aggConfig = agg.configuration.trim().toLowerCase();
    if (
      reqConfig &&
      reqConfig !== 'unspecified' &&
      aggConfig &&
      (aggConfig === reqConfig || aggConfig.includes(reqConfig) || reqConfig.includes(aggConfig))
    ) {
      score += 20;
      reasons.push(`Configuration matched (${agg.configuration})`);
    }

    const minRef = agg.minAskingInr ?? agg.medianAskingInr;
    const maxRef = agg.maxAskingInr ?? agg.medianAskingInr;
    if (requirement.budgetMax !== null && minRef !== null && minRef <= requirement.budgetMax) {
      score += 15;
      reasons.push('Within upper budget range');
    } else if (requirement.budgetMin !== null && maxRef !== null && maxRef >= requirement.budgetMin) {
      score += 10;
      reasons.push('Overlaps minimum budget range');
    }

    aggregateMatches.push({
      aggregate: {
        ...agg,
        isHistoricalObservation: true,
        confirmedAvailable: false,
      },
      matchScore: Math.min(100, score),
      matchReasons: reasons,
    });
  }
  aggregateMatches.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      b.aggregate.observationCount - a.aggregate.observationCount,
  );

  const peerRequirementMatches: ResidentialPeerRequirementMatch[] = [];
  for (const peer of allRequirements) {
    if (peer.id === requirement.id || peer.status !== 'Active') continue;
    if (peer.postedByAccountId === requirement.postedByAccountId) continue;
    if (peer.transactionType !== requirement.transactionType) continue;
    const peerLoc = peer.location.trim().toLowerCase();
    if (reqLoc && peerLoc && !(peerLoc.includes(reqLoc) || reqLoc.includes(reqLoc))) continue;

    let score = 50;
    const reasons: string[] = [`Same ${peer.transactionType} corridor (${peer.location})`];
    const peerConfig = peer.configuration.trim().toLowerCase();
    if (reqConfig && reqConfig !== 'unspecified' && peerConfig === reqConfig) {
      score += 30;
      reasons.push(`Matching configuration (${peer.configuration})`);
    }
    if (
      requirement.budgetMax !== null &&
      peer.budgetMin !== null &&
      peer.budgetMin <= requirement.budgetMax
    ) {
      score += 20;
      reasons.push('Compatible budget band');
    }
    peerRequirementMatches.push({
      requirementId: peer.id,
      title: peer.title,
      transactionType: peer.transactionType,
      location: peer.location,
      configuration: peer.configuration,
      budgetMin: peer.budgetMin,
      budgetMax: peer.budgetMax,
      postedByName: peer.postedByName,
      matchScore: Math.min(100, score),
      matchReasons: reasons,
    });
  }
  peerRequirementMatches.sort((a, b) => b.matchScore - a.matchScore);

  return {
    aggregateMatches: aggregateMatches.slice(0, 25),
    peerRequirementMatches: peerRequirementMatches.slice(0, 15),
    totalMatches: aggregateMatches.length + peerRequirementMatches.length,
  };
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
    async updateRequirementStatus(id, status) {
      const idx = requirements.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const updated = { ...requirements[idx], status };
      requirements[idx] = updated;
      return updated;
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
    async updateRequirementStatus(id, status) {
      return fallbackMemory.updateRequirementStatus
        ? fallbackMemory.updateRequirementStatus(id, status)
        : null;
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
    const [aggregates, allRequirements] = await Promise.all([
      deps.store.listAggregates({
        segment:
          created.transactionType === 'Lease'
            ? 'Residential Rental Exchange'
            : 'Residential Resale Exchange',
      }),
      deps.store.listRequirements(),
    ]);
    const matchPreview = matchResidentialRequirement(created, aggregates, allRequirements);
    res.status(201).json({
      ok: true,
      privateExchangeOnly: true,
      noindex: true,
      requirement: created,
      matchPreview,
    });
  });

  router.get('/requirements/:id/matches', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const allRequirements = await deps.store.listRequirements();
      const target = allRequirements.find((r) => r.id === id);
      if (!target) {
        res.status(404).json({ ok: false, message: 'Residential requirement not found.' });
        return;
      }
      const aggregates = await deps.store.listAggregates({
        segment:
          target.transactionType === 'Lease'
            ? 'Residential Rental Exchange'
            : 'Residential Resale Exchange',
      });
      const matches = matchResidentialRequirement(target, aggregates, allRequirements);
      res.json({
        ok: true,
        privateExchangeOnly: true,
        noindex: true,
        requirement: target,
        ...matches,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to match residential requirement.' });
    }
  });

  router.patch('/requirements/:id', async (req: Request, res: Response) => {
    const principal = (req as Request & { principal?: AuthenticatedPrincipal | null }).principal!;
    const id = String(req.params.id || '').trim();
    const body = (req.body ?? {}) as { status?: unknown };
    const nextStatus = body.status === 'Closed' ? 'Closed' : body.status === 'Active' ? 'Active' : null;
    if (!nextStatus) {
      res.status(400).json({ ok: false, message: 'status must be Active or Closed.' });
      return;
    }
    const existing = (await deps.store.listRequirements()).find((r) => r.id === id);
    if (!existing) {
      res.status(404).json({ ok: false, message: 'Residential requirement not found.' });
      return;
    }
    const isAdmin = ['Super Admin', 'Admin', 'Residential Manager'].includes(principal.role);
    if (!isAdmin && existing.postedByAccountId !== principal.id) {
      res.status(403).json({ ok: false, message: 'You can only update your own residential requirements.' });
      return;
    }
    const updated = deps.store.updateRequirementStatus
      ? await deps.store.updateRequirementStatus(id, nextStatus)
      : { ...existing, status: nextStatus };
    res.json({ ok: true, privateExchangeOnly: true, noindex: true, requirement: updated });
  });

  return router;
}
