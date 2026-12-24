import type { Pool } from 'pg';
import type {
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
  claim_type TEXT NOT NULL CHECK (claim_type IN ('Claim', 'Correction')),
  status TEXT NOT NULL CHECK (status IN ('Submitted', 'Under Review', 'Approved', 'Needs Correction')),
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_claims_developer
  ON tlc_developer_project_claims (developer_id, created_at DESC);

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

export async function ensureDeveloperPortalSchema(pool: Pool): Promise<void> {
  await pool.query(DEVELOPER_PORTAL_SCHEMA_SQL);
}

export function createPostgresDeveloperPortalStore(pool: Pool): DeveloperPortalStore {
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
      const res = await pool.query(
        `SELECT id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at
         FROM tlc_developer_project_claims
         WHERE developer_id = $1
         ORDER BY created_at DESC`,
        [developerId],
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        developerId: String(r.developer_id),
        type: (r.claim_type === 'Correction' ? 'Correction' : 'Claim') as DeveloperProjectClaim['type'],
        status: String(r.status) as DeveloperProjectClaim['status'],
        note: String(r.note),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async listAllClaims(): Promise<DeveloperProjectClaim[]> {
      const res = await pool.query(
        `SELECT id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at
         FROM tlc_developer_project_claims
         ORDER BY created_at DESC`,
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        developerId: String(r.developer_id),
        type: (r.claim_type === 'Correction' ? 'Correction' : 'Claim') as DeveloperProjectClaim['type'],
        status: String(r.status) as DeveloperProjectClaim['status'],
        note: String(r.note),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async getClaimById(id: string): Promise<DeveloperProjectClaim | null> {
      const res = await pool.query(
        `SELECT id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at
         FROM tlc_developer_project_claims
         WHERE id = $1`,
        [id],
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
          claim.status,
          claim.note,
          claim.createdAt,
          claim.updatedAt,
        ],
      );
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
