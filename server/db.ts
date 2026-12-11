import dns from 'dns';
import { Pool } from 'pg';
import {
  AccountStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  DirectoryProject,
  EnquiryStatus,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  VerificationStatus,
} from '../src/types/tlc';
import { ServerRuntimeConfig } from './config';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes that do not support setDefaultResultOrder
}

export interface UserProfileRecord {
  userId: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  status: AccountStatus;
  company?: string;
  reraNumber?: string;
}

export interface AuditLogEntry {
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}

export const REQUIRED_TLC_TABLES = {
  authAndGovernance: ['tlc_user_profiles', 'tlc_audit_logs'],
  propertyManagement: ['tlc_properties', 'tlc_projects', 'tlc_central_media', 'tlc_enquiries'],
  reverificationInventory: ['tlc_reverification_requests', 'tlc_properties'],
  tlcConnect: ['tlc_broker_profiles', 'tlc_broker_requirements'],
} as const;

export const ALL_REQUIRED_TLC_TABLES = Array.from(
  new Set<string>([
    ...REQUIRED_TLC_TABLES.authAndGovernance,
    ...REQUIRED_TLC_TABLES.propertyManagement,
    ...REQUIRED_TLC_TABLES.reverificationInventory,
    ...REQUIRED_TLC_TABLES.tlcConnect,
  ])
);

export interface SchemaInspectionResult {
  select1Ok: boolean;
  latencyMs?: number;
  issue?: 'NOT_CONFIGURED' | 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
  pgCode?: string;
  error?: string;
  existingPublicTables: string[];
  tableColumns: Record<string, Array<{ column: string; type: string }>>;
  missingRequiredTables: string[];
  missingByFeature: {
    authAndGovernance: string[];
    propertyManagement: string[];
    reverificationInventory: string[];
    tlcConnect: string[];
  };
}

export interface TlcDataRepository {
  isConfigured(): boolean;
  ping(): Promise<{
    ok: boolean;
    latencyMs?: number;
    issue?: 'NOT_CONFIGURED' | 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
    pgCode?: string;
    error?: string;
  }>;
  inspectSchemaReadOnly(): Promise<SchemaInspectionResult>;
  getUserProfile(userId: string, email: string): Promise<UserProfileRecord | null>;
  upsertUserProfile(profile: UserProfileRecord): Promise<UserProfileRecord | null>;
  listProperties(): Promise<PropertyItem[]>;
  getPropertyByIdOrCode(idOrCode: string): Promise<PropertyItem | null>;
  upsertProperty(item: PropertyItem): Promise<PropertyItem>;
  bulkUpsertProperties(items: PropertyItem[]): Promise<number>;
  updatePropertyVerification(
    id: string,
    patch: {
      verificationStatus: VerificationStatus;
      availabilityStatus: AvailabilityStatus;
      verifiedBy: string;
      lastVerifiedDate: string;
      priceOrRent?: number;
      remarks?: string;
    }
  ): Promise<PropertyItem | null>;
  listProjects(): Promise<DirectoryProject[]>;
  bulkUpsertProjects(projects: DirectoryProject[]): Promise<number>;
  listCentralMedia(): Promise<PropertyMediaItem[]>;
  upsertCentralMedia(media: PropertyMediaItem): Promise<PropertyMediaItem>;
  listBrokerProfiles(): Promise<BrokerProfile[]>;
  getBrokerProfile(id: string): Promise<BrokerProfile | null>;
  upsertBrokerProfile(profile: BrokerProfile): Promise<BrokerProfile>;
  bulkUpsertBrokerProfiles(profiles: BrokerProfile[]): Promise<number>;
  listBrokerRequirements(): Promise<BrokerRequirement[]>;
  upsertBrokerRequirement(req: BrokerRequirement): Promise<BrokerRequirement>;
  listReverificationRequests(): Promise<ReverificationRequest[]>;
  createReverificationRequest(req: ReverificationRequest): Promise<ReverificationRequest>;
  resolveReverificationRequestsForProperty(propertyId: string, resolvedBy: string): Promise<void>;
  listEnquiries(): Promise<PropertyEnquiry[]>;
  createEnquiry(enquiry: PropertyEnquiry): Promise<PropertyEnquiry>;
  updateEnquiryStatus(id: string, status: EnquiryStatus): Promise<PropertyEnquiry | null>;
  recordAuditLog(entry: AuditLogEntry): Promise<void>;
  close(): Promise<void>;
}

export class DatabaseUnavailableError extends Error {
  public readonly statusCode = 503;
  public readonly code: string;

  constructor(message: string, code = 'DATABASE_NOT_CONFIGURED') {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.code = code;
  }
}

