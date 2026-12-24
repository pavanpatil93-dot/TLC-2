import type { Pool } from 'pg';
import type {
  DeveloperClaimAuditEntry,
  DeveloperClaimVerificationDocument,
  DeveloperPortalStore,
  DeveloperProjectClaim,
  DeveloperProjectContact,
  DeveloperProjectContactsRecord,
} from './developerPortalRoute.js';
import type {
  DeveloperBrokerExportRequest,
  DeveloperClientRegistrationTerms,
  DeveloperCpBrokerageOffer,
  DeveloperCpEmpanelment,
  DeveloperProjectReconfirmation,
} from './developerPartnerHub.js';

export const DEVELOPER_PORTAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_developer_project_contacts (
  project_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tlc_developer_project_claims (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  developer_id TEXT NOT NULL,
  developer_name TEXT,
  developer_company TEXT,
  developer_email TEXT,
  developer_phone TEXT,
  developer_rera TEXT,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('Claim', 'Correction')),
  status TEXT NOT NULL CHECK (status IN ('Submitted', 'Under Review', 'Documents Requested', 'Needs Correction', 'Approved', 'Rejected')),
  note TEXT NOT NULL,
  verification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  admin_note TEXT,
  reviewed_by TEXT,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  audit_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tlc_developer_project_claims
  DROP CONSTRAINT IF EXISTS tlc_developer_project_claims_status_check;

ALTER TABLE tlc_developer_project_claims
  ADD CONSTRAINT tlc_developer_project_claims_status_check
  CHECK (status IN ('Submitted', 'Under Review', 'Documents Requested', 'Needs Correction', 'Approved', 'Rejected'));

ALTER TABLE tlc_developer_project_claims
  ADD COLUMN IF NOT EXISTS developer_name TEXT,
  ADD COLUMN IF NOT EXISTS developer_company TEXT,
  ADD COLUMN IF NOT EXISTS developer_email TEXT,
  ADD COLUMN IF NOT EXISTS developer_phone TEXT,
  ADD COLUMN IF NOT EXISTS developer_rera TEXT,
  ADD COLUMN IF NOT EXISTS verification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS audit_history JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_tlc_dev_claims_developer
  ON tlc_developer_project_claims (developer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_claims_status
  ON tlc_developer_project_claims (status, created_at DESC);

CREATE TABLE IF NOT EXISTS tlc_developer_reconfirmations (
  project_id TEXT PRIMARY KEY,
  stock_status TEXT NOT NULL CHECK (stock_status IN ('Active', 'Limited', 'Sold Out')),
  available_units_count INTEGER,
  note TEXT NOT NULL DEFAULT '',
  reconfirmed_by TEXT NOT NULL,
  reconfirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_due_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tlc_developer_cp_offers (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  developer_id TEXT NOT NULL,
  commission_type TEXT NOT NULL CHECK (commission_type IN ('SALE_PERCENT', 'LEASE_MONTHS', 'HYBRID')),
  commission_value NUMERIC(8,2) NOT NULL CHECK (commission_value > 0),
  payment_terms TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Active', 'Paused', 'Archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tlc_developer_cp_empanelments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  broker_user_id TEXT NOT NULL,
  broker_profile_id TEXT,
  broker_name TEXT NOT NULL,
  broker_company TEXT NOT NULL DEFAULT '',
  broker_rera TEXT NOT NULL DEFAULT '',
  proposed_team_size INTEGER,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Suspended')),
  decision_reason TEXT,
  decided_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tlc_developer_registration_terms (
  project_id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  protection_window_days INTEGER NOT NULL CHECK (protection_window_days BETWEEN 1 AND 365),
  registration_lead_notice_hours INTEGER NOT NULL CHECK (registration_lead_notice_hours BETWEEN 0 AND 168),
  require_joint_site_visit BOOLEAN NOT NULL DEFAULT TRUE,
  client_phone_mode TEXT NOT NULL CHECK (client_phone_mode IN ('MASKED_LAST4', 'FULL_ON_VISIT_CONFIRM')),
  terms_summary TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

function mapClaimRow(r: Record<string, unknown>): DeveloperProjectClaim {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    projectName: String(r.project_name),
    developerId: String(r.developer_id),
    ...(r.developer_name ? { developerName: String(r.developer_name) } : {}),
    ...(r.developer_company ? { developerCompany: String(r.developer_company) } : {}),
    ...(r.developer_email ? { developerEmail: String(r.developer_email) } : {}),
    ...(r.developer_phone ? { developerPhone: String(r.developer_phone) } : {}),
    ...(r.developer_rera ? { developerRera: String(r.developer_rera) } : {}),
    type: (r.claim_type === 'Correction' ? 'Correction' : 'Claim') as DeveloperProjectClaim['type'],
    status: String(r.status) as DeveloperProjectClaim['status'],
    note: String(r.note),
    verificationDocuments: Array.isArray(r.verification_documents)
      ? (r.verification_documents as DeveloperClaimVerificationDocument[])
      : [],
    ...(r.admin_note ? { adminNote: String(r.admin_note) } : {}),
    ...(r.reviewed_by ? { reviewedBy: String(r.reviewed_by) } : {}),
    ...(r.reviewed_by_name ? { reviewedByName: String(r.reviewed_by_name) } : {}),
    ...(r.reviewed_at
      ? { reviewedAt: r.reviewed_at instanceof Date ? r.reviewed_at.toISOString() : String(r.reviewed_at) }
      : {}),
    auditHistory: Array.isArray(r.audit_history)
      ? (r.audit_history as DeveloperClaimAuditEntry[])
      : [],
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

export async function ensureDeveloperPortalSchema(pool: Pool): Promise<void> {
  await pool.query(DEVELOPER_PORTAL_SCHEMA_SQL);
}

const CLAIM_BASE_SELECT =
  'id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at';

const CLAIM_EXTENDED_SELECT =
  `id, project_id, project_name, developer_id, developer_name, developer_company, developer_email, developer_phone, developer_rera,
   claim_type, status, note, verification_documents, admin_note, reviewed_by, reviewed_by_name, reviewed_at, audit_history, created_at, updated_at`;

export function createPostgresDeveloperPortalStore(pool: Pool): DeveloperPortalStore {
  let claimsSchemaReady: Promise<boolean> | null = null;

  async function hasExtendedClaimColumns(): Promise<boolean> {
    if (!claimsSchemaReady) {
      claimsSchemaReady = (async () => {
        try {
          await pool.query(`
            ALTER TABLE tlc_developer_project_claims
              DROP CONSTRAINT IF EXISTS tlc_developer_project_claims_status_check;
            ALTER TABLE tlc_developer_project_claims
              ADD CONSTRAINT tlc_developer_project_claims_status_check
              CHECK (status IN ('Submitted', 'Under Review', 'Documents Requested', 'Needs Correction', 'Approved', 'Rejected'));
            ALTER TABLE tlc_developer_project_claims
              ADD COLUMN IF NOT EXISTS developer_name TEXT,
              ADD COLUMN IF NOT EXISTS developer_company TEXT,
              ADD COLUMN IF NOT EXISTS developer_email TEXT,
              ADD COLUMN IF NOT EXISTS developer_phone TEXT,
              ADD COLUMN IF NOT EXISTS developer_rera TEXT,
              ADD COLUMN IF NOT EXISTS verification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
              ADD COLUMN IF NOT EXISTS admin_note TEXT,
              ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
              ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT,
              ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS audit_history JSONB NOT NULL DEFAULT '[]'::jsonb;
          `);
        } catch {
          // DB role may not have DDL privileges; fall back to probing existing columns below.
        }
        try {
          const colCheck = await pool.query<{ column_name: string }>(
            `SELECT column_name
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'tlc_developer_project_claims'
               AND column_name IN ('developer_name', 'verification_documents', 'admin_note', 'audit_history')`,
          );
          return colCheck.rows.length >= 4;
        } catch {
          return false;
        }
      })();
    }
    return claimsSchemaReady;
  }

  return {
    async getProjectContacts(projectId: string, soldOutTlcRouting: boolean): Promise<DeveloperProjectContactsRecord> {
      const res = await pool.query(
        'SELECT project_id, revision, contacts, updated_by, updated_at FROM tlc_developer_project_contacts WHERE project_id = $1',
        [projectId],
      );
      if (res.rows.length === 0) {
        return {
          projectId,
          revision: 0,
          contacts: [],
          soldOutTlcRouting,
          updatedBy: 'system',
          updatedAt: new Date(0).toISOString(),
        };
      }
      const row = res.rows[0];
      return {
        projectId: String(row.project_id),
        revision: Number(row.revision ?? 0),
        contacts: Array.isArray(row.contacts) ? (row.contacts as DeveloperProjectContact[]) : [],
        soldOutTlcRouting,
        updatedBy: String(row.updated_by ?? 'system'),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      };
    },

    async saveProjectContacts({ projectId, actorId, expectedRevision, contacts, soldOutTlcRouting }) {
      if (soldOutTlcRouting && contacts.some((c) => c.role === 'Sourcing manager')) {
        return {
          ok: false,
          code: 'SOLD_OUT_TLC_ROUTING',
          message: 'Sold-out projects route leasing and resale enquiries to TLC. Remove Sourcing manager before saving.',
        };
      }
      const now = new Date().toISOString();
      const payload = JSON.stringify(contacts);

      if (expectedRevision === 0) {
        const ins = await pool.query(
          `INSERT INTO tlc_developer_project_contacts (project_id, revision, contacts, updated_by, updated_at)
           VALUES ($1, 1, $2::jsonb, $3, $4)
           ON CONFLICT (project_id) DO NOTHING
           RETURNING project_id, revision, contacts, updated_by, updated_at`,
          [projectId, payload, actorId, now],
        );
        if (ins.rows.length === 0) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'Project contacts were created elsewhere. Reload before saving.',
          };
        }
        const row = ins.rows[0];
        return {
          ok: true,
          record: {
            projectId: String(row.project_id),
            revision: Number(row.revision),
            contacts: structuredClone(contacts),
            soldOutTlcRouting,
            updatedBy: String(row.updated_by),
            updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
          },
        };
      }

      const upd = await pool.query(
        `UPDATE tlc_developer_project_contacts
         SET revision = revision + 1,
             contacts = $2::jsonb,
             updated_by = $3,
             updated_at = $4
         WHERE project_id = $1 AND revision = $5
         RETURNING project_id, revision, contacts, updated_by, updated_at`,
        [projectId, payload, actorId, now, expectedRevision],
      );
      if (upd.rows.length === 0) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: 'Project contacts were updated elsewhere. Reload before saving.',
        };
      }
      const row = upd.rows[0];
      return {
        ok: true,
        record: {
          projectId: String(row.project_id),
          revision: Number(row.revision),
          contacts: structuredClone(contacts),
          soldOutTlcRouting,
          updatedBy: String(row.updated_by),
          updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
        },
      };
    },

    async listClaims(developerId: string): Promise<DeveloperProjectClaim[]> {
      const extended = await hasExtendedClaimColumns();
      const res = await pool.query(
        `SELECT ${extended ? CLAIM_EXTENDED_SELECT : CLAIM_BASE_SELECT}
         FROM tlc_developer_project_claims
         WHERE developer_id = $1
         ORDER BY created_at DESC`,
        [developerId],
      );
      return res.rows.map(mapClaimRow);
    },

    async listAllClaims(): Promise<DeveloperProjectClaim[]> {
      const extended = await hasExtendedClaimColumns();
      const res = await pool.query(
        `SELECT ${extended ? CLAIM_EXTENDED_SELECT : CLAIM_BASE_SELECT}
         FROM tlc_developer_project_claims
         ORDER BY created_at DESC`,
      );
      return res.rows.map(mapClaimRow);
    },

    async getClaimById(claimId: string): Promise<DeveloperProjectClaim | null> {
      const extended = await hasExtendedClaimColumns();
      const res = await pool.query(
        `SELECT ${extended ? CLAIM_EXTENDED_SELECT : CLAIM_BASE_SELECT}
         FROM tlc_developer_project_claims
         WHERE id = $1`,
        [claimId],
      );
      return res.rows.length > 0 ? mapClaimRow(res.rows[0]) : null;
    },

    async updateClaimStatus(id: string, status: DeveloperProjectClaim['status']): Promise<DeveloperProjectClaim | null> {
      const now = new Date().toISOString();
      const res = await pool.query(
        `UPDATE tlc_developer_project_claims
         SET status = $2, updated_at = $3
         WHERE id = $1
         RETURNING id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at`,
        [id, status, now],
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      return {
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        developerId: String(r.developer_id),
        type: (r.claim_type === 'Correction' ? 'Correction' : 'Claim') as DeveloperProjectClaim['type'],
        status: String(r.status) as DeveloperProjectClaim['status'],
        note: String(r.note),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      };
    },

    async createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      const extended = await hasExtendedClaimColumns();
      if (extended) {
        await pool.query(
          `INSERT INTO tlc_developer_project_claims
            (id, project_id, project_name, developer_id, developer_name, developer_company, developer_email, developer_phone, developer_rera,
             claim_type, status, note, verification_documents, admin_note, reviewed_by, reviewed_by_name, reviewed_at, audit_history, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17, $18::jsonb, $19, $20)`,
          [
            claim.id,
            claim.projectId,
            claim.projectName,
            claim.developerId,
            claim.developerName ?? null,
            claim.developerCompany ?? null,
            claim.developerEmail ?? null,
            claim.developerPhone ?? null,
            claim.developerRera ?? null,
            claim.type,
            claim.status,
            claim.note,
            JSON.stringify(claim.verificationDocuments ?? []),
            claim.adminNote ?? null,
            claim.reviewedBy ?? null,
            claim.reviewedByName ?? null,
            claim.reviewedAt ?? null,
            JSON.stringify(claim.auditHistory ?? []),
            claim.createdAt,
            claim.updatedAt,
          ],
        );
      } else {
        const legacyStatus =
          claim.status === 'Documents Requested' || claim.status === 'Rejected'
            ? 'Needs Correction'
            : claim.status;
        await pool.query(
          `INSERT INTO tlc_developer_project_claims
            (id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            claim.id,
            claim.projectId,
            claim.projectName,
            claim.developerId,
            claim.type,
            legacyStatus,
            claim.note,
            claim.createdAt,
            claim.updatedAt,
          ],
        );
      }
      return structuredClone(claim);
    },

    async updateClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      const extended = await hasExtendedClaimColumns();
      if (extended) {
        await pool.query(
          `UPDATE tlc_developer_project_claims
           SET status = $2,
               developer_name = COALESCE($3, developer_name),
               developer_company = COALESCE($4, developer_company),
               developer_email = COALESCE($5, developer_email),
               developer_phone = COALESCE($6, developer_phone),
               developer_rera = COALESCE($7, developer_rera),
               verification_documents = $8::jsonb,
               admin_note = $9,
               reviewed_by = $10,
               reviewed_by_name = $11,
               reviewed_at = $12,
               audit_history = $13::jsonb,
               updated_at = $14
           WHERE id = $1`,
          [
            claim.id,
            claim.status,
            claim.developerName ?? null,
            claim.developerCompany ?? null,
            claim.developerEmail ?? null,
            claim.developerPhone ?? null,
            claim.developerRera ?? null,
            JSON.stringify(claim.verificationDocuments ?? []),
            claim.adminNote ?? null,
            claim.reviewedBy ?? null,
            claim.reviewedByName ?? null,
            claim.reviewedAt ?? null,
            JSON.stringify(claim.auditHistory ?? []),
            claim.updatedAt,
          ],
        );
      } else {
        const legacyStatus =
          claim.status === 'Documents Requested' || claim.status === 'Rejected'
            ? 'Needs Correction'
            : claim.status;
        await pool.query(
          `UPDATE tlc_developer_project_claims
           SET status = $2,
               updated_at = $3
           WHERE id = $1`,
          [claim.id, legacyStatus, claim.updatedAt],
        );
      }
      return structuredClone(claim);
    },

    async listAllProjectContacts(): Promise<DeveloperProjectContactsRecord[]> {
      const res = await pool.query(
        'SELECT project_id, revision, contacts, updated_by, updated_at FROM tlc_developer_project_contacts',
      );
      return res.rows.map((row) => ({
        projectId: String(row.project_id),
        revision: Number(row.revision ?? 0),
        contacts: Array.isArray(row.contacts) ? (row.contacts as DeveloperProjectContact[]) : [],
        soldOutTlcRouting: false,
        updatedBy: String(row.updated_by ?? 'system'),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      }));
    },

    async listReconfirmations(): Promise<DeveloperProjectReconfirmation[]> {
      const res = await pool.query(
        'SELECT project_id, stock_status, available_units_count, note, reconfirmed_by, reconfirmed_at, next_due_at FROM tlc_developer_reconfirmations',
      );
      return res.rows.map((r) => ({
        projectId: String(r.project_id),
        stockStatus: String(r.stock_status) as DeveloperProjectReconfirmation['stockStatus'],
        ...(r.available_units_count !== null && r.available_units_count !== undefined
          ? { availableUnitsCount: Number(r.available_units_count) }
          : {}),
        note: String(r.note ?? ''),
        reconfirmedBy: String(r.reconfirmed_by),
        reconfirmedAt: r.reconfirmed_at instanceof Date ? r.reconfirmed_at.toISOString() : String(r.reconfirmed_at),
        nextDueAt: r.next_due_at instanceof Date ? r.next_due_at.toISOString() : String(r.next_due_at),
      }));
    },

    async saveReconfirmation(record: DeveloperProjectReconfirmation): Promise<DeveloperProjectReconfirmation> {
      await pool.query(
        `INSERT INTO tlc_developer_reconfirmations
          (project_id, stock_status, available_units_count, note, reconfirmed_by, reconfirmed_at, next_due_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (project_id) DO UPDATE SET
           stock_status = EXCLUDED.stock_status,
           available_units_count = EXCLUDED.available_units_count,
           note = EXCLUDED.note,
           reconfirmed_by = EXCLUDED.reconfirmed_by,
           reconfirmed_at = EXCLUDED.reconfirmed_at,
           next_due_at = EXCLUDED.next_due_at`,
        [
          record.projectId,
          record.stockStatus,
          record.availableUnitsCount ?? null,
          record.note,
          record.reconfirmedBy,
          record.reconfirmedAt,
          record.nextDueAt,
        ],
      );
      return structuredClone(record);
    },

    async listCpOffers(): Promise<DeveloperCpBrokerageOffer[]> {
      const res = await pool.query(
        `SELECT id, project_id, project_name, developer_id, commission_type, commission_value, payment_terms, notes, status, created_at, updated_at
         FROM tlc_developer_cp_offers
         ORDER BY updated_at DESC`,
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        developerId: String(r.developer_id),
        commissionType: String(r.commission_type) as DeveloperCpBrokerageOffer['commissionType'],
        commissionValue: Number(r.commission_value),
        paymentTerms: String(r.payment_terms),
        notes: String(r.notes ?? ''),
        status: String(r.status) as DeveloperCpBrokerageOffer['status'],
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async saveCpOffer(offer: DeveloperCpBrokerageOffer): Promise<DeveloperCpBrokerageOffer> {
      await pool.query(
        `INSERT INTO tlc_developer_cp_offers
          (id, project_id, project_name, developer_id, commission_type, commission_value, payment_terms, notes, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           commission_type = EXCLUDED.commission_type,
           commission_value = EXCLUDED.commission_value,
           payment_terms = EXCLUDED.payment_terms,
           notes = EXCLUDED.notes,
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at`,
        [
          offer.id,
          offer.projectId,
          offer.projectName,
          offer.developerId,
          offer.commissionType,
          offer.commissionValue,
          offer.paymentTerms,
          offer.notes,
          offer.status,
          offer.createdAt,
          offer.updatedAt,
        ],
      );
      return structuredClone(offer);
    },

    async listEmpanelments(): Promise<DeveloperCpEmpanelment[]> {
      const res = await pool.query(
        `SELECT id, project_id, project_name, broker_user_id, broker_profile_id, broker_name, broker_company, broker_rera, proposed_team_size, note, status, decision_reason, decided_by, created_at, updated_at
         FROM tlc_developer_cp_empanelments
         ORDER BY created_at DESC`,
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        brokerUserId: String(r.broker_user_id),
        ...(r.broker_profile_id ? { brokerProfileId: String(r.broker_profile_id) } : {}),
        brokerName: String(r.broker_name),
        brokerCompany: String(r.broker_company ?? ''),
        brokerRera: String(r.broker_rera ?? ''),
        ...(r.proposed_team_size !== null && r.proposed_team_size !== undefined
          ? { proposedTeamSize: Number(r.proposed_team_size) }
          : {}),
        note: String(r.note ?? ''),
        status: String(r.status) as DeveloperCpEmpanelment['status'],
        ...(r.decision_reason ? { decisionReason: String(r.decision_reason) } : {}),
        ...(r.decided_by ? { decidedBy: String(r.decided_by) } : {}),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async saveEmpanelment(record: DeveloperCpEmpanelment): Promise<DeveloperCpEmpanelment> {
      await pool.query(
        `INSERT INTO tlc_developer_cp_empanelments
          (id, project_id, project_name, broker_user_id, broker_profile_id, broker_name, broker_company, broker_rera, proposed_team_size, note, status, decision_reason, decided_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           decision_reason = EXCLUDED.decision_reason,
           decided_by = EXCLUDED.decided_by,
           updated_at = EXCLUDED.updated_at`,
        [
          record.id,
          record.projectId,
          record.projectName,
          record.brokerUserId,
          record.brokerProfileId ?? null,
          record.brokerName,
          record.brokerCompany,
          record.brokerRera,
          record.proposedTeamSize ?? null,
          record.note,
          record.status,
          record.decisionReason ?? null,
          record.decidedBy ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );
      return structuredClone(record);
    },

    async getRegistrationTerms(projectId: string): Promise<DeveloperClientRegistrationTerms | null> {
      const res = await pool.query(
        `SELECT project_id, project_name, revision, protection_window_days, registration_lead_notice_hours, require_joint_site_visit, client_phone_mode, terms_summary, updated_by, updated_at
         FROM tlc_developer_registration_terms
         WHERE project_id = $1`,
        [projectId],
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      return {
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        revision: Number(r.revision ?? 1),
        protectionWindowDays: Number(r.protection_window_days),
        registrationLeadNoticeHours: Number(r.registration_lead_notice_hours),
        requireJointSiteVisit: Boolean(r.require_joint_site_visit),
        clientPhoneMode: String(r.client_phone_mode) as DeveloperClientRegistrationTerms['clientPhoneMode'],
        termsSummary: String(r.terms_summary),
        updatedBy: String(r.updated_by),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      };
    },

    async listRegistrationTerms(): Promise<DeveloperClientRegistrationTerms[]> {
      const res = await pool.query(
        `SELECT project_id, project_name, revision, protection_window_days, registration_lead_notice_hours, require_joint_site_visit, client_phone_mode, terms_summary, updated_by, updated_at
         FROM tlc_developer_registration_terms`,
      );
      return res.rows.map((r) => ({
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        revision: Number(r.revision ?? 1),
        protectionWindowDays: Number(r.protection_window_days),
        registrationLeadNoticeHours: Number(r.registration_lead_notice_hours),
        requireJointSiteVisit: Boolean(r.require_joint_site_visit),
        clientPhoneMode: String(r.client_phone_mode) as DeveloperClientRegistrationTerms['clientPhoneMode'],
        termsSummary: String(r.terms_summary),
        updatedBy: String(r.updated_by),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async saveRegistrationTerms(terms: DeveloperClientRegistrationTerms): Promise<DeveloperClientRegistrationTerms> {
      await pool.query(
        `INSERT INTO tlc_developer_registration_terms
          (project_id, project_name, revision, protection_window_days, registration_lead_notice_hours, require_joint_site_visit, client_phone_mode, terms_summary, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (project_id) DO UPDATE SET
           revision = EXCLUDED.revision,
           protection_window_days = EXCLUDED.protection_window_days,
           registration_lead_notice_hours = EXCLUDED.registration_lead_notice_hours,
           require_joint_site_visit = EXCLUDED.require_joint_site_visit,
           client_phone_mode = EXCLUDED.client_phone_mode,
           terms_summary = EXCLUDED.terms_summary,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at`,
        [
          terms.projectId,
          terms.projectName,
          terms.revision,
          terms.protectionWindowDays,
          terms.registrationLeadNoticeHours,
          terms.requireJointSiteVisit,
          terms.clientPhoneMode,
          terms.termsSummary,
          terms.updatedBy,
          terms.updatedAt,
        ],
      );
      return structuredClone(terms);
    },

    async listBrokerExportRequests(): Promise<DeveloperBrokerExportRequest[]> {
      const res = await pool.query(
        `SELECT DISTINCT ON (resource_id) metadata
         FROM public.tlc_audit_logs
         WHERE action = 'DEVELOPER_BROKER_EXPORT_REQUEST' AND resource_type = 'developer_broker_export'
         ORDER BY resource_id, id DESC`,
      );
      return res.rows
        .map((r) => r.metadata as DeveloperBrokerExportRequest)
        .filter((item) => Boolean(item && item.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async saveBrokerExportRequest(request: DeveloperBrokerExportRequest): Promise<DeveloperBrokerExportRequest> {
      await pool.query(
        `INSERT INTO public.tlc_audit_logs
          (actor_id, actor_email, actor_role, action, resource_type, resource_id, metadata)
         VALUES ($1, $2, $3, 'DEVELOPER_BROKER_EXPORT_REQUEST', 'developer_broker_export', $4, $5::jsonb)`,
        [
          request.decidedBy || request.developerUserId,
          '',
          request.decidedBy ? 'Admin' : 'Developer',
          request.id,
          JSON.stringify(request),
        ],
      );
      return structuredClone(request);
    },
  };
}
