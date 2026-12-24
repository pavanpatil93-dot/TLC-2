import crypto from 'node:crypto';
import type { Pool } from 'pg';
import type { UserRole } from '../src/types/tlc.js';

export type ReviewDecisionAction = 'Approved' | 'Rejected' | 'Documents Requested';

export type ReviewEntityType =
  | 'developer_claim'
  | 'developer_proposal'
  | 'new_project_request'
  | 'user_account'
  | 'broker_claim'
  | 'property'
  | 'media';

export interface PortalNotification {
  id: string;
  recipientUserId: string;
  recipientRole?: string;
  category: string;
  title: string;
  message: string;
  status?: string;
  actionRoute?: string;
  entityType?: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface PortalReviewDecisionRecord {
  entityType: ReviewEntityType;
  entityId: string;
  decision: ReviewDecisionAction;
  reason: string;
  requestedDocuments?: string[];
  reviewedBy: string;
  reviewedByName: string;
  reviewedAt: string;
}

export interface NewProjectRequestRecord {
  id: string;
  officialName: string;
  locality: string;
  developerName: string;
  reraNumber?: string;
  category: string;
  subcategory?: string;
  areaRange?: string;
  priceRange?: string;
  configurationsSummary?: string;
  note?: string;
  submittedById: string;
  submittedByName: string;
  submittedByEmail?: string;
  submittedByRole: string;
  status: 'Pending Review' | 'Approved' | 'Rejected' | 'Documents Requested';
  reviewReason?: string;
  requestedDocuments?: string[];
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdProjectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnquiryFollowUpRecord {
  id: string;
  enquiryId: string;
  note: string;
  nextFollowUpDate?: string;
  outcome?: string;
  createdById: string;
  createdByName: string;
  createdByRole: string;
  createdAt: string;
}

export interface PortalGovernanceStore {
  createNotification(input: Omit<PortalNotification, 'id' | 'read' | 'createdAt'> & {
    actorId?: string;
    actorEmail?: string;
    actorRole?: string;
  }): Promise<PortalNotification>;
  listNotificationsForUser(userId: string, role?: UserRole | string): Promise<PortalNotification[]>;
  markNotificationRead(notificationId: string, userId: string): Promise<boolean>;

  saveReviewDecision(record: PortalReviewDecisionRecord & { actorEmail?: string; actorRole?: string }): Promise<PortalReviewDecisionRecord>;
  listReviewDecisions(entityType?: ReviewEntityType): Promise<Map<string, PortalReviewDecisionRecord>>;

  createNewProjectRequest(
    input: Omit<NewProjectRequestRecord, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
  ): Promise<NewProjectRequestRecord>;
  listNewProjectRequests(filter?: { submittedById?: string }): Promise<NewProjectRequestRecord[]>;
  getNewProjectRequest(id: string): Promise<NewProjectRequestRecord | null>;
  updateNewProjectRequest(
    id: string,
    patch: Partial<NewProjectRequestRecord>,
    actor: { id: string; email: string; role: string },
  ): Promise<NewProjectRequestRecord | null>;

