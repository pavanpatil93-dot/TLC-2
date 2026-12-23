import type { Pool, PoolClient } from 'pg';
import type {
  BrokerageCommissionModel,
  ConnectorCommissionSummary,
  ConnectorCommissionTerms,
  CrmBrokeragePayment,
  CrmDealStage,
} from '../src/types/tlc.js';
import type { BrokerageAuditEntry, BrokerageLedgerStore, PersistentDealRecord } from './brokerageLedgerRoute.js';

export class BrokerageReceiptConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BrokerageReceiptConflictError';
  }
}

export const BROKER_FREE_ACTIVE_LISTING_LIMIT = 50;

export const TLC_CONNECTOR_MIN_PERCENT = 10;
export const TLC_CONNECTOR_MAX_PERCENT = 25;

export type BrokerageCollectionMode = 'INDIVIDUAL_BROKER' | 'TLC_CENTRALIZED';

export interface ConnectorCommissionInput {
  listingBrokerBrokerageInr: number;
  cooperatingBrokerBrokerageInr: number;
  agreedTlcPercent: number;
  collectionMode: BrokerageCollectionMode;
  isClosedWon?: boolean;
  listingBrokerCollected?: boolean;
  cooperatingBrokerCollected?: boolean;
}

export interface ConnectorCommissionResult {
  agreedTlcPercent: number;
  collectionMode: BrokerageCollectionMode;
  listingBrokerReceivableInr: number;
  cooperatingBrokerReceivableInr: number;
  totalTlcReceivableInr: number;
  settlementWindowWorkingDays: number;
  listingBrokerDue: boolean;
  cooperatingBrokerDue: boolean;
}

/**
 * TLC-CONNECT-MASTER-V1.1 Rules 03, 04, 15, 16:
 * - Flexible TLC Connector commission between 10% and 25%, explicitly agreed per transaction.
 * - Both participating brokers contribute the agreed TLC % from their respective brokerage earnings
 *   as separate receivables.
 * - Supports INDIVIDUAL_BROKER and TLC_CENTRALIZED collection modes.
 * - Payable within 7 working days after the respective broker receives brokerage; zero penalties.
 * - Preserves existing calculateJointDealSplit() for previously agreed 50:50 joint-deal transactions.
 */
export function calculateConnectorCommission(input: ConnectorCommissionInput): ConnectorCommissionResult {
  const {
    listingBrokerBrokerageInr,
    cooperatingBrokerBrokerageInr,
    agreedTlcPercent,
    collectionMode,
    isClosedWon = true,
    listingBrokerCollected = false,
    cooperatingBrokerCollected = false,
  } = input;

  if (!Number.isFinite(agreedTlcPercent) || agreedTlcPercent < TLC_CONNECTOR_MIN_PERCENT || agreedTlcPercent > TLC_CONNECTOR_MAX_PERCENT) {
    throw new Error(`agreedTlcPercent must be explicitly agreed between ${TLC_CONNECTOR_MIN_PERCENT}% and ${TLC_CONNECTOR_MAX_PERCENT}%.`);
  }
  if (!Number.isFinite(listingBrokerBrokerageInr) || listingBrokerBrokerageInr < 0) {
    throw new Error('listingBrokerBrokerageInr must be a finite non-negative amount.');
  }
  if (!Number.isFinite(cooperatingBrokerBrokerageInr) || cooperatingBrokerBrokerageInr < 0) {
    throw new Error('cooperatingBrokerBrokerageInr must be a finite non-negative amount.');
  }
  if (collectionMode !== 'INDIVIDUAL_BROKER' && collectionMode !== 'TLC_CENTRALIZED') {
    throw new Error('collectionMode must be INDIVIDUAL_BROKER or TLC_CENTRALIZED.');
  }

  if (!isClosedWon) {
    return {
      agreedTlcPercent,
      collectionMode,
      listingBrokerReceivableInr: 0,
      cooperatingBrokerReceivableInr: 0,
      totalTlcReceivableInr: 0,
      settlementWindowWorkingDays: 7,
      listingBrokerDue: false,
      cooperatingBrokerDue: false,
    };
  }

  const rate = agreedTlcPercent / 100;
  const listingReceivablePaise = Math.round(toPaise(listingBrokerBrokerageInr) * rate);
  const cooperatingReceivablePaise = Math.round(toPaise(cooperatingBrokerBrokerageInr) * rate);

  return {
    agreedTlcPercent,
    collectionMode,
    listingBrokerReceivableInr: toRupees(listingReceivablePaise),
    cooperatingBrokerReceivableInr: toRupees(cooperatingReceivablePaise),
    totalTlcReceivableInr: toRupees(listingReceivablePaise + cooperatingReceivablePaise),
    settlementWindowWorkingDays: 7,
    listingBrokerDue: listingBrokerCollected && listingReceivablePaise > 0,
    cooperatingBrokerDue: cooperatingBrokerCollected && cooperatingReceivablePaise > 0,
  };
}

