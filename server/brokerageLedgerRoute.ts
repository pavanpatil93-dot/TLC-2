import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';
import type {
  BrokerageCommissionModel,
  ConnectorCommissionSummary,
  ConnectorCommissionTerms,
  CrmBrokeragePayment,
  CrmDealItem,
  CrmDealStage,
} from '../src/types/tlc.js';
import { summarizeBrokerageLedger, validateBrokerageReceipt } from '../src/utils/brokerageLedger.js';
import {
  BrokerageReceiptConflictError,
  TLC_CONNECTOR_MAX_PERCENT,
  TLC_CONNECTOR_MIN_PERCENT,
  computeConnectorSplitSummary,
  computeDealCommissionSplit,
  type BrokerageCollectionMode,
  type JointDealSplitResult,
} from './brokerageLedgerPostgres.js';

export interface BrokerageAuditEntry {
  id: string;
  dealId: string;
  action:
    | 'deal.created'
    | 'deal.stage_updated'
    | 'receipt.recorded'
    | 'deal.reconciled'
    | 'deal.connector_collection_updated';
  actorId: string;
  actorRole: string;
  timestamp: string;
  details: Record<string, unknown>;
}

export interface PersistentDealRecord extends CrmDealItem {
  brokerId?: string;
  clientId?: string;
  brokerageSide?: 'Owner' | 'Client' | 'Split';
  isJointDeal?: boolean;
  coBrokerId?: string;
  coBrokerName?: string;
  approvedExpenses?: number;
  hasExternalReferral?: boolean;
  commissionModel?: BrokerageCommissionModel;
  connectorTerms?: ConnectorCommissionTerms;
  connectorSplit?: ConnectorCommissionSummary;
  commissionSplit?: JointDealSplitResult;
  auditHistory: BrokerageAuditEntry[];
}

export interface BrokerageLedgerPrincipal {
  userId?: string;
  role: UserRole;
  status?: string;
  tokenVerified?: boolean;
}

const ALLOWED_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL_MANAGER,
  UserRole.SALES_EXECUTIVE,
]);

export function canManageBrokerageLedger(principal: BrokerageLedgerPrincipal | null | undefined): boolean {
  if (!principal || principal.tokenVerified !== true) return false;
  if (principal.status !== 'Active' || !principal.userId?.trim()) return false;
  return ALLOWED_ROLES.has(principal.role);
}

export function isActiveBrokerParticipant(principal: BrokerageLedgerPrincipal | null | undefined): boolean {
  if (!principal || principal.tokenVerified !== true) return false;
  if (principal.status !== 'Active' || !principal.userId?.trim()) return false;
  return principal.role === UserRole.BROKER;
}

function isDealOwnedByBroker(deal: PersistentDealRecord, brokerUserId: string): boolean {
  return (
    deal.brokerId === brokerUserId ||
    deal.coBrokerId === brokerUserId ||
    deal.assignedTo === brokerUserId
  );
}

function redactDealForBroker(deal: PersistentDealRecord): PersistentDealRecord {
  const copy = structuredClone(deal);
  if (copy.commissionSplit) {
    copy.commissionSplit = {
      ...copy.commissionSplit,
      tlcNetAfterReferralInr: 0,
    };
  }
  return copy;
}

function withCommissionSplit(deal: PersistentDealRecord): PersistentDealRecord {
  const connectorSplit = computeConnectorSplitSummary(deal);
  return {
    ...deal,
    commissionSplit: computeDealCommissionSplit(deal),
    ...(connectorSplit ? { connectorSplit } : {}),
  };
}

const VALID_DEAL_STAGES = new Set<string>([
  'LOI / Token',
  'Draft Agreement',
  'Registration',
  'Brokerage Billed',
  'Commission Collected',
  'Site Visit',
  'Offer',
  'Negotiation',
  'Token',
  'LOI',
  'MOU',
  'Agreement',
  'Closed Won',
  'Closed Lost',
]);