  addEnquiryFollowUp(input: Omit<EnquiryFollowUpRecord, 'id' | 'createdAt'>): Promise<EnquiryFollowUpRecord>;
  listEnquiryFollowUps(enquiryId: string): Promise<EnquiryFollowUpRecord[]>;
}

const RESOURCE_NOTIFICATION = 'portal_notification';
const RESOURCE_NOTIFICATION_READ = 'portal_notification_read';
const RESOURCE_REVIEW_DECISION = 'portal_review_decision';
const RESOURCE_NEW_PROJECT_REQ = 'new_project_request';
const RESOURCE_ENQUIRY_FOLLOWUP = 'enquiry_followup';

export function createPortalGovernanceStore(pool: Pool | null): PortalGovernanceStore {
  const memNotifications: PortalNotification[] = [];
  const memReads = new Set<string>();
  const memDecisions = new Map<string, PortalReviewDecisionRecord>();
  const memProjectRequests = new Map<string, NewProjectRequestRecord>();
  const memFollowUps = new Map<string, EnquiryFollowUpRecord[]>();

  async function writeAuditRow(args: {
    actorId: string;
    actorEmail: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }): Promise<void> {
    if (!pool) return;
    try {
      await pool.query(
        `INSERT INTO public.tlc_audit_logs
          (actor_id, actor_email, actor_role, action, resource_type, resource_id, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          args.actorId,
          args.actorEmail,
          args.actorRole,
          args.action,
          args.resourceType,
          args.resourceId,
          JSON.stringify(args.metadata),
          args.createdAt,
        ],
      );
    } catch {
      // Fail-open on auxiliary audit persistence when DB is unavailable in test/dev
    }
  }

  return {
    async createNotification(input) {
      const now = new Date().toISOString();
      const record: PortalNotification = {
        id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        recipientUserId: input.recipientUserId,
        recipientRole: input.recipientRole,
        category: input.category,
        title: input.title,
        message: input.message,
        status: input.status,
        actionRoute: input.actionRoute,
        entityType: input.entityType,
        entityId: input.entityId,
        read: false,
        createdAt: now,
      };
      memNotifications.unshift(record);
      await writeAuditRow({
        actorId: input.actorId || 'system',
        actorEmail: input.actorEmail || 'system@theleasingcompany.in',
        actorRole: input.actorRole || 'System',
        action: 'PORTAL_NOTIFICATION_CREATED',
        resourceType: RESOURCE_NOTIFICATION,
        resourceId: record.id,
        metadata: record as unknown as Record<string, unknown>,
        createdAt: now,
      });
      return structuredClone(record);
    },

    async listNotificationsForUser(userId: string) {
      if (!pool) {
        return memNotifications
          .filter((n) => n.recipientUserId === userId)
          .slice(0, 50)
          .map((n) => ({ ...structuredClone(n), read: memReads.has(`${userId}:${n.id}`) || n.read }));
      }
      try {
        const [notifRes, readRes] = await Promise.all([
          pool.query<{ resource_id: string; metadata: Record<string, unknown>; created_at: Date | string }>(
            `SELECT resource_id, metadata, created_at
             FROM public.tlc_audit_logs
             WHERE resource_type = $1
               AND metadata->>'recipientUserId' = $2
             ORDER BY created_at DESC
             LIMIT 50`,
            [RESOURCE_NOTIFICATION, userId],
          ),
          pool.query<{ resource_id: string }>(
            `SELECT resource_id
             FROM public.tlc_audit_logs
             WHERE resource_type = $1 AND actor_id = $2`,
            [RESOURCE_NOTIFICATION_READ, userId],
          ),
        ]);
        const readSet = new Set(readRes.rows.map((r) => String(r.resource_id)));
        return notifRes.rows.map((row) => {
          const m = (row.metadata || {}) as Record<string, unknown>;
          const id = String(m.id || row.resource_id);
          return {
            id,
            recipientUserId: String(m.recipientUserId || userId),
            recipientRole: typeof m.recipientRole === 'string' ? m.recipientRole : undefined,
            category: String(m.category || 'update'),
            title: String(m.title || 'Status update'),
            message: String(m.message || ''),
            status: typeof m.status === 'string' ? m.status : undefined,
            actionRoute: typeof m.actionRoute === 'string' ? m.actionRoute : undefined,
            entityType: typeof m.entityType === 'string' ? m.entityType : undefined,
            entityId: typeof m.entityId === 'string' ? m.entityId : undefined,
            read: readSet.has(id),
            createdAt:
              typeof m.createdAt === 'string'
                ? m.createdAt
                : row.created_at instanceof Date
                  ? row.created_at.toISOString()
                  : String(row.created_at),
          };
        });
      } catch {
        return memNotifications
          .filter((n) => n.recipientUserId === userId)
          .slice(0, 50)
          .map((n) => ({ ...structuredClone(n), read: memReads.has(`${userId}:${n.id}`) || n.read }));
      }
    },

    async markNotificationRead(notificationId: string, userId: string) {
      memReads.add(`${userId}:${notificationId}`);
      const now = new Date().toISOString();
      await writeAuditRow({
        actorId: userId,
        actorEmail: '',
        actorRole: 'User',
        action: 'PORTAL_NOTIFICATION_READ',
        resourceType: RESOURCE_NOTIFICATION_READ,
        resourceId: notificationId,
        metadata: { notificationId, userId, readAt: now },
        createdAt: now,
      });
      return true;
    },

    async saveReviewDecision(record) {
      const key = `${record.entityType}:${record.entityId}`;
      const clean: PortalReviewDecisionRecord = {
        entityType: record.entityType,
        entityId: record.entityId,
        decision: record.decision,
        reason: record.reason,
        ...(record.requestedDocuments?.length ? { requestedDocuments: record.requestedDocuments } : {}),
        reviewedBy: record.reviewedBy,
        reviewedByName: record.reviewedByName,
        reviewedAt: record.reviewedAt,
      };
      memDecisions.set(key, clean);
      await writeAuditRow({
        actorId: record.reviewedBy,
        actorEmail: record.actorEmail || '',
        actorRole: record.actorRole || 'Super Admin',
        action: `REVIEW_DECISION_${record.decision.toUpperCase().replace(/\s+/g, '_')}`,
        resourceType: RESOURCE_REVIEW_DECISION,
        resourceId: key,
        metadata: clean as unknown as Record<string, unknown>,
        createdAt: record.reviewedAt,
      });
      return structuredClone(clean);
    },

    async listReviewDecisions(entityType?: ReviewEntityType) {
      const map = new Map<string, PortalReviewDecisionRecord>();
      if (!pool) {
        for (const [k, v] of memDecisions.entries()) {
          if (!entityType || v.entityType === entityType) {
            map.set(v.entityId, structuredClone(v));
          }
        }
        return map;
      }
      try {
        const res = await pool.query<{ resource_id: string; metadata: Record<string, unknown> }>(
          `SELECT DISTINCT ON (resource_id) resource_id, metadata
           FROM public.tlc_audit_logs
           WHERE resource_type = $1
             ${entityType ? `AND metadata->>'entityType' = $2` : ''}
           ORDER BY resource_id, created_at DESC`,
          entityType ? [RESOURCE_REVIEW_DECISION, entityType] : [RESOURCE_REVIEW_DECISION],
        );
        for (const row of res.rows) {
          const m = (row.metadata || {}) as unknown as PortalReviewDecisionRecord;
          if (m.entityId && m.decision) {
            map.set(m.entityId, m);
          }
        }
      } catch {
        for (const v of memDecisions.values()) {
          if (!entityType || v.entityType === entityType) {
            map.set(v.entityId, structuredClone(v));
          }
        }
      }
      return map;
    },

    async createNewProjectRequest(input) {
      const now = new Date().toISOString();
      const record: NewProjectRequestRecord = {
        ...input,
        id: `prjreq_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        status: 'Pending Review',
        createdAt: now,
        updatedAt: now,
      };
      memProjectRequests.set(record.id, record);
      await writeAuditRow({
        actorId: input.submittedById,
        actorEmail: input.submittedByEmail || '',
        actorRole: input.submittedByRole,
        action: 'NEW_PROJECT_REQUEST_SUBMITTED',
        resourceType: RESOURCE_NEW_PROJECT_REQ,
        resourceId: record.id,
        metadata: record as unknown as Record<string, unknown>,
        createdAt: now,
      });
      return structuredClone(record);
    },

    async listNewProjectRequests(filter) {
      let items: NewProjectRequestRecord[] = [];
      if (!pool) {
        items = Array.from(memProjectRequests.values()).map((r) => structuredClone(r));
      } else {
        try {
          const res = await pool.query<{ resource_id: string; metadata: Record<string, unknown> }>(
            `SELECT DISTINCT ON (resource_id) resource_id, metadata
             FROM public.tlc_audit_logs
             WHERE resource_type = $1
             ORDER BY resource_id, created_at DESC`,
            [RESOURCE_NEW_PROJECT_REQ],
          );
          items = res.rows
            .map((r) => (r.metadata || {}) as unknown as NewProjectRequestRecord)
            .filter((r) => Boolean(r.id && r.officialName));
        } catch {
          items = Array.from(memProjectRequests.values()).map((r) => structuredClone(r));
        }
      }
      if (filter?.submittedById) {
        items = items.filter((r) => r.submittedById === filter.submittedById);
      }
      items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      return items;
    },

    async getNewProjectRequest(id: string) {
      const all = await this.listNewProjectRequests();
      return all.find((r) => r.id === id) ?? null;
    },

    async updateNewProjectRequest(id, patch, actor) {
      const existing = await this.getNewProjectRequest(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const updated: NewProjectRequestRecord = {
        ...existing,
        ...patch,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: now,
      };
      memProjectRequests.set(updated.id, updated);
      await writeAuditRow({
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: `NEW_PROJECT_REQUEST_${updated.status.toUpperCase().replace(/\s+/g, '_')}`,
        resourceType: RESOURCE_NEW_PROJECT_REQ,
        resourceId: updated.id,
        metadata: updated as unknown as Record<string, unknown>,
        createdAt: now,
      });
      return structuredClone(updated);
    },

    async addEnquiryFollowUp(input) {
      const now = new Date().toISOString();
      const record: EnquiryFollowUpRecord = {
        ...input,
        id: `efu_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        createdAt: now,
      };
      const existing = memFollowUps.get(input.enquiryId) ?? [];
      existing.unshift(record);
      memFollowUps.set(input.enquiryId, existing);
      await writeAuditRow({
        actorId: input.createdById,
        actorEmail: '',
        actorRole: input.createdByRole,
        action: 'ENQUIRY_FOLLOWUP_LOGGED',
        resourceType: RESOURCE_ENQUIRY_FOLLOWUP,
        resourceId: input.enquiryId,
        metadata: record as unknown as Record<string, unknown>,
        createdAt: now,
      });
      return structuredClone(record);
    },

    async listEnquiryFollowUps(enquiryId: string) {
      if (!pool) {
        return structuredClone(memFollowUps.get(enquiryId) ?? []);
      }
      try {
        const res = await pool.query<{ metadata: Record<string, unknown> }>(
          `SELECT metadata
           FROM public.tlc_audit_logs
           WHERE resource_type = $1 AND resource_id = $2
           ORDER BY created_at DESC
           LIMIT 50`,
          [RESOURCE_ENQUIRY_FOLLOWUP, enquiryId],
        );
        return res.rows.map((r) => r.metadata as unknown as EnquiryFollowUpRecord);
      } catch {
        return structuredClone(memFollowUps.get(enquiryId) ?? []);
      }
    },
  };
}
