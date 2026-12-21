export type ProjectPublicationState =
  | 'Draft'
  | 'Under Review'
  | 'Approved'
  | 'Published'
  | 'Returned for Correction'
  | 'Withdrawn';
export type ProjectPublicationAction =
  | 'submit'
  | 'approve'
  | 'publish'
  | 'return_for_correction'
  | 'unpublish'
  | 'withdraw'
  | 'reopen';
export interface PublicationEvent {
  from: ProjectPublicationState;
  to: ProjectPublicationState;
  actorId: string;
  at: string;
  reason: string;
}
export interface PublicationContext {
  state: ProjectPublicationState;
  action: ProjectPublicationAction;
  actorId: string;
  role: string;
  active: boolean;
  commercial: boolean;
  duplicate: boolean;
  evidenceConfirmed: boolean;
  reason: string;
  at: string;
}
// Pure policy: caller must obtain identity and evidence from trusted server state
// and persist the event and state atomically with a compare-and-set.
const APPROVAL_POLICY_ROLES = new Set([
  'SUPER_ADMIN',
  'SUPER ADMINISTRATOR',
  'ADMIN',
  'COMMERCIAL_MANAGER',
  'COMMERCIAL MANAGER',
  'RESIDENTIAL_MANAGER',
  'RESIDENTIAL MANAGER',
  'INVENTORY_MANAGER',
  'INVENTORY MANAGER',
]);

const SUBMIT_ONLY_POLICY_ROLES = new Set([
  'SALES_EXECUTIVE',
  'SALES EXECUTIVE',
]);

export function projectPublicationTransition(c: PublicationContext): PublicationEvent | null {
  const roleKey = String(c.role || '').trim().toUpperCase();
  const isApproval = APPROVAL_POLICY_ROLES.has(roleKey);
  const isSubmitter = SUBMIT_ONLY_POLICY_ROLES.has(roleKey) && (c.action === 'submit' || c.action === 'reopen');
  if (!c.active || (!isApproval && !isSubmitter) || !c.actorId.trim() || !c.commercial ||
      !c.reason.trim() || c.reason.length > 500 || !Number.isFinite(Date.parse(c.at))) return null;
  let to: ProjectPublicationState;
  if (c.action === 'submit' && (c.state === 'Draft' || c.state === 'Withdrawn' || c.state === 'Returned for Correction')) to = 'Under Review';
  else if (c.action === 'reopen' && (c.state === 'Withdrawn' || c.state === 'Returned for Correction')) to = 'Draft';
  else if (c.action === 'return_for_correction' && (c.state === 'Under Review' || c.state === 'Approved')) to = 'Returned for Correction';
  else if (c.action === 'approve' && c.state === 'Under Review' && !c.duplicate && c.evidenceConfirmed) to = 'Approved';
  else if (c.action === 'publish' && c.state === 'Approved' && !c.duplicate && c.evidenceConfirmed) to = 'Published';
  else if (c.action === 'unpublish' && c.state === 'Published') to = 'Withdrawn';
  else if (c.action === 'withdraw' && (c.state === 'Published' || c.state === 'Approved' || c.state === 'Under Review')) to = 'Withdrawn';
  else return null;
  return {from:c.state,to,actorId:c.actorId,at:c.at,reason:c.reason.trim()};
}
