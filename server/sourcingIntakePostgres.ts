import type { Pool } from 'pg';
import type {
  IntakeInvitationRecord,
  IntakeScope,
  IntakeSubmissionRecord,
  IntakeSubmissionStatus,
  IntakeType,
  SourcingIntakeStore,
} from './sourcingIntakeRoute.js';

export const SOURCING_INTAKE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_intake_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  intake_scope TEXT NOT NULL CHECK (intake_scope IN ('All', 'Commercial Project', 'Commercial Property', 'Land')),
  created_by TEXT NOT NULL,
  created_by_role TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_intake_invitations_hash
  ON tlc_intake_invitations (token_hash);

CREATE TABLE IF NOT EXISTS tlc_sourcing_intake_submissions (
  id TEXT PRIMARY KEY,
  intake_type TEXT NOT NULL CHECK (intake_type IN ('Commercial Project', 'Commercial Property', 'Land')),
  reference_code TEXT NOT NULL UNIQUE,
  submitted_by_id TEXT NOT NULL,
  submitted_by_role TEXT NOT NULL,
  invitation_id TEXT,
  canonical_project_id TEXT,
  title TEXT NOT NULL,
  locality TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Needs Revision', 'Approved', 'Rejected')),
  review_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  audit_timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

function mapInvitation(row: Record<string, unknown>): IntakeInvitationRecord {
  return {
    id: String(row.id),
    tokenHash: String(row.token_hash),
    intakeScope: String(row.intake_scope) as IntakeScope,
    createdBy: String(row.created_by),
    createdByRole: String(row.created_by_role),
    label: String(row.label ?? ''),
    expiresAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at),
    revokedAt: row.revoked_at ? (row.revoked_at instanceof Date ? row.revoked_at.toISOString() : String(row.revoked_at)) : undefined,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapSubmission(row: Record<string, unknown>): IntakeSubmissionRecord {
  return {
    id: String(row.id),
    intakeType: String(row.intake_type) as IntakeType,
    referenceCode: String(row.reference_code),
    submittedById: String(row.submitted_by_id),
    submittedByRole: String(row.submitted_by_role),
    invitationId: row.invitation_id ? String(row.invitation_id) : undefined,
    canonicalProjectId: row.canonical_project_id ? String(row.canonical_project_id) : undefined,
    title: String(row.title),
    locality: String(row.locality),
    payload: (row.payload as Record<string, unknown>) ?? {},
    status: String(row.status) as IntakeSubmissionStatus,
    reviewReason: row.review_reason ? String(row.review_reason) : undefined,
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
    reviewedAt: row.reviewed_at ? (row.reviewed_at instanceof Date ? row.reviewed_at.toISOString() : String(row.reviewed_at)) : undefined,
    auditTimeline: Array.isArray(row.audit_timeline) ? (row.audit_timeline as IntakeSubmissionRecord['auditTimeline']) : [],
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export function createPostgresSourcingIntakeStore(pool: Pool): SourcingIntakeStore {
  return {
    async createInvitation(inv) {
      await pool.query(
        `INSERT INTO tlc_intake_invitations
          (id, token_hash, intake_scope, created_by, created_by_role, label, expires_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [inv.id, inv.tokenHash, inv.intakeScope, inv.createdBy, inv.createdByRole, inv.label, inv.expiresAt, inv.createdAt],
      );
      return structuredClone(inv);
    },
    async findInvitationByHash(tokenHash) {
      const res = await pool.query('SELECT * FROM tlc_intake_invitations WHERE token_hash = $1', [tokenHash]);
      return res.rows.length > 0 ? mapInvitation(res.rows[0]) : null;
    },
    async listInvitations(actorId, isAdmin) {
      const res = isAdmin
        ? await pool.query('SELECT * FROM tlc_intake_invitations ORDER BY created_at DESC LIMIT 100')
        : await pool.query('SELECT * FROM tlc_intake_invitations WHERE created_by = $1 ORDER BY created_at DESC LIMIT 100', [actorId]);
      return res.rows.map(mapInvitation);
    },
    async revokeInvitation(id, actorId, isAdmin) {
      const res = isAdmin
        ? await pool.query('UPDATE tlc_intake_invitations SET revoked_at = NOW() WHERE id = $1 RETURNING *', [id])
        : await pool.query('UPDATE tlc_intake_invitations SET revoked_at = NOW() WHERE id = $1 AND created_by = $2 RETURNING *', [id, actorId]);
      return res.rows.length > 0 ? mapInvitation(res.rows[0]) : null;
    },
    async createSubmission(sub) {
      await pool.query(
        `INSERT INTO tlc_sourcing_intake_submissions
          (id, intake_type, reference_code, submitted_by_id, submitted_by_role, invitation_id, canonical_project_id, title, locality, payload, status, audit_timeline, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12::jsonb,$13,$14)`,
        [
          sub.id,
          sub.intakeType,
          sub.referenceCode,
          sub.submittedById,
          sub.submittedByRole,
          sub.invitationId ?? null,
          sub.canonicalProjectId ?? null,
          sub.title,
          sub.locality,
          JSON.stringify(sub.payload),
          sub.status,
          JSON.stringify(sub.auditTimeline),
          sub.createdAt,
          sub.updatedAt,
        ],
      );
      return structuredClone(sub);
    },
    async getSubmission(id) {
      const res = await pool.query('SELECT * FROM tlc_sourcing_intake_submissions WHERE id = $1', [id]);
      return res.rows.length > 0 ? mapSubmission(res.rows[0]) : null;
    },
    async listSubmissions(actorId, isAdmin) {
      const res = isAdmin
        ? await pool.query('SELECT * FROM tlc_sourcing_intake_submissions ORDER BY created_at DESC LIMIT 200')
        : await pool.query('SELECT * FROM tlc_sourcing_intake_submissions WHERE submitted_by_id = $1 ORDER BY created_at DESC LIMIT 100', [actorId]);
      return res.rows.map(mapSubmission);
    },
    async reviewSubmission({ id, status, reason, reviewerId, canonicalProjectId, event }) {
      const res = await pool.query(
        `UPDATE tlc_sourcing_intake_submissions
         SET status = $2,
             review_reason = $3,
             reviewed_by = $4,
             reviewed_at = NOW(),
             canonical_project_id = COALESCE($5, canonical_project_id),
             audit_timeline = audit_timeline || $6::jsonb,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, status, reason, reviewerId, canonicalProjectId ?? null, JSON.stringify([event])],
      );
      return res.rows.length > 0 ? mapSubmission(res.rows[0]) : null;
    },
  };
}
