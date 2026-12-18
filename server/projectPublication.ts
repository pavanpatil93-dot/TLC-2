export type ProjectPublicationState = 'Draft' | 'Under Review' | 'Approved' | 'Published' | 'Withdrawn';
export type ProjectPublicationAction = 'submit' | 'approve' | 'publish' | 'withdraw' | 'reopen';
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
export function projectPublicationTransition(c: PublicationContext): PublicationEvent | null {
  if (!c.active || c.role !== 'SUPER_ADMIN' || !c.actorId.trim() || !c.commercial ||
      !c.reason.trim() || c.reason.length > 500 || !Number.isFinite(Date.parse(c.at))) return null;
  let to: ProjectPublicationState;
  if (c.action === 'submit' && (c.state === 'Draft' || c.state === 'Withdrawn')) to = 'Under Review';
  else if (c.action === 'reopen' && c.state === 'Withdrawn') to = 'Draft';
  else if (c.action === 'approve' && c.state === 'Under Review' && !c.duplicate && c.evidenceConfirmed) to = 'Approved';
  else if (c.action === 'publish' && c.state === 'Approved' && !c.duplicate && c.evidenceConfirmed) to = 'Published';
  else if (c.action === 'withdraw' && (c.state === 'Published' || c.state === 'Approved' || c.state === 'Under Review')) to = 'Withdrawn';
  else return null;
  return {from:c.state,to,actorId:c.actorId,at:c.at,reason:c.reason.trim()};
}