/**
 * Strip sslmode query parameter from connectionString so node-postgres uses our explicit
 * TLS configuration ({ rejectUnauthorized: false }) cleanly for Supabase Pooler endpoints.
 */
function sanitizePgConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Parameterized PostgreSQL repository connected to the TLC2-Staging Supabase Postgres database (TLC_DATABASE_URL).
 * Never executes destructive DDL automatically; expects the documented schema in /docs/SUPABASE_SCHEMA_REFERENCE.sql.
 */
export function createPostgresRepository(config: ServerRuntimeConfig): TlcDataRepository {
  const pool = config.databaseUrl
    ? new Pool({
        connectionString: sanitizePgConnectionString(config.databaseUrl),
        ssl: config.databaseUrl.includes('localhost') ? false : { rejectUnauthorized: false },
        max: config.isVercel ? 5 : 10,
        idleTimeoutMillis: config.isVercel ? 15_000 : 30_000,
        connectionTimeoutMillis: 8_000,
        allowExitOnIdle: config.isVercel,
      })
    : null;

  if (pool) {
    pool.on('error', (err) => {
      console.error('[TLC DB Pool] Unexpected idle client error:', err.message);
    });
  }

  function requirePool(): Pool {
    if (!pool) {
      throw new DatabaseUnavailableError(
        'Supabase PostgreSQL connection (TLC_DATABASE_URL) is not configured on the server.',
        'DATABASE_NOT_CONFIGURED'
      );
    }
    return pool;
  }

  function classifyPgError(err: unknown): {
    issue: 'IPV6_UNREACHABLE' | 'AUTH_FAILED' | 'CONNECTION_ERROR';
    pgCode?: string;
    message: string;
  } {
    const pgErr = err as { code?: string; message?: string };
    const msg = String(pgErr?.message || '');
    const pgCode = typeof pgErr?.code === 'string' ? pgErr.code : undefined;
    if (
      pgCode === '28P01' ||
      pgCode === 'XX000' ||
      /password authentication failed|tenant or user not found|SASL/i.test(msg)
    ) {
      return {
        issue: 'AUTH_FAILED',
        pgCode: pgCode ?? '28P01',
        message: /tenant or user not found/i.test(msg)
          ? 'Supabase Pooler rejected the tenant/user format (ensure username is postgres.cphnghmxnylcmpusmnvl and region matches the project).'
          : 'Supabase PostgreSQL authentication failed. Verify TLC_DATABASE_URL credentials.',
      };
    }
    if (pgCode === 'ECONNREFUSED' || pgCode === 'ENETUNREACH' || pgCode === 'EHOSTUNREACH') {
      return {
        issue: 'IPV6_UNREACHABLE',
        pgCode,
        message:
          'Supabase PostgreSQL host refused or could not accept the connection (verify TLC_DATABASE_URL uses the IPv4 Session/Transaction Pooler host and port).',
      };
    }
    return {
      issue: 'CONNECTION_ERROR',
      pgCode,
      message: 'Supabase PostgreSQL connection error.',
    };
  }

  async function safeQuery<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    const p = requirePool();
    try {
      const res = await p.query<T>(sql, params);
      return res.rows;
    } catch (err) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '42P01') {
        throw new DatabaseUnavailableError(
          'Required TLC Supabase table has not been provisioned yet. Apply /docs/SUPABASE_SCHEMA_REFERENCE.sql after approval.',
          'SCHEMA_NOT_INITIALIZED'
        );
      }
      if (
        pgErr.code === 'ECONNREFUSED' ||
        pgErr.code === 'ENETUNREACH' ||
        pgErr.code === 'EHOSTUNREACH' ||
        pgErr.code === 'ETIMEDOUT' ||
        pgErr.code === 'ENOTFOUND' ||
        pgErr.code === '28P01'
      ) {
        const classified = classifyPgError(err);
        throw new DatabaseUnavailableError(classified.message, classified.issue);
      }
      throw err;
    }
  }

  return {
    isConfigured() {
      return Boolean(pool);
    },

    async ping() {
      if (!pool) {
        return {
          ok: false,
          issue: 'NOT_CONFIGURED' as const,
          error: 'TLC_DATABASE_URL is not configured.',
        };
      }
      const started = Date.now();
      try {
        const res = await pool.query<{ ok: number }>('SELECT 1 AS ok');
        return {
          ok: res.rows[0]?.ok === 1,
          latencyMs: Date.now() - started,
        };
      } catch (err) {
        const classified = classifyPgError(err);
        return {
          ok: false,
          latencyMs: Date.now() - started,
          issue: classified.issue,
          pgCode: classified.pgCode,
          error: classified.message,
        };
      }
    },

    async inspectSchemaReadOnly(): Promise<SchemaInspectionResult> {
      const emptyMissing = {
        authAndGovernance: [...REQUIRED_TLC_TABLES.authAndGovernance],
        propertyManagement: [...REQUIRED_TLC_TABLES.propertyManagement],
        reverificationInventory: [...REQUIRED_TLC_TABLES.reverificationInventory],
        tlcConnect: [...REQUIRED_TLC_TABLES.tlcConnect],
      };
      if (!pool) {
        return {
          select1Ok: false,
          issue: 'NOT_CONFIGURED',
          error: 'TLC_DATABASE_URL is not configured.',
          existingPublicTables: [],
          tableColumns: {},
          missingRequiredTables: [...ALL_REQUIRED_TLC_TABLES],
          missingByFeature: emptyMissing,
        };
      }
      const started = Date.now();
      try {
        const pingRes = await pool.query<{ ok: number }>('SELECT 1 AS ok');
        const select1Ok = pingRes.rows[0]?.ok === 1;
        const latencyMs = Date.now() - started;

        const tablesRes = await pool.query<{ table_name: string }>(
          `SELECT table_name
           FROM information_schema.tables
           WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
           ORDER BY table_name ASC`
        );
        const existingPublicTables = tablesRes.rows.map((r) => r.table_name);
        const existingSet = new Set(existingPublicTables);

        const colsRes = await pool.query<{
          table_name: string;
          column_name: string;
          data_type: string;
        }>(
          `SELECT table_name, column_name, data_type
           FROM information_schema.columns
           WHERE table_schema = 'public'
           ORDER BY table_name ASC, ordinal_position ASC`
        );
        const tableColumns: Record<string, Array<{ column: string; type: string }>> = {};
        for (const row of colsRes.rows) {
          if (!tableColumns[row.table_name]) tableColumns[row.table_name] = [];
          tableColumns[row.table_name].push({ column: row.column_name, type: row.data_type });
        }

        return {
          select1Ok,
          latencyMs,
          existingPublicTables,
          tableColumns,
          missingRequiredTables: ALL_REQUIRED_TLC_TABLES.filter((t) => !existingSet.has(t)),
          missingByFeature: {
            authAndGovernance: REQUIRED_TLC_TABLES.authAndGovernance.filter((t) => !existingSet.has(t)),
            propertyManagement: REQUIRED_TLC_TABLES.propertyManagement.filter((t) => !existingSet.has(t)),
            reverificationInventory: REQUIRED_TLC_TABLES.reverificationInventory.filter(
              (t) => !existingSet.has(t)
            ),
            tlcConnect: REQUIRED_TLC_TABLES.tlcConnect.filter((t) => !existingSet.has(t)),
          },
        };
      } catch (err) {
        const classified = classifyPgError(err);
        return {
          select1Ok: false,
          latencyMs: Date.now() - started,
          issue: classified.issue,
          pgCode: classified.pgCode,
          error: classified.message,
          existingPublicTables: [],
          tableColumns: {},
          missingRequiredTables: [...ALL_REQUIRED_TLC_TABLES],
          missingByFeature: emptyMissing,
        };
      }
    },

    async getUserProfile(userId: string, email: string): Promise<UserProfileRecord | null> {
      if (!pool) return null;
      try {
        const rows = await safeQuery<{
          user_id: string;
          email: string;
          name: string;
          phone: string;
          role: string;
          status: AccountStatus;
          company: string | null;
          rera_number: string | null;
        }>(
          `SELECT user_id, email, name, phone, role, status, company, rera_number
           FROM tlc_user_profiles
           WHERE user_id = $1 OR LOWER(email) = LOWER($2)
           LIMIT 1`,
          [userId, email]
        );
        const r = rows[0];
        if (!r) return null;
        return {
          userId: r.user_id,
          email: r.email,
          name: r.name,
          phone: r.phone || '',
          role: r.role,
          status: r.status,
          company: r.company ?? undefined,
          reraNumber: r.rera_number ?? undefined,
        };
      } catch {
        return null;
      }
    },

    async upsertUserProfile(profile: UserProfileRecord): Promise<UserProfileRecord | null> {
      if (!pool) return null;
      try {
        await safeQuery(
          `INSERT INTO tlc_user_profiles (user_id, email, name, phone, role, status, company, rera_number, updated_at)
           VALUES ($1, LOWER($2), $3, $4, $5, $6, $7, $8, NOW())
           ON CONFLICT (user_id)
           DO UPDATE SET
             email = EXCLUDED.email,
             name = EXCLUDED.name,
             phone = EXCLUDED.phone,
             company = COALESCE(NULLIF(EXCLUDED.company, ''), tlc_user_profiles.company),
             rera_number = COALESCE(NULLIF(EXCLUDED.rera_number, ''), tlc_user_profiles.rera_number),
             updated_at = NOW()`,
          [
            profile.userId,
            profile.email,
            profile.name,
            profile.phone,
            profile.role,
            profile.status,
            profile.company ?? null,
            profile.reraNumber ?? null,
          ]
        );
        return profile;
      } catch {
        return null;
      }
    },

    async listProperties(): Promise<PropertyItem[]> {
      const rows = await safeQuery<{ payload: PropertyItem }>(
        `SELECT payload FROM tlc_properties ORDER BY updated_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async getPropertyByIdOrCode(idOrCode: string): Promise<PropertyItem | null> {
      const rows = await safeQuery<{ payload: PropertyItem }>(
        `SELECT payload
         FROM tlc_properties
         WHERE id = $1 OR LOWER(property_code) = LOWER($1)
         LIMIT 1`,
        [idOrCode]
      );
      return rows[0]?.payload ?? null;
    },

    async upsertProperty(item: PropertyItem): Promise<PropertyItem> {
      await safeQuery(
        `INSERT INTO tlc_properties (id, property_code, verification_status, availability_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           property_code = EXCLUDED.property_code,
           verification_status = EXCLUDED.verification_status,
           availability_status = EXCLUDED.availability_status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [
          item.id,
          item.propertyCode,
          item.verificationStatus,
          item.availabilityStatus,
          JSON.stringify(item),
        ]
      );
      return item;
    },

    async bulkUpsertProperties(items: PropertyItem[]): Promise<number> {
      let count = 0;
      for (const item of items) {
        await this.upsertProperty(item);
        count += 1;
      }
      return count;
    },

    async updatePropertyVerification(id, patch) {
      const existing = await this.getPropertyByIdOrCode(id);
      if (!existing) return null;
      const updated: PropertyItem = {
        ...existing,
        verificationStatus: patch.verificationStatus,
        availabilityStatus: patch.availabilityStatus,
        approvalStatus:
          patch.verificationStatus === VerificationStatus.VERIFIED ? 'Approved' : existing.approvalStatus,
        verifiedBy: patch.verifiedBy,
        lastVerifiedDate: patch.lastVerifiedDate,
        priceOrRent: patch.priceOrRent ?? existing.priceOrRent,
        remarks: patch.remarks ?? existing.remarks,
        lastUpdated: patch.lastVerifiedDate,
      };
      await this.upsertProperty(updated);
      return updated;
    },

    async listProjects(): Promise<DirectoryProject[]> {
      const rows = await safeQuery<{ payload: DirectoryProject }>(
        `SELECT payload FROM tlc_projects ORDER BY official_name ASC`
      );
      return rows.map((r) => r.payload);
    },

    async bulkUpsertProjects(projects: DirectoryProject[]): Promise<number> {
      let count = 0;
      for (const prj of projects) {
        await safeQuery(
          `INSERT INTO tlc_projects (id, official_name, location, payload, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (id)
           DO UPDATE SET
             official_name = EXCLUDED.official_name,
             location = EXCLUDED.location,
             payload = EXCLUDED.payload,
             updated_at = NOW()`,
          [prj.id, prj.officialName, prj.locality, JSON.stringify(prj)]
        );
        count += 1;
      }
      return count;
    },

    async listCentralMedia(): Promise<PropertyMediaItem[]> {
      const rows = await safeQuery<{ payload: PropertyMediaItem }>(
        `SELECT payload FROM tlc_central_media ORDER BY updated_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async upsertCentralMedia(media: PropertyMediaItem): Promise<PropertyMediaItem> {
      await safeQuery(
        `INSERT INTO tlc_central_media (id, project_id, scope, approval_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           project_id = EXCLUDED.project_id,
           scope = EXCLUDED.scope,
           approval_status = EXCLUDED.approval_status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [media.id, media.projectId || '', media.scope, media.approvalStatus, JSON.stringify(media)]
      );
      return media;
    },

    async listBrokerProfiles(): Promise<BrokerProfile[]> {
      const rows = await safeQuery<{ payload: BrokerProfile }>(
        `SELECT payload FROM tlc_broker_profiles ORDER BY updated_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async getBrokerProfile(id: string): Promise<BrokerProfile | null> {
      const rows = await safeQuery<{ payload: BrokerProfile }>(
        `SELECT payload FROM tlc_broker_profiles WHERE id = $1 LIMIT 1`,
        [id]
      );
      return rows[0]?.payload ?? null;
    },

    async upsertBrokerProfile(profile: BrokerProfile): Promise<BrokerProfile> {
      await safeQuery(
        `INSERT INTO tlc_broker_profiles (id, name, directory_sheet, verification_status, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           name = EXCLUDED.name,
           directory_sheet = EXCLUDED.directory_sheet,
           verification_status = EXCLUDED.verification_status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [
          profile.id,
          profile.name,
          profile.directorySheet,
          profile.verificationStatus,
          JSON.stringify(profile),
        ]
      );
      return profile;
    },

    async bulkUpsertBrokerProfiles(profiles: BrokerProfile[]): Promise<number> {
      let count = 0;
      for (const b of profiles) {
        await this.upsertBrokerProfile(b);
        count += 1;
      }
      return count;
    },

    async listBrokerRequirements(): Promise<BrokerRequirement[]> {
      const rows = await safeQuery<{ payload: BrokerRequirement }>(
        `SELECT payload FROM tlc_broker_requirements ORDER BY updated_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async upsertBrokerRequirement(req: BrokerRequirement): Promise<BrokerRequirement> {
      await safeQuery(
        `INSERT INTO tlc_broker_requirements (id, status, payload, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [req.id, req.status, JSON.stringify(req)]
      );
      return req;
    },

    async listReverificationRequests(): Promise<ReverificationRequest[]> {
      const rows = await safeQuery<{ payload: ReverificationRequest }>(
        `SELECT payload FROM tlc_reverification_requests ORDER BY created_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async createReverificationRequest(req: ReverificationRequest): Promise<ReverificationRequest> {
      await safeQuery(
        `INSERT INTO tlc_reverification_requests (id, property_id, status, payload, created_at)
         VALUES ($1, $2, $3, $4::jsonb, NOW())`,
        [req.id, req.propertyId, req.status, JSON.stringify(req)]
      );
      return req;
    },

    async resolveReverificationRequestsForProperty(propertyId: string, resolvedBy: string) {
      const all = await this.listReverificationRequests();
      const nowIso = new Date().toISOString();
      for (const req of all) {
        if (req.propertyId === propertyId && req.status === 'Requested') {
          const updated: ReverificationRequest = {
            ...req,
            status: 'Completed',
            completedAt: nowIso.slice(0, 10),
            completedBy: resolvedBy,
          };
          await safeQuery(
            `UPDATE tlc_reverification_requests
             SET status = $2, payload = $3::jsonb
             WHERE id = $1`,
            [req.id, updated.status, JSON.stringify(updated)]
          );
        }
      }
    },

    async listEnquiries(): Promise<PropertyEnquiry[]> {
      const rows = await safeQuery<{ payload: PropertyEnquiry }>(
        `SELECT payload FROM tlc_enquiries ORDER BY created_at DESC`
      );
      return rows.map((r) => r.payload);
    },

    async createEnquiry(enquiry: PropertyEnquiry): Promise<PropertyEnquiry> {
      await safeQuery(
        `INSERT INTO tlc_enquiries (id, property_id, requester_id, status, payload, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())`,
        [enquiry.id, enquiry.propertyId, enquiry.requesterId, enquiry.status, JSON.stringify(enquiry)]
      );
      return enquiry;
    },

    async updateEnquiryStatus(id: string, status: EnquiryStatus): Promise<PropertyEnquiry | null> {
      const rows = await safeQuery<{ payload: PropertyEnquiry }>(
        `SELECT payload FROM tlc_enquiries WHERE id = $1 LIMIT 1`,
        [id]
      );
      const existing = rows[0]?.payload;
      if (!existing) return null;
      const updated: PropertyEnquiry = {
        ...existing,
        status,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      await safeQuery(
        `UPDATE tlc_enquiries SET status = $2, payload = $3::jsonb WHERE id = $1`,
        [id, status, JSON.stringify(updated)]
      );
      return updated;
    },

    async recordAuditLog(entry: AuditLogEntry): Promise<void> {
      if (!pool) return;
      try {
        await safeQuery(
          `INSERT INTO tlc_audit_logs (actor_id, actor_email, actor_role, action, resource_type, resource_id, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())`,
          [
            entry.actorId,
            entry.actorEmail,
            entry.actorRole,
            entry.action,
            entry.resourceType,
            entry.resourceId,
            JSON.stringify(entry.metadata ?? {}),
          ]
        );
      } catch {
        // Audit log failures should not crash non-critical reads if audit table is pending provisioning
      }
    },

    async close(): Promise<void> {
      if (pool) {
        await pool.end();
      }
    },
  };
}
