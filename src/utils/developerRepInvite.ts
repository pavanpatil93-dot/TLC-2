export const DEVELOPER_REP_ROLE = 'developer_rep' as const;

export const DEVELOPER_REP_DESIGNATIONS = [
  'Sourcing Manager',
  'Leasing Manager',
  'Sales Person',
] as const;

export type DeveloperRepDesignation = (typeof DEVELOPER_REP_DESIGNATIONS)[number];

export interface DeveloperProjectInvite {
  id: string;
  token: string;
  projectId: string;
  roleLabel: DeveloperRepDesignation | string;
  expiresAt: string;
  usedAt?: string | null;
  createdBy: string;
}

export interface DeveloperRepContact {
  name: string;
  designation: string;
  mobile: string;
}

export function buildDeveloperRepInvitePath(token: string): string {
  return `/invite/developer/${encodeURIComponent(token.trim())}`;
}

export function buildDeveloperRepInviteWhatsAppUrl(params: {
  projectName: string;
  inviteUrl: string;
  designation?: string;
  repName?: string;
  phone?: string;
}): string {
  const greeting = params.repName ? `Hi ${params.repName}, ` : 'Hi, ';
  const roleText = params.designation ? ` as ${params.designation}` : '';
  const text = `${greeting}The Leasing Company (TLC) has invited you to manage "${params.projectName}"${roleText} directly on our portal (instant publish, zero email verification). Activate your single-use 7-day link here: ${params.inviteUrl}`;
  const digits = (params.phone || '').replace(/\D/g, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

/**
 * Single-use 7-day invite token validation.
 * Returns true ONLY if unused and not expired.
 */
export function isDeveloperInviteValid(
  invite: Pick<DeveloperProjectInvite, 'usedAt' | 'expiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!invite) return false;
  if (invite.usedAt) return false;
  const expiresMs = Date.parse(invite.expiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs > nowMs;
}

/**
 * Scoped project edit permission for developer_rep:
 * - Can ONLY edit assigned project(s) and add/edit properties inside them.
 * - Cannot edit unassigned projects.
 */
export function canDeveloperRepEditProject(
  role: string | null | undefined,
  assignedProjectIds: readonly string[],
  targetProjectId: string
): boolean {
  if (role !== DEVELOPER_REP_ROLE) return false;
  if (!targetProjectId) return false;
  return assignedProjectIds.includes(targetProjectId);
}

/**
 * developer_rep is strictly blocked from deleting projects, changing canonical
 * SEO slugs, or viewing other brokers'/owners' private contacts or WA-dump source CP data.
 */
export const DEVELOPER_REP_RESTRICTIONS = {
  canDeleteProject: false,
  canChangeCanonicalSeoSlug: false,
  canViewOtherBrokersOrOwnersPii: false,
  canViewWaDumpSourceCp: false,
  instantPublishBadge: 'Developer Direct',
} as const;

/**
 * Role-based contact visibility:
 * - Public / Client / anonymous: NEVER expose developer rep phone/contact (returns null).
 * - Registered Broker / Admin / Super Admin: can see name, designation, and direct mobile.
 */
export function getDeveloperContactForViewer(
  viewerRole: string | null | undefined,
  rep: DeveloperRepContact | null | undefined
): DeveloperRepContact | null {
  if (!rep) return null;
  const role = (viewerRole || '').trim().toLowerCase();
  const allowed =
    role === 'broker' ||
    role === 'registered_broker' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'superadmin' ||
    role === 'staff';
  if (!allowed) return null;
  return {
    name: rep.name,
    designation: rep.designation,
    mobile: rep.mobile,
  };
}

export function generateLeadTagId(seed?: number): string {
  const num =
    seed != null && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) % 10000
      : Math.floor(1000 + Math.random() * 9000);
  return `TLC-TAG-${String(num).padStart(4, '0')}`;
}

export function formatIstTimestamp(date: Date = new Date()): string {
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function buildLeadTagWhatsAppMessage(params: {
  tagId: string;
  projectName: string;
  clientName: string;
  requirementSummary: string;
  istTimestamp: string;
}): string {
  return `[TLC OFFICIAL LEAD TAG] | Tag ID: ${params.tagId} | Project: ${params.projectName} | Client: ${params.clientName} | Req: ${params.requirementSummary} | Channel Partner: The Leasing Company (RERA Registered) | Date/Time: ${params.istTimestamp} — Please confirm lead registration.`;
}

export function buildLeadTagWhatsAppUrl(params: {
  phone: string;
  tagId: string;
  projectName: string;
  clientName: string;
  requirementSummary: string;
  istTimestamp?: string;
}): string {
  const digits = params.phone.replace(/\D/g, '');
  const message = buildLeadTagWhatsAppMessage({
    tagId: params.tagId,
    projectName: params.projectName,
    clientName: params.clientName,
    requirementSummary: params.requirementSummary,
    istTimestamp: params.istTimestamp || formatIstTimestamp(),
  });
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
