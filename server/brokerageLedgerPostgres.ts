import type { Pool, PoolClient } from 'pg';
import { validateBrokerageReceipt } from '../src/utils/brokerageLedger.js';
import type { CrmBrokeragePayment, CrmDealStage } from '../src/types/tlc.js';
import type { BrokerageAuditEntry, BrokerageLedgerStore, PersistentDealRecord } from './brokerageLedgerRoute.js';

export const BROKERAGE_LEDGER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_crm_deals (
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

CREATE TABLE IF NOT EXISTS tlc_crm_deal_receipts (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES tlc_crm_deals(id) ON DELETE CASCADE,
  received_at TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  side TEXT NOT NULL DEFAULT 'Owner' CHECK (side IN ('Owner', 'Client')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tlc_crm_deal_receipt_ref
  ON tlc_crm_deal_receipts (deal_id, LOWER(TRIM(reference)));

CREATE TABLE IF NOT EXISTS tlc_crm_deal_audit (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES tlc_crm_deals(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE tlc_crm_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_crm_deal_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_crm_deal_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tlc_crm_deals, tlc_crm_deal_receipts, tlc_crm_deal_audit FROM PUBLIC, anon, authenticated;
`;

function mapDealRow(
  row: Record<string, unknown>,
  payments: CrmBrokeragePayment[],
  auditHistory: BrokerageAuditEntry[],
): PersistentDealRecord {
  return {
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
    brokerageSide: (row.brokerage_side as 'Owner' | 'Client' | 'Split') ?? 'Owner',
    payments,
    stage: String(row.stage) as CrmDealStage,
    expectedCloseDate: String(row.expected_close_date),
    ownerName: String(row.owner_name ?? ''),
    assignedTo: String(row.assigned_to ?? ''),
    notes: String(row.notes ?? ''),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    auditHistory,
  };
}

export async function ensureBrokerageLedgerSchema(pool: Pool): Promise<void> {
  await pool.query(BROKERAGE_LEDGER_SCHEMA_SQL);
}

export function createPostgresBrokerageLedgerStore(pool: Pool): BrokerageLedgerStore {
  const loadDealDetails = async (client: Pool | PoolClient, dealId: string) => {
    const [receiptsRes, auditRes] = await Promise.all([
      client.query(
        'SELECT id, received_at, amount, reference, recorded_by, side FROM tlc_crm_deal_receipts WHERE deal_id = $1 ORDER BY created_at ASC',
        [dealId],
      ),
      client.query(
        'SELECT id, deal_id, action, actor_id, actor_role, timestamp, details FROM tlc_crm_deal_audit WHERE deal_id = $1 ORDER BY timestamp ASC',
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
      const dealsRes = await pool.query('SELECT * FROM tlc_crm_deals ORDER BY updated_at DESC');
      const results: PersistentDealRecord[] = [];
      for (const row of dealsRes.rows) {
        const { payments, auditHistory } = await loadDealDetails(pool, String(row.id));
        results.push(mapDealRow(row, payments, auditHistory));
      }
      return results;
    },

    async getDeal(id: string): Promise<PersistentDealRecord | null> {
      const dealsRes = await pool.query('SELECT * FROM tlc_crm_deals WHERE id = $1', [id]);
      if (dealsRes.rows.length === 0) return null;
      const { payments, auditHistory } = await loadDealDetails(pool, id);
      return mapDealRow(dealsRes.rows[0], payments, auditHistory);
    },

    async saveDeal(deal: PersistentDealRecord): Promise<PersistentDealRecord> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO tlc_crm_deals (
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

        // The INSERT/UPDATE locks the deal row until commit. Read current receipts
        // under that lock, so another process cannot write a stale balance.
        const current = await loadDealDetails(client, deal.id);
        const suppliedAuditIds = new Set(deal.auditHistory.map(a=>a.id));
        const suppliedPaymentIds = new Set((deal.payments??[]).map(p=>p.id));
        if (current.auditHistory.some(a=>!suppliedAuditIds.has(a.id)) ||
            current.payments.some(p=>!suppliedPaymentIds.has(p.id))) {
          throw Object.assign(new Error('Stale ledger'), {code:'LEDGER_CONFLICT'});
        }
        const persisted = new Set(current.payments.map(p=>p.id));
        const snapshot = {...deal,payments:[...current.payments]};
        for (const p of deal.payments ?? []) {
          if (persisted.has(p.id)) continue;
          if (!validateBrokerageReceipt(snapshot,p).ok)
            throw Object.assign(new Error('Receipt validation failed'),{code:'LEDGER_CONFLICT'});
          snapshot.payments.push(p);
          await client.query(
            `INSERT INTO tlc_crm_deal_receipts (id, deal_id, received_at, amount, reference, recorded_by, side)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (id) DO NOTHING`,
            [p.id, deal.id, p.receivedAt, p.amount, p.reference, p.recordedBy, p.side ?? 'Owner'],
          );
        }

        for (const a of deal.auditHistory ?? []) {
          await client.query(
            `INSERT INTO tlc_crm_deal_audit (id, deal_id, action, actor_id, actor_role, timestamp, details)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [a.id, deal.id, a.action, a.actorId, a.actorRole, a.timestamp, JSON.stringify(a.details)],
          );
        }

        await client.query('COMMIT');
        return structuredClone(deal);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
