export type AuditTimelineAction =
  | 'Created'
  | 'Submitted'
  | 'Reviewed'
  | 'Published'
  | 'Edited'
  | 'Lifecycle Changed'
  | 'Archived'
  | 'Restored';

export interface AuditTimelineEvent {
  id: string;
  action: AuditTimelineAction;
  actorId: string;
  actorRole: string;
  actorName?: string;
  status: string;
  reason?: string;
  timestampUtc: string;
}

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_FULL_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

export function toIstDateKey(date: Date): string {
  return IST_DATE_FMT.format(date);
}

export function formatIstTimestampTooltip(utcIso?: string | null): string {
  if (!utcIso || typeof utcIso !== 'string' || !utcIso.trim()) {
    return 'Date unavailable';
  }
  const parsed = new Date(utcIso);
  if (Number.isNaN(parsed.getTime())) {
    return 'Date unavailable';
  }
  return `${IST_FULL_FMT.format(parsed)} IST`;
}

/**
 * Formats true publication age in Asia/Kolkata (IST) without future negative skew
 * and without ever falling back to modifiedAt/updatedAt as firstPublishedAt.
 */
export function formatPostedAgeIst(
  publishedAtUtc?: string | null,
  nowUtc: Date = new Date(),
): string {
  if (!publishedAtUtc || typeof publishedAtUtc !== 'string' || !publishedAtUtc.trim()) {
    return 'Date unavailable';
  }
  const pub = new Date(publishedAtUtc);
  if (Number.isNaN(pub.getTime()) || Number.isNaN(nowUtc.getTime())) {
    return 'Date unavailable';
  }
  const diffMs = nowUtc.getTime() - pub.getTime();
  if (diffMs < 0) {
    // Reject future skew cleanly; never render negative age
    return 'Date unavailable';
  }

  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const pubIstDay = toIstDateKey(pub);
  const nowIstDay = toIstDateKey(nowUtc);

  if (pubIstDay === nowIstDay) {
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    if (diffHours < 24) return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
    return 'Posted today';
  }

  const pubMidnightUtc = Date.parse(`${pubIstDay}T00:00:00Z`);
  const nowMidnightUtc = Date.parse(`${nowIstDay}T00:00:00Z`);
  const calendarDays = Math.round((nowMidnightUtc - pubMidnightUtc) / 86_400_000);

  if (calendarDays <= 1) return 'Posted yesterday';
  return `Posted ${calendarDays} days ago`;
}

export interface AttributionDisplayInput {
  submittedByName?: string | null;
  submittedByOrganization?: string | null;
  submitterVerified?: boolean;
  consentToDisplayAttribution?: boolean;
  firstPublishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  importedSourceAt?: string | null;
}

export interface AttributionDisplayResult {
  displayName: string | null;
  organization: string | null;
  isVerified: boolean;
  postedAgeLabel: string;
  postedTooltip: string;
  updatedTooltip: string;
  importedSourceTooltip: string | null;
}

export function getAttributionDisplay(
  input: AttributionDisplayInput,
  nowUtc: Date = new Date(),
): AttributionDisplayResult {
  const consented = input.consentToDisplayAttribution !== false;
  const displayName = consented && input.submittedByName?.trim() ? input.submittedByName.trim() : null;
  const organization = consented && input.submittedByOrganization?.trim() ? input.submittedByOrganization.trim() : null;
  const isVerified = Boolean(consented && input.submitterVerified && displayName);

  // Never let updatedAt masquerade as firstPublishedAt
  const pubSource = input.firstPublishedAt || input.createdAt || null;
  const postedAgeLabel = formatPostedAgeIst(pubSource, nowUtc);
  const postedTooltip = formatIstTimestampTooltip(pubSource);
  const updatedTooltip = formatIstTimestampTooltip(input.updatedAt);
  const importedSourceTooltip = input.importedSourceAt ? formatIstTimestampTooltip(input.importedSourceAt) : null;

  return {
    displayName,
    organization,
    isVerified,
    postedAgeLabel,
    postedTooltip,
    updatedTooltip,
    importedSourceTooltip,
  };
}

export function createAuditTimelineEvent(args: {
  id?: string;
  action: AuditTimelineAction;
  actorId: string;
  actorRole: string;
  actorName?: string;
  status: string;
  reason?: string;
  timestampUtc?: string;
}): AuditTimelineEvent {
  return {
    id: args.id || `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    action: args.action,
    actorId: args.actorId,
    actorRole: args.actorRole,
    ...(args.actorName ? { actorName: args.actorName } : {}),
    status: args.status,
    ...(args.reason ? { reason: args.reason } : {}),
    timestampUtc: args.timestampUtc || new Date().toISOString(),
  };
}