export interface BrokerFreeListingQuotaResult {
  limit: number;
  activeCount: number;
  remainingFree: number;
  withinFreeQuota: boolean;
  canPublishFreeListing: boolean;
  requiresPaidEntitlement: boolean;
}

export function evaluateBrokerFreeListingLimit(activeListingCount: number): BrokerFreeListingQuotaResult {
  if (!Number.isInteger(activeListingCount) || activeListingCount < 0) {
    throw new Error('activeListingCount must be a non-negative integer.');
  }
  const remainingFree = Math.max(0, BROKER_FREE_ACTIVE_LISTING_LIMIT - activeListingCount);
  const withinFreeQuota = activeListingCount < BROKER_FREE_ACTIVE_LISTING_LIMIT;
  return {
    limit: BROKER_FREE_ACTIVE_LISTING_LIMIT,
    activeCount: activeListingCount,
    remainingFree,
    withinFreeQuota,
    canPublishFreeListing: withinFreeQuota,
    requiresPaidEntitlement: !withinFreeQuota,
  };
}

export interface JointDealSplitInput {
  grossBrokerageInr: number;
  approvedExpensesInr?: number;
  gstIncluded?: boolean;
  externalReferralApplied?: boolean;
  isClosedWon?: boolean;
  isFullyCollected?: boolean;
}

export interface JointDealSplitResult {
  grossBrokerageInr: number;
  approvedExpensesInr: number;
  netDistributableInr: number;
  tlcShareInr: number;
  partnerBrokerShareInr: number;
  externalReferralInr: number;
  tlcNetAfterReferralInr: number;
  gstAmountInr: number;
  totalPayableInr: number;
  settlementWindowWorkingDays: number;
  eligibleForSettlement: boolean;
}

const toPaise = (inr: number): number => Math.round((inr + Number.EPSILON) * 100);
const toRupees = (paise: number): number => Math.round(paise) / 100;

/**
 * Q037 Joint-deal split arithmetic:
 * - Zero commission on unsuccessful closure (isClosedWon === false).
 * - 50:50 net split after approved deductible expenses, computed in exact integer paise.
 * - Optional external referral: 20% of TLC's brokerage share.
 * - Settlement within 7 working days after full collection and successful closure.
 */
