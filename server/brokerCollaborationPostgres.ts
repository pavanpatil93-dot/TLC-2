import type { Pool } from 'pg';
import type {
  BrokerCollaborationRecord,
  BrokerCollaborationStore,
  ReferralDisputeRecord,
} from './brokerCollaborationRoute.js';

function mapCollaborationRow(row: Record<string, unknown>): BrokerCollaborationRecord {
  return {
    id: String(row.id),
    requesterId: String(row.requester_id),
    requesterName: String(row.requester_name),
    requesterCompany: row.requester_company ? String(row.requester_company) : undefined,
    targetBrokerId: String(row.target_broker_id),
    targetBrokerName: String(row.target_broker_name),
    kind: row.kind as BrokerCollaborationRecord['kind'],
    referenceCode: row.reference_code ? String(row.reference_code) : undefined,
    title: String(row.title),
    notes: String(row.notes ?? ''),
    proposedSplit: row.proposed_split ? String(row.proposed_split) : undefined,
    status: row.status as BrokerCollaborationRecord['status'],
    contactShared: Boolean(row.contact_shared),
    reportReason: row.report_reason ? String(row.report_reason) : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapDisputeRow(row: Record<string, unknown>): ReferralDisputeRecord {
  return {
    id: String(row.id),
    claimantId: String(row.claimant_id),
    claimantName: String(row.claimant_name),
    respondentId: row.respondent_id ? String(row.respondent_id) : undefined,
    leadOrPropertyRef: String(row.lead_or_property_ref),
    referralToken: row.referral_token ? String(row.referral_token) : undefined,
    reason: String(row.reason),
    evidenceNotes: String(row.evidence_notes ?? ''),
    status: row.status as ReferralDisputeRecord['status'],
    resolutionNotes: row.resolution_notes ? String(row.resolution_notes) : undefined,
    resolvedBy: row.resolved_by ? String(row.resolved_by) : undefined,
    resolvedAt: row.resolved_at ? new Date(String(row.resolved_at)).toISOString() : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export function createPostgresBrokerCollaborationStore(pool: Pool): BrokerCollaborationStore {
  let schemaPromise: Promise<void> | null = null;

  const ensureSchema = () => {
    if (!schemaPromise) {
      schemaPromise = pool
        .query(`
          CREATE TABLE IF NOT EXISTS broker_collaborations (
            id TEXT PRIMARY KEY,
            requester_id TEXT NOT NULL,
            requester_name TEXT NOT NULL,
            requester_company TEXT,
            target_broker_id TEXT NOT NULL,
            target_broker_name TEXT NOT NULL,
            kind TEXT NOT NULL,
            reference_code TEXT,
            title TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            proposed_split TEXT,
            status TEXT NOT NULL DEFAULT 'Pending',
            contact_shared BOOLEAN NOT NULL DEFAULT FALSE,
            report_reason TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS referral_disputes (
            id TEXT PRIMARY KEY,
            claimant_id TEXT NOT NULL,
            claimant_name TEXT NOT NULL,
            respondent_id TEXT,
            lead_or_property_ref TEXT NOT NULL,
            referral_token TEXT,
            reason TEXT NOT NULL,
            evidence_notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Open',
            resolution_notes TEXT,
            resolved_by TEXT,
            resolved_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `)
        .then(() => undefined);
    }
    return schemaPromise;
  };

  const COLLAB_COLUMNS =
    'id, requester_id, requester_name, requester_company, target_broker_id, target_broker_name, kind, reference_code, title, notes, proposed_split, status, contact_shared, report_reason, created_at, updated_at';
  const DISPUTE_COLUMNS =
    'id, claimant_id, claimant_name, respondent_id, lead_or_property_ref, referral_token, reason, evidence_notes, status, resolution_notes, resolved_by, resolved_at, created_at, updated_at';

  return {
    async listCollaborations(actorId, isStaff) {
      await ensureSchema();
      const result = isStaff
        ? await pool.query(`SELECT ${COLLAB_COLUMNS} FROM broker_collaborations ORDER BY updated_at DESC LIMIT 200`)
        : await pool.query(
            `SELECT ${COLLAB_COLUMNS} FROM broker_collaborations WHERE requester_id = $1 OR target_broker_id = $1 ORDER BY updated_at DESC LIMIT 200`,
            [actorId],
          );
      return result.rows.map(mapCollaborationRow);
    },

    async getCollaboration(id) {
      await ensureSchema();
      const result = await pool.query(`SELECT ${COLLAB_COLUMNS} FROM broker_collaborations WHERE id = $1`, [id]);
      return result.rows[0] ? mapCollaborationRow(result.rows[0]) : null;
    },

    async createCollaboration(record) {
      await ensureSchema();
      const result = await pool.query(
        `INSERT INTO broker_collaborations (
          id, requester_id, requester_name, requester_company,
          target_broker_id, target_broker_name, kind, reference_code,
          title, notes, proposed_split, status, contact_shared,
          report_reason, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        RETURNING ${COLLAB_COLUMNS}`,
        [
          record.id,
          record.requesterId,
          record.requesterName,
          record.requesterCompany ?? null,
          record.targetBrokerId,
          record.targetBrokerName,
          record.kind,
          record.referenceCode ?? null,
          record.title,
          record.notes,
          record.proposedSplit ?? null,
          record.status,
          record.contactShared,
          record.reportReason ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );
      return mapCollaborationRow(result.rows[0]);
    },

    async updateCollaboration(id, patch) {
      await ensureSchema();
      const result = await pool.query(
        `UPDATE broker_collaborations SET
          status = COALESCE($2, status),
          contact_shared = COALESCE($3, contact_shared),
          report_reason = COALESCE($4, report_reason),
          updated_at = COALESCE($5, NOW())
        WHERE id = $1
        RETURNING ${COLLAB_COLUMNS}`,
        [
          id,
          patch.status ?? null,
          patch.contactShared ?? null,
          patch.reportReason ?? null,
          patch.updatedAt ?? new Date().toISOString(),
        ],
      );
      return result.rows[0] ? mapCollaborationRow(result.rows[0]) : null;
    },

    async listDisputes(actorId, isStaff) {
      await ensureSchema();
      const result = isStaff
        ? await pool.query(`SELECT ${DISPUTE_COLUMNS} FROM referral_disputes ORDER BY updated_at DESC LIMIT 200`)
        : await pool.query(
            `SELECT ${DISPUTE_COLUMNS} FROM referral_disputes WHERE claimant_id = $1 OR respondent_id = $1 ORDER BY updated_at DESC LIMIT 200`,
            [actorId],
          );
      return result.rows.map(mapDisputeRow);
    },

    async getDispute(id) {
      await ensureSchema();
      const result = await pool.query(`SELECT ${DISPUTE_COLUMNS} FROM referral_disputes WHERE id = $1`, [id]);
      return result.rows[0] ? mapDisputeRow(result.rows[0]) : null;
    },

    async createDispute(record) {
      await ensureSchema();
      const result = await pool.query(
        `INSERT INTO referral_disputes (
          id, claimant_id, claimant_name, respondent_id,
          lead_or_property_ref, referral_token, reason, evidence_notes,
          status, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        RETURNING ${DISPUTE_COLUMNS}`,
        [
          record.id,
          record.claimantId,
          record.claimantName,
          record.respondentId ?? null,
          record.leadOrPropertyRef,
          record.referralToken ?? null,
          record.reason,
          record.evidenceNotes,
          record.status,
          record.createdAt,
          record.updatedAt,
        ],
      );
      return mapDisputeRow(result.rows[0]);
    },

    async updateDispute(id, patch) {
      await ensureSchema();
      const result = await pool.query(
        `UPDATE referral_disputes SET
          status = COALESCE($2, status),
          resolution_notes = COALESCE($3, resolution_notes),
          resolved_by = COALESCE($4, resolved_by),
          resolved_at = COALESCE($5, resolved_at),
          updated_at = COALESCE($6, NOW())
        WHERE id = $1
        RETURNING ${DISPUTE_COLUMNS}`,
        [
          id,
          patch.status ?? null,
          patch.resolutionNotes ?? null,
          patch.resolvedBy ?? null,
          patch.resolvedAt ?? null,
          patch.updatedAt ?? new Date().toISOString(),
        ],
      );
      return result.rows[0] ? mapDisputeRow(result.rows[0]) : null;
    },
  };
}