export interface BrokerageLedgerStore {
  listDeals(): Promise<PersistentDealRecord[]>;
  getDeal(id: string): Promise<PersistentDealRecord | null>;
  saveDeal(deal: PersistentDealRecord): Promise<PersistentDealRecord>;
}

export function createInMemoryBrokerageLedgerStore(initial: PersistentDealRecord[] = []): BrokerageLedgerStore {
  const map = new Map<string, PersistentDealRecord>();
  for (const d of initial) map.set(d.id, structuredClone(d));
  return {
    async listDeals() {
      return Array.from(map.values()).map((d) => structuredClone(d));
    },
    async getDeal(id: string) {
      const found = map.get(id);
      return found ? structuredClone(found) : null;
    },
    async saveDeal(deal: PersistentDealRecord) {
      const copy = structuredClone(deal);
      map.set(copy.id, copy);
      return structuredClone(copy);
    },
  };
}

export interface CreateBrokerageLedgerRouterDeps {
  store: BrokerageLedgerStore | null;
  getPrincipal: (req: Request) => BrokerageLedgerPrincipal | null;
}

export function createBrokerageLedgerRouter(deps: CreateBrokerageLedgerRouterDeps): Router {
  const router = Router();
  const dealLocks = new Map<string, Promise<void>>();

  const withDealLock = async <T>(dealId: string, fn: () => Promise<T>): Promise<T> => {
    const prev = dealLocks.get(dealId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => { release = res; });
    dealLocks.set(dealId, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (dealLocks.get(dealId) === next) dealLocks.delete(dealId);
    }
  };

  const requireLedgerAccess = (
    req: Request,
    res: Response,
    allowBrokerSelf = false,
  ): (BrokerageLedgerPrincipal & { isBrokerScoped: boolean }) | null => {
    res.set('Cache-Control', 'private, no-store');
    const principal = deps.getPrincipal(req);
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    const isStaff = canManageBrokerageLedger(principal);
    const isBroker = allowBrokerSelf && isActiveBrokerParticipant(principal);
    if (!isStaff && !isBroker) {
      res.status(403).json({ error: 'Insufficient permissions for brokerage ledger.' });
      return null;
    }
    if (!deps.store) {
      res.status(503).json({
        ok: false,
        code: 'LEDGER_DB_REQUIRED',
        error: 'Persistent PostgreSQL brokerage ledger store is unavailable.',
      });
      return null;
    }
    return { ...principal, isBrokerScoped: !isStaff && isBroker };
  };

  const safe = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (err: any) {
      if (res.headersSent) return;
      if (err instanceof BrokerageReceiptConflictError) {
        res.status(400).json({ error: err.message });
        return;
      }
      const code = typeof err?.code === 'string' ? err.code : '';
      if (code === 'LEDGER_CONFLICT' || code === '23505') {
        res.status(409).json({
          ok: false,
          code: 'LEDGER_CONFLICT',
          error: 'Ledger changed. Refresh and verify receipts before retrying.',
        });
        return;
      }
      res.status(503).json({
        ok: false,
        code: 'LEDGER_STORAGE_UNAVAILABLE',
        error: 'Persistent brokerage ledger storage is unavailable. No write was confirmed.',
      });
    }
  };

  router.get('/deals', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res, false);
    if (!principal) return;
    let deals = (await deps.store!.listDeals()).map(withCommissionSplit);
    if (principal.isBrokerScoped && principal.userId) {
      deals = deals
        .filter((d) => isDealOwnedByBroker(d, principal.userId!))
        .map(redactDealForBroker);
    }
    const summary = summarizeBrokerageLedger(deals);
    res.json({ deals, summary });
  }));

  router.get('/deals/mine', safe(async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = deps.getPrincipal(req);
    if (!principal) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (
      principal.tokenVerified !== true ||
      principal.status !== 'Active' ||
      !principal.userId?.trim() ||
      (principal.role !== UserRole.BROKER && !canManageBrokerageLedger(principal))
    ) {
      res.status(403).json({ ok: false, message: 'Active verified Broker or staff account required.' });
      return;
    }
    if (!deps.store) {
      res.status(503).json({
        ok: false,
        code: 'LEDGER_DB_REQUIRED',
        message: 'Persistent PostgreSQL brokerage ledger store is unavailable.',
      });
      return;
    }
    const userId = principal.userId.trim();
    const isStaff = canManageBrokerageLedger(principal);
    const allDeals = (await deps.store.listDeals()).map(withCommissionSplit);
    const scopedDeals = isStaff
      ? allDeals
      : allDeals
          .filter((d) => d.brokerId === userId || d.coBrokerId === userId)
          .map((d) => {
            const { auditHistory: _audit, commissionSplit, ...rest } = d;
            if (!commissionSplit) return { ...rest, auditHistory: [] };
            const {
              externalReferralInr: _ext,
              tlcNetAfterReferralInr: _net,
              ...safeSplit
            } = commissionSplit;
            return {
              ...rest,
              auditHistory: [],
              commissionSplit: {
                ...safeSplit,
                externalReferralInr: 0,
                tlcNetAfterReferralInr: 0,
              },
            };
          });
    const summary = summarizeBrokerageLedger(scopedDeals);
    res.json({ ok: true, data: { deals: scopedDeals, summary } });
  }));

  router.post('/deals', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res, true);
    if (!principal) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
    const propertyCode = typeof body.propertyCode === 'string' ? body.propertyCode.trim() : '';
    const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    const transaction = body.transaction === 'Lease' || body.transaction === 'Sale' ? body.transaction : null;
    const dealValue = typeof body.dealValue === 'number' ? body.dealValue : Number(body.dealValue);
    const brokerageAmount = typeof body.brokerageAmount === 'number' ? body.brokerageAmount : Number(body.brokerageAmount);
    const expectedCloseDate = typeof body.expectedCloseDate === 'string' ? body.expectedCloseDate.trim() : '';

    if (!clientName || !propertyCode || !projectName || !transaction) {
      res.status(400).json({ error: 'clientName, propertyCode, projectName, and transaction (Lease|Sale) are required.' });
      return;
    }
    if (!Number.isFinite(dealValue) || dealValue <= 0) {
      res.status(400).json({ error: 'Explicit positive dealValue is required. Never fabricate transaction amounts.' });
      return;
    }
    if (!Number.isFinite(brokerageAmount) || brokerageAmount <= 0) {
      res.status(400).json({ error: 'Explicit positive brokerageAmount is required. Never fabricate brokerage.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedCloseDate)) {
      res.status(400).json({ error: 'Explicit expectedCloseDate (YYYY-MM-DD) is required.' });
      return;
    }

    const brokerageSide: 'Owner' | 'Client' | 'Split' =
      body.brokerageSide === 'Owner' || body.brokerageSide === 'Client' || body.brokerageSide === 'Split'
        ? body.brokerageSide
        : 'Owner';
    const rawModel = typeof body.commissionModel === 'string' ? body.commissionModel.trim() : '';
    const commissionModel: BrokerageCommissionModel =
      rawModel === 'CONNECTOR_FLEX'
        ? 'CONNECTOR_FLEX'
        : rawModel === 'JOINT_50_50' || Boolean(body.isJointDeal) || brokerageSide === 'Split'
          ? 'JOINT_50_50'
          : 'STANDARD';
    const isJointDeal = commissionModel === 'JOINT_50_50';
    const hasExternalReferral = Boolean(body.hasExternalReferral);
    const rawExpenses =
      body.approvedExpenses === undefined || body.approvedExpenses === '' ? 0 : Number(body.approvedExpenses);
    if (!Number.isFinite(rawExpenses) || rawExpenses < 0 || rawExpenses > brokerageAmount) {
      res.status(400).json({ error: 'approvedExpenses must be between 0 and brokerageAmount.' });
      return;
    }

    let connectorTerms: ConnectorCommissionTerms | undefined;
    if (commissionModel === 'CONNECTOR_FLEX') {
      const rawTerms = (body.connectorTerms ?? body) as Record<string, unknown>;
      const agreedTlcPercent = Number(rawTerms.agreedTlcPercent);
      const collectionMode = rawTerms.collectionMode as BrokerageCollectionMode;
      const listingBrokerBrokerageInr = Number(rawTerms.listingBrokerBrokerageInr);
      const cooperatingBrokerBrokerageInr = Number(rawTerms.cooperatingBrokerBrokerageInr);
      if (
        !Number.isFinite(agreedTlcPercent) ||
        agreedTlcPercent < TLC_CONNECTOR_MIN_PERCENT ||
        agreedTlcPercent > TLC_CONNECTOR_MAX_PERCENT
      ) {
        res.status(400).json({
          error: `agreedTlcPercent must be between ${TLC_CONNECTOR_MIN_PERCENT}% and ${TLC_CONNECTOR_MAX_PERCENT}%.`,
        });
        return;
      }
      if (collectionMode !== 'INDIVIDUAL_BROKER' && collectionMode !== 'TLC_CENTRALIZED') {
        res.status(400).json({ error: 'collectionMode must be INDIVIDUAL_BROKER or TLC_CENTRALIZED.' });
        return;
      }
      if (
        !Number.isFinite(listingBrokerBrokerageInr) ||
        listingBrokerBrokerageInr < 0 ||
        !Number.isFinite(cooperatingBrokerBrokerageInr) ||
        cooperatingBrokerBrokerageInr < 0 ||
        listingBrokerBrokerageInr + cooperatingBrokerBrokerageInr <= 0
      ) {
        res.status(400).json({
          error: 'Explicit non-negative listing and cooperating broker brokerage amounts (> 0 combined) are required.',
        });
        return;
      }
      connectorTerms = {
        agreedTlcPercent,
        collectionMode,
        listingBrokerBrokerageInr,
        cooperatingBrokerBrokerageInr,
        listingBrokerCollected: Boolean(rawTerms.listingBrokerCollected),
        cooperatingBrokerCollected: Boolean(rawTerms.cooperatingBrokerCollected),
      };
    }

    const coBrokerId = typeof body.coBrokerId === 'string' ? body.coBrokerId.trim() || undefined : undefined;
    const coBrokerName = typeof body.coBrokerName === 'string' ? body.coBrokerName.trim() || undefined : undefined;

    const now = new Date().toISOString();
    const id = `deal_${crypto.randomUUID()}`;
    const stageRaw = typeof body.stage === 'string' ? body.stage : 'LOI / Token';
    const stage = (VALID_DEAL_STAGES.has(stageRaw) ? stageRaw : 'LOI / Token') as CrmDealStage;

    const deal: PersistentDealRecord = {
      id,
      leadId: typeof body.leadId === 'string' ? body.leadId.trim() || undefined : undefined,
      clientId: typeof body.clientId === 'string' ? body.clientId.trim() || undefined : undefined,
      propertyId: typeof body.propertyId === 'string' ? body.propertyId.trim() || undefined : undefined,
      brokerId: principal.isBrokerScoped
        ? principal.userId
        : (typeof body.brokerId === 'string' ? body.brokerId.trim() || undefined : undefined),
      clientName,
      propertyCode,
      projectName,
      location,
      transaction,
      dealValue,
      brokerageAmount,
      gstIncluded: Boolean(body.gstIncluded),
      brokerageSide,
      isJointDeal,
      commissionModel,
      ...(connectorTerms ? { connectorTerms } : {}),
      coBrokerId,
      coBrokerName,
      approvedExpenses: rawExpenses,
      hasExternalReferral,
      payments: [],
      stage,
      expectedCloseDate,
      ownerName: typeof body.ownerName === 'string' ? body.ownerName.trim() : '',
      assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo.trim() : (principal.userId ?? 'TLC'),
      notes: typeof body.notes === 'string' ? body.notes.trim() : '',
      updatedAt: now,
      auditHistory: [
        {
          id: `audit_${crypto.randomUUID()}`,
          dealId: id,
          action: 'deal.created',
          actorId: principal.userId ?? 'unknown',
          actorRole: principal.role,
          timestamp: now,
          details: {
            leadId: body.leadId ?? null,
            propertyId: body.propertyId ?? null,
            dealValue,
            brokerageAmount,
            isJointDeal,
            commissionModel,
            ...(connectorTerms ? { connectorTerms } : {}),
            coBrokerId: coBrokerId ?? null,
            coBrokerName: coBrokerName ?? null,
            approvedExpenses: rawExpenses,
            hasExternalReferral,
          },
        },
      ],
    };

    const saved = withCommissionSplit(await deps.store!.saveDeal(deal));
    res.status(201).json({ deal: principal.isBrokerScoped ? redactDealForBroker(saved) : saved });
  }));

  router.patch('/deals/:dealId/stage', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res, true);
    if (!principal) return;

    const deal = await deps.store!.getDeal(String(req.params.dealId));
    if (!deal) {
      res.status(404).json({ error: 'Deal not found.' });
      return;
    }
    if (principal.isBrokerScoped && (!principal.userId || !isDealOwnedByBroker(deal, principal.userId))) {
      res.status(403).json({ error: 'You can only update stages on your own deals.' });
      return;
    }

    const stage = typeof req.body?.stage === 'string' ? req.body.stage.trim() : '';
    if (!VALID_DEAL_STAGES.has(stage)) {
      res.status(400).json({ error: 'Invalid deal stage.' });
      return;
    }

    const now = new Date().toISOString();
    const previousStage = deal.stage;
    deal.stage = stage as CrmDealStage;
    deal.updatedAt = now;
    deal.auditHistory.push({
      id: `audit_${crypto.randomUUID()}`,
      dealId: deal.id,
      action: 'deal.stage_updated',
      actorId: principal.userId ?? 'unknown',
      actorRole: principal.role,
      timestamp: now,
      details: { previousStage, nextStage: stage },
    });

    const saved = withCommissionSplit(await deps.store!.saveDeal(deal));
    res.json({ deal: principal.isBrokerScoped ? redactDealForBroker(saved) : saved });
  }));

  router.post('/deals/:dealId/receipts', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res, true);
    if (!principal) return;

    const dealId = String(req.params.dealId);
    await withDealLock(dealId, async () => {
      const deal = await deps.store!.getDeal(dealId);
      if (!deal) {
        res.status(404).json({ error: 'Deal not found.' });
        return;
      }
      if (principal.isBrokerScoped && (!principal.userId || !isDealOwnedByBroker(deal, principal.userId))) {
        res.status(403).json({ error: 'You can only record receipts on your own deals.' });
        return;
      }
      if (String(deal.stage) === 'Closed Lost') {
        res.status(400).json({ error: 'Cannot record brokerage receipt on an unsuccessful (Closed Lost) deal.' });
        return;
      }

      const amount = typeof req.body?.amount === 'number' ? req.body.amount : Number(req.body?.amount);
      const receivedAt = typeof req.body?.receivedAt === 'string' ? req.body.receivedAt.trim() : '';
      const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';

      const validation = validateBrokerageReceipt(deal, { amount, receivedAt, reference });
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const now = new Date().toISOString();
      const side: 'Owner' | 'Client' = req.body?.side === 'Client' ? 'Client' : 'Owner';
      const payment: CrmBrokeragePayment = {
        id: `rcpt_${crypto.randomUUID()}`,
        receivedAt,
        amount,
        reference,
        recordedBy: principal.userId ?? principal.role,
        side,
      };

      deal.payments = [...(deal.payments ?? []), payment];
      deal.updatedAt = now;
      deal.auditHistory.push({
        id: `audit_${crypto.randomUUID()}`,
        dealId: deal.id,
        action: 'receipt.recorded',
        actorId: principal.userId ?? 'unknown',
        actorRole: principal.role,
        timestamp: now,
        details: {
          paymentId: payment.id,
          amount,
          receivedAt,
          reference,
          side,
        },
      });

      const saved = withCommissionSplit(await deps.store!.saveDeal(deal));
      const outDeal = principal.isBrokerScoped ? redactDealForBroker(saved) : saved;
      const summary = summarizeBrokerageLedger([outDeal]);
      res.status(201).json({ deal: outDeal, payment, summary });
    });
  }));

  router.patch('/deals/:dealId/connector-collection', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res);
    if (!principal) return;

    const dealId = String(req.params.dealId);
    await withDealLock(dealId, async () => {
      const deal = await deps.store!.getDeal(dealId);
      if (!deal) {
        res.status(404).json({ error: 'Deal not found.' });
        return;
      }
      if (deal.commissionModel !== 'CONNECTOR_FLEX' || !deal.connectorTerms) {
        res.status(400).json({ error: 'Deal does not use TLC Connector flexible commission terms.' });
        return;
      }
      if (String(deal.stage) === 'Closed Lost') {
        res.status(400).json({ error: 'Cannot update broker collection status on a Closed Lost deal.' });
        return;
      }
      const hasListing = typeof req.body?.listingBrokerCollected === 'boolean';
      const hasCoop = typeof req.body?.cooperatingBrokerCollected === 'boolean';
      if (!hasListing && !hasCoop) {
        res.status(400).json({ error: 'Provide listingBrokerCollected and/or cooperatingBrokerCollected boolean.' });
        return;
      }

      const nextTerms: ConnectorCommissionTerms = {
        ...deal.connectorTerms,
        ...(hasListing ? { listingBrokerCollected: Boolean(req.body.listingBrokerCollected) } : {}),
        ...(hasCoop ? { cooperatingBrokerCollected: Boolean(req.body.cooperatingBrokerCollected) } : {}),
      };
      const now = new Date().toISOString();
      deal.connectorTerms = nextTerms;
      deal.updatedAt = now;
      deal.auditHistory.push({
        id: `audit_${crypto.randomUUID()}`,
        dealId: deal.id,
        action: 'deal.connector_collection_updated',
        actorId: principal.userId ?? 'unknown',
        actorRole: principal.role,
        timestamp: now,
        details: {
          listingBrokerCollected: Boolean(nextTerms.listingBrokerCollected),
          cooperatingBrokerCollected: Boolean(nextTerms.cooperatingBrokerCollected),
        },
      });

      const saved = withCommissionSplit(await deps.store!.saveDeal(deal));
      res.json({ deal: saved });
    });
  }));

  router.post('/deals/:dealId/reconcile', safe(async (req: Request, res: Response) => {
    const principal = requireLedgerAccess(req, res);
    if (!principal) return;

    const deal = await deps.store!.getDeal(String(req.params.dealId));
    if (!deal) {
      res.status(404).json({ error: 'Deal not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (!Array.isArray(deal.payments)) {
      deal.payments = [];
    }
    deal.updatedAt = now;
    deal.auditHistory.push({
      id: `audit_${crypto.randomUUID()}`,
      dealId: deal.id,
      action: 'deal.reconciled',
      actorId: principal.userId ?? 'unknown',
      actorRole: principal.role,
      timestamp: now,
      details: { note: typeof req.body?.note === 'string' ? req.body.note.trim() : 'Reconciled without assumed receipts' },
    });

    const saved = withCommissionSplit(await deps.store!.saveDeal(deal));
    res.json({ deal: saved, summary: summarizeBrokerageLedger([saved]) });
  }));

  router.get('/deals/:dealId/audit', safe(async (req: Request, res: Response) => {
    if (!requireLedgerAccess(req, res)) return;
    const deal = await deps.store!.getDeal(String(req.params.dealId));
    if (!deal) {
      res.status(404).json({ error: 'Deal not found.' });
      return;
    }
    res.json({ dealId: deal.id, auditHistory: deal.auditHistory });
  }));

  return router;
}