export function calculateJointDealSplit(input: JointDealSplitInput): JointDealSplitResult {
  const {
    grossBrokerageInr,
    approvedExpensesInr = 0,
    gstIncluded = false,
    externalReferralApplied = false,
    isClosedWon = true,
    isFullyCollected = false,
  } = input;

  if (!Number.isFinite(grossBrokerageInr) || grossBrokerageInr < 0) {
    throw new Error('grossBrokerageInr must be a finite non-negative amount.');
  }
  if (!Number.isFinite(approvedExpensesInr) || approvedExpensesInr < 0) {
    throw new Error('approvedExpensesInr must be a finite non-negative amount.');
  }

  const grossPaise = toPaise(grossBrokerageInr);
  const expensesPaise = toPaise(approvedExpensesInr);
  if (expensesPaise > grossPaise) {
    throw new Error('approvedExpensesInr cannot exceed grossBrokerageInr.');
  }

  if (!isClosedWon) {
    return {
      grossBrokerageInr: 0,
      approvedExpensesInr: 0,
      netDistributableInr: 0,
      tlcShareInr: 0,
      partnerBrokerShareInr: 0,
      externalReferralInr: 0,
      tlcNetAfterReferralInr: 0,
      gstAmountInr: 0,
      totalPayableInr: 0,
      settlementWindowWorkingDays: 7,
      eligibleForSettlement: false,
    };
  }

  const netPaise = grossPaise - expensesPaise;
  const partnerBrokerSharePaise = Math.floor(netPaise / 2);
  const tlcSharePaise = netPaise - partnerBrokerSharePaise;
  const externalReferralPaise = externalReferralApplied ? Math.round(tlcSharePaise * 0.2) : 0;
  const tlcNetAfterReferralPaise = tlcSharePaise - externalReferralPaise;
  const gstPaise = gstIncluded ? Math.round(grossPaise * 0.18) : 0;
  const totalPayablePaise = grossPaise + gstPaise;

  return {
    grossBrokerageInr: toRupees(grossPaise),
    approvedExpensesInr: toRupees(expensesPaise),
    netDistributableInr: toRupees(netPaise),
    tlcShareInr: toRupees(tlcSharePaise),
    partnerBrokerShareInr: toRupees(partnerBrokerSharePaise),
    externalReferralInr: toRupees(externalReferralPaise),
    tlcNetAfterReferralInr: toRupees(tlcNetAfterReferralPaise),
    gstAmountInr: toRupees(gstPaise),
    totalPayableInr: toRupees(totalPayablePaise),
    settlementWindowWorkingDays: 7,
    eligibleForSettlement: Boolean(isClosedWon && isFullyCollected),
  };
}

export function computeConnectorSplitSummary(deal: {
  commissionModel?: BrokerageCommissionModel;
  connectorTerms?: ConnectorCommissionTerms;
  stage?: string;
}): ConnectorCommissionSummary | undefined {
  if (deal.commissionModel !== 'CONNECTOR_FLEX' || !deal.connectorTerms) {
    return undefined;
  }
  return {
    ...deal.connectorTerms,
    ...calculateConnectorCommission({
      listingBrokerBrokerageInr: deal.connectorTerms.listingBrokerBrokerageInr,
      cooperatingBrokerBrokerageInr: deal.connectorTerms.cooperatingBrokerBrokerageInr,
      agreedTlcPercent: deal.connectorTerms.agreedTlcPercent,
      collectionMode: deal.connectorTerms.collectionMode,
      isClosedWon: String(deal.stage ?? '') !== 'Closed Lost',
      listingBrokerCollected: Boolean(deal.connectorTerms.listingBrokerCollected),
      cooperatingBrokerCollected: Boolean(deal.connectorTerms.cooperatingBrokerCollected),
    }),
  };
}

