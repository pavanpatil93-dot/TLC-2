import type { AuthenticatedPrincipal } from './roles.js';

const evidenceStates = ['source_invalid','legacy_or_unverified_registration','stale_binding','revoked','incomplete','inconsistent','current'] as const;
const acknowledgementStates = ['none','legacy','current','historical'] as const;
type EvidenceState = typeof evidenceStates[number];
type AcknowledgementState = typeof acknowledgementStates[number];

export interface DeveloperVisitStatus {
  visitId: string;
  evidenceState: EvidenceState;
  acknowledgementState: AcknowledgementState;
  attendanceRevision: string | null;
  attributionRevision: string | null;
  canRequestAcknowledgement: boolean;
  brokerageEligibility: 'Not determined';
}
export interface VisitStatusRepository {
  // Must query the exact persisted profile and project scope in the same snapshot.
  readVisitStatus(actorId: string, visitId: string): Promise<unknown>;
}
export interface VisitStatusQueryExecutor {
  query(sql: string, params: readonly string[]): Promise<{rows: readonly {status: unknown}[]}>;
}
export function createVisitStatusRepository(db: VisitStatusQueryExecutor): VisitStatusRepository {
  return {
    async readVisitStatus(actorId,visitId) {
      const result = await db.query('SELECT tlc_developer_sales.read_visit_status($1::text,$2::text) AS status',[actorId,visitId]);
      if (result.rows.length !== 1) throw new Error('Unexpected visit status result');
      return result.rows[0].status;
    },
  };
}

const key = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(v);
const revision = (v: unknown): v is string | null => v === null ||
  (typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n);
const roles = ['Developer','Admin','Super Administrator'];
type Session = Pick<AuthenticatedPrincipal,'id'|'role'|'status'|'tokenVerified'>;
export const VISIT_STATUS_HEADERS = Object.freeze({
  'Cache-Control': 'private, no-store, max-age=0',
  'Pragma': 'no-cache',
  'Vary': 'Authorization, Cookie',
});

function projectStatus(raw: unknown, visitId: string, role: string): DeveloperVisitStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string,unknown>;
  if (v.visitId !== visitId || !evidenceStates.includes(v.evidenceState as EvidenceState) ||
      !acknowledgementStates.includes(v.acknowledgementState as AcknowledgementState) ||
      !revision(v.attendanceRevision) || !revision(v.attributionRevision) ||
      typeof v.canRequestAcknowledgement !== 'boolean' || v.brokerageEligibility !== 'Not determined') return null;
  const evidenceState = v.evidenceState as EvidenceState;
  const acknowledgementState = v.acknowledgementState as AcknowledgementState;
  if ((evidenceState === 'current' && (!v.attendanceRevision || !v.attributionRevision)) ||
      (acknowledgementState === 'current' && evidenceState !== 'current')) return null;
  return {visitId,evidenceState,acknowledgementState,attendanceRevision:v.attendanceRevision,
    attributionRevision:v.attributionRevision,
    canRequestAcknowledgement:role === 'Developer' && evidenceState === 'current' &&
      acknowledgementState === 'none' && v.canRequestAcknowledgement === true,
    brokerageEligibility:'Not determined'};
}

/** Isolated HTTP contract, not a mounted route. Session must come from verified
 * middleware; caller applies returned headers to EVERY response, including errors.
 * Do not accept actor ID, role, membership or evidence from the request body.
 * Status is advisory only; every write reauthorizes and checks revision CAS.
 */
export async function readDeveloperVisitStatus(repo: VisitStatusRepository, session: Session | null,
  visitId: unknown): Promise<{status: 200|400|401|404|503;headers: typeof VISIT_STATUS_HEADERS;body: DeveloperVisitStatus|{error:string}}> {
  const error = (status: 400|401|404|503, message:string) => ({status,headers:VISIT_STATUS_HEADERS,body:{error:message}});
  if (!session || session.tokenVerified !== true || !key(session.id)) return error(401,'Authentication required');
  if (session.status !== 'Active' || !roles.includes(session.role)) return error(404,'Visit not found');
  if (!key(visitId)) return error(400,'Invalid visit identifier');
  try {
    const result = await repo.readVisitStatus(session.id,visitId);
    if (result === null) return error(404,'Visit not found');
    const body = projectStatus(result,visitId,session.role);
    if (!body) return error(503,'Visit status unavailable');
    return {status:200,headers:VISIT_STATUS_HEADERS,body};
  } catch {
    return error(503,'Visit status unavailable');
  }
}