export function computeDealCommissionSplit(deal: {
  brokerageAmount: number;
  approvedExpenses?: number;
  gstIncluded?: boolean;
  isJointDeal?: boolean;
  brokerageSide?: 'Owner' | 'Client' | 'Split';
  hasExternalReferral?: boolean;
  stage?: string;
  payments?: CrmBrokeragePayment[];
}): JointDealSplitResult {
  const grossPaise = toPaise(Math.max(0, Number.isFinite(deal.brokerageAmount) ? deal.brokerageAmount : 0));
  const rawExpensePaise = toPaise(
    Math.max(0, Number.isFinite(deal.approvedExpenses) ? Number(deal.approvedExpenses) : 0),
  );
  const expensesPaise = Math.min(grossPaise, rawExpensePaise);
  const isClosedWon = deal.stage !== 'Closed Lost';
  const isSuccessfulClosure =
    deal.stage === 'Commission Collected' || deal.stage === 'Closed Won';
  const totalPayablePaise = deal.gstIncluded
    ? grossPaise + Math.round(grossPaise * 0.18)
    : grossPaise;
  const receivedPaise = Array.isArray(deal.payments)
    ? deal.payments.reduce(
        (sum, p) => sum + (Number.isFinite(p.amount) && p.amount > 0 ? toPaise(p.amount) : 0),
        0,
      )
    : 0;
  const isFullyCollected =
    Array.isArray(deal.payments) && totalPayablePaise > 0 && receivedPaise >= totalPayablePaise;

  const isJoint = Boolean(deal.isJointDeal) || deal.brokerageSide === 'Split';
  if (isJoint) {
    const split = calculateJointDealSplit({
      grossBrokerageInr: toRupees(grossPaise),
      approvedExpensesInr: toRupees(expensesPaise),
      gstIncluded: Boolean(deal.gstIncluded),
      externalReferralApplied: Boolean(deal.hasExternalReferral),
      isClosedWon,
      isFullyCollected: isSuccessfulClosure && isFullyCollected,
    });
    return split;
  }

  if (!isClosedWon) {
    return {
      grossBrokerageInr: 0,
      approvedExpensesInr: 0,
      netDistributableInr: 0,
      tlcShareInr: 0,
      partnerBrokerShareInr: 0,
      externalReferralInr: 0,
      tlcNetAfterReferralInr: 0,
      gstAmountInr: 0,
      totalPayableInr: 0,
      settlementWindowWorkingDays: 7,
      eligibleForSettlement: false,
    };
  }

  const netPaise = grossPaise - expensesPaise;
  const externalReferralPaise = deal.hasExternalReferral ? Math.round(netPaise * 0.2) : 0;
  const tlcNetAfterReferralPaise = netPaise - externalReferralPaise;
  const gstPaise = deal.gstIncluded ? Math.round(grossPaise * 0.18) : 0;

  return {
    grossBrokerageInr: toRupees(grossPaise),
    approvedExpensesInr: toRupees(expensesPaise),
    netDistributableInr: toRupees(netPaise),
    tlcShareInr: toRupees(netPaise),
    partnerBrokerShareInr: 0,
    externalReferralInr: toRupees(externalReferralPaise),
    tlcNetAfterReferralInr: toRupees(tlcNetAfterReferralPaise),
    gstAmountInr: toRupees(gstPaise),
    totalPayableInr: toRupees(grossPaise + gstPaise),
    settlementWindowWorkingDays: 7,
    eligibleForSettlement: Boolean(isSuccessfulClosure && isFullyCollected),
  };
}

export const BROKERAGE_LEDGER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.tlc_crm_deals (
  id TEXT PRIMARY KEY,
  lead_id TEXT,
  client_id TEXT,
  property_id TEXT,
  broker_id TEXT,
  client_name TEXT NOT NULL,
  property_code TEXT NOT NULL,
  project_name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  transaction TEXT NOT NULL CHECK (transaction IN ('Lease', 'Sale')),
  deal_value NUMERIC(14, 2) NOT NULL CHECK (deal_value > 0),
  brokerage_amount NUMERIC(14, 2) NOT NULL CHECK (brokerage_amount > 0),
  gst_included BOOLEAN NOT NULL DEFAULT FALSE,
  brokerage_side TEXT NOT NULL DEFAULT 'Owner' CHECK (brokerage_side IN ('Owner', 'Client', 'Split')),
  stage TEXT NOT NULL,
  expected_close_date TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  assigned_to TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  reconciled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tlc_crm_deal_receipts (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES public.tlc_crm_deals(id) ON DELETE CASCADE,
  received_at TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  side TEXT NOT NULL DEFAULT 'Owner' CHECK (side IN ('Owner', 'Client')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tlc_crm_deal_receipt_ref
  ON public.tlc_crm_deal_receipts (deal_id, LOWER(TRIM(reference)));

CREATE TABLE IF NOT EXISTS public.tlc_crm_deal_audit (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES public.tlc_crm_deals(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);
`;

function mapDealRow(
  row: Record<string, unknown>,
  payments: CrmBrokeragePayment[],
  auditHistory: BrokerageAuditEntry[],
): PersistentDealRecord {
  const createdDetails = (auditHistory.find((a) => a.action === 'deal.created')?.details ?? {}) as Record<
    string,
    unknown
  >;
  const brokerageSide = (row.brokerage_side as 'Owner' | 'Client' | 'Split') ?? 'Owner';
  const isJointDeal =
    typeof row.is_joint_deal === 'boolean'
      ? row.is_joint_deal
      : createdDetails.isJointDeal !== undefined
        ? Boolean(createdDetails.isJointDeal)
        : brokerageSide === 'Split';
  const coBrokerId =
    typeof row.co_broker_id === 'string' && row.co_broker_id.trim()
      ? row.co_broker_id
      : typeof createdDetails.coBrokerId === 'string' && createdDetails.coBrokerId.trim()
        ? createdDetails.coBrokerId
        : undefined;
  const coBrokerName =
    typeof row.co_broker_name === 'string' && row.co_broker_name.trim()
      ? row.co_broker_name
      : typeof createdDetails.coBrokerName === 'string' && createdDetails.coBrokerName.trim()
        ? createdDetails.coBrokerName
        : undefined;
  const approvedExpensesRaw =
    row.approved_expenses !== undefined
      ? Number(row.approved_expenses)
      : Number(createdDetails.approvedExpenses ?? 0);
  const approvedExpenses =
    Number.isFinite(approvedExpensesRaw) && approvedExpensesRaw >= 0 ? approvedExpensesRaw : 0;
  const hasExternalReferral =
    typeof row.has_external_referral === 'boolean'
      ? row.has_external_referral
      : Boolean(createdDetails.hasExternalReferral);
  const rawCommissionModel =
    typeof createdDetails.commissionModel === 'string'
      ? createdDetails.commissionModel
      : isJointDeal
        ? 'JOINT_50_50'
        : 'STANDARD';
  const commissionModel: BrokerageCommissionModel =
    rawCommissionModel === 'CONNECTOR_FLEX'
      ? 'CONNECTOR_FLEX'
      : rawCommissionModel === 'JOINT_50_50'
        ? 'JOINT_50_50'
        : 'STANDARD';

  let connectorTerms: ConnectorCommissionTerms | undefined;
  if (
    commissionModel === 'CONNECTOR_FLEX' &&
    createdDetails.connectorTerms &&
    typeof createdDetails.connectorTerms === 'object'
  ) {
    const baseTerms = createdDetails.connectorTerms as Partial<ConnectorCommissionTerms>;
    const latestCollection = [...auditHistory]
      .reverse()
      .find((a) => a.action === 'deal.connector_collection_updated')?.details as
      | { listingBrokerCollected?: boolean; cooperatingBrokerCollected?: boolean }
      | undefined;
    if (
      typeof baseTerms.agreedTlcPercent === 'number' &&
      (baseTerms.collectionMode === 'INDIVIDUAL_BROKER' || baseTerms.collectionMode === 'TLC_CENTRALIZED') &&
      typeof baseTerms.listingBrokerBrokerageInr === 'number' &&
      typeof baseTerms.cooperatingBrokerBrokerageInr === 'number'
    ) {
      connectorTerms = {
        agreedTlcPercent: baseTerms.agreedTlcPercent,
        collectionMode: baseTerms.collectionMode,
        listingBrokerBrokerageInr: baseTerms.listingBrokerBrokerageInr,
        cooperatingBrokerBrokerageInr: baseTerms.cooperatingBrokerBrokerageInr,
        listingBrokerCollected:
          typeof latestCollection?.listingBrokerCollected === 'boolean'
            ? latestCollection.listingBrokerCollected
            : Boolean(baseTerms.listingBrokerCollected),
        cooperatingBrokerCollected:
          typeof latestCollection?.cooperatingBrokerCollected === 'boolean'
            ? latestCollection.cooperatingBrokerCollected
            : Boolean(baseTerms.cooperatingBrokerCollected),
      };
    }
  }

  const mapped: PersistentDealRecord = {
    id: String(row.id),
    leadId: row.lead_id ? String(row.lead_id) : undefined,
    clientId: row.client_id ? String(row.client_id) : undefined,
    propertyId: row.property_id ? String(row.property_id) : undefined,
    brokerId: row.broker_id ? String(row.broker_id) : undefined,
    clientName: String(row.client_name),
    propertyCode: String(row.property_code),
    projectName: String(row.project_name),
    location: String(row.location ?? ''),
    transaction: row.transaction === 'Sale' ? 'Sale' : 'Lease',
    dealValue: Number(row.deal_value),
    brokerageAmount: Number(row.brokerage_amount),
    gstIncluded: Boolean(row.gst_included),
    brokerageSide,
    isJointDeal,
    commissionModel,
    ...(connectorTerms ? { connectorTerms } : {}),
    coBrokerId,
    coBrokerName,
    approvedExpenses,
    hasExternalReferral,
    payments,
    stage: String(row.stage) as CrmDealStage,
    expectedCloseDate: String(row.expected_close_date),
    ownerName: String(row.owner_name ?? ''),
    assignedTo: String(row.assigned_to ?? ''),
    notes: String(row.notes ?? ''),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    auditHistory,
  };
  mapped.commissionSplit = computeDealCommissionSplit(mapped);
  mapped.connectorSplit = computeConnectorSplitSummary(mapped);
  return mapped;
}

export async function ensureBrokerageLedgerSchema(pool: Pool): Promise<void> {
  await pool.query(BROKERAGE_LEDGER_SCHEMA_SQL);
}

export function createPostgresBrokerageLedgerStore(pool: Pool): BrokerageLedgerStore {
  const loadDealDetails = async (client: Pool | PoolClient, dealId: string) => {
    const [receiptsRes, auditRes] = await Promise.all([
      client.query(
        'SELECT id, received_at, amount, reference, recorded_by, side FROM public.tlc_crm_deal_receipts WHERE deal_id = $1 ORDER BY created_at ASC',
        [dealId],
      ),
      client.query(
        'SELECT id, deal_id, action, actor_id, actor_role, timestamp, details FROM public.tlc_crm_deal_audit WHERE deal_id = $1 ORDER BY timestamp ASC',
        [dealId],
      ),
    ]);
    const payments: CrmBrokeragePayment[] = receiptsRes.rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      receivedAt: String(r.received_at),
      amount: Number(r.amount),
      reference: String(r.reference),
      recordedBy: String(r.recorded_by),
      side: r.side === 'Client' ? 'Client' : 'Owner',
    }));
    const auditHistory: BrokerageAuditEntry[] = auditRes.rows.map((a: Record<string, unknown>) => ({
      id: String(a.id),
      dealId: String(a.deal_id),
      action: a.action as BrokerageAuditEntry['action'],
      actorId: String(a.actor_id),
      actorRole: String(a.actor_role),
      timestamp: a.timestamp instanceof Date ? a.timestamp.toISOString() : String(a.timestamp),
      details: (a.details as Record<string, unknown>) ?? {},
    }));
    return { payments, auditHistory };
  };

  return {
    async listDeals(): Promise<PersistentDealRecord[]> {
      const dealsRes = await pool.query('SELECT * FROM public.tlc_crm_deals ORDER BY updated_at DESC');
      const results: PersistentDealRecord[] = [];
      for (const row of dealsRes.rows) {
        const { payments, auditHistory } = await loadDealDetails(pool, String(row.id));
        results.push(mapDealRow(row, payments, auditHistory));
      }
      return results;
    },

    async getDeal(id: string): Promise<PersistentDealRecord | null> {
      const dealsRes = await pool.query('SELECT * FROM public.tlc_crm_deals WHERE id = $1', [id]);
      if (dealsRes.rows.length === 0) return null;
      const { payments, auditHistory } = await loadDealDetails(pool, id);
      return mapDealRow(dealsRes.rows[0], payments, auditHistory);
    },

    async saveDeal(deal: PersistentDealRecord): Promise<PersistentDealRecord> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO public.tlc_crm_deals (
            id, lead_id, client_id, property_id, broker_id, client_name, property_code,
            project_name, location, transaction, deal_value, brokerage_amount, gst_included,
            brokerage_side, stage, expected_close_date, owner_name, assigned_to, notes, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
          ON CONFLICT (id) DO UPDATE SET
            stage = EXCLUDED.stage,
            notes = EXCLUDED.notes,
            updated_at = EXCLUDED.updated_at`,
          [
            deal.id,
            deal.leadId ?? null,
            deal.clientId ?? null,
            deal.propertyId ?? null,
            deal.brokerId ?? null,
            deal.clientName,
            deal.propertyCode,
            deal.projectName,
            deal.location,
            deal.transaction,
            deal.dealValue,
            deal.brokerageAmount,
            deal.gstIncluded,
            deal.brokerageSide ?? 'Owner',
            deal.stage,
            deal.expectedCloseDate,
            deal.ownerName,
            deal.assignedTo,
            deal.notes,
            deal.updatedAt,
          ],
        );

        // Lock parent deal row across concurrent multi-process receipt writers
        const lockedDeal = await client.query<{
          brokerage_amount: string;
          gst_included: boolean;
        }>(
          'SELECT brokerage_amount, gst_included FROM public.tlc_crm_deals WHERE id = $1 FOR UPDATE',
          [deal.id],
        );
        const authoritativeDeal = lockedDeal.rows[0] ?? {
          brokerage_amount: deal.brokerageAmount,
          gst_included: deal.gstIncluded,
        };

        const existingReceiptIdsRes = await client.query<{ id: string }>(
          'SELECT id FROM public.tlc_crm_deal_receipts WHERE deal_id = $1',
          [deal.id],
        );
        const existingReceiptIds = new Set(existingReceiptIdsRes.rows.map((r) => r.id));

        for (const p of deal.payments ?? []) {
          if (existingReceiptIds.has(p.id)) continue;
          try {
            await client.query(
              `INSERT INTO public.tlc_crm_deal_receipts (id, deal_id, received_at, amount, reference, recorded_by, side)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [p.id, deal.id, p.receivedAt, p.amount, p.reference, p.recordedBy, p.side === 'Client' ? 'Client' : 'Owner'],
            );
          } catch (pgErr: any) {
            if (pgErr?.code === '23505') {
              throw new BrokerageReceiptConflictError(
                'Duplicate receipt reference already exists for this deal.',
              );
            }
            throw pgErr;
          }
        }

        // Enforce database-level overpayment ceiling across concurrent writers
        const sumRes = await client.query<{ total: string }>(
          'SELECT COALESCE(SUM(amount), 0)::text AS total FROM public.tlc_crm_deal_receipts WHERE deal_id = $1',
          [deal.id],
        );
        const dbTotalReceived = Number(sumRes.rows[0]?.total ?? 0);
        const declaredTotalReceived = (deal.payments ?? []).reduce(
          (acc, p) => acc + (Number.isFinite(p.amount) && p.amount > 0 ? Number(p.amount) : 0),
          0,
        );
        const totalReceived = Math.max(dbTotalReceived, declaredTotalReceived);
        const baseBrokerage = Number(authoritativeDeal.brokerage_amount);
        const totalPayable = authoritativeDeal.gst_included
          ? Math.round(baseBrokerage * 1.18 * 100) / 100
          : baseBrokerage;
        if (totalReceived > totalPayable + 0.01) {
          throw new BrokerageReceiptConflictError(
            'OVERPAYMENT_NOT_ALLOWED: Receipt exceeds outstanding brokerage payable.',
          );
        }

        for (const a of deal.auditHistory ?? []) {
          await client.query(
            `INSERT INTO public.tlc_crm_deal_audit (id, deal_id, action, actor_id, actor_role, timestamp, details)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [a.id, deal.id, a.action, a.actorId, a.actorRole, a.timestamp, JSON.stringify(a.details)],
          );
        }

        const { payments, auditHistory } = await loadDealDetails(client, deal.id);
        const refreshedDealRes = await client.query(
          'SELECT * FROM public.tlc_crm_deals WHERE id = $1',
          [deal.id],
        );
        await client.query('COMMIT');
        if (!refreshedDealRes.rows[0]) {
          const fallbackPayments = payments.length > 0 ? payments : (deal.payments ?? []);
          const fallbackAudit = auditHistory.length > 0 ? auditHistory : (deal.auditHistory ?? []);
          return {
            ...deal,
            payments: fallbackPayments,
            auditHistory: fallbackAudit,
            commissionSplit: computeDealCommissionSplit({ ...deal, payments: fallbackPayments }),
          };
        }
        return mapDealRow(refreshedDealRes.rows[0], payments, auditHistory);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
