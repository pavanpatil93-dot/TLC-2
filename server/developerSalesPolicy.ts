/**
 * Segment 10: read-only acquisition milestone policy.
 * Inputs must be produced by a trusted server-side reconciliation process,
 * never by public request bodies or browser-provided counts.
 * This module does not authorize billing, lead distribution or commissions.
 */
export const BROKER_FREE_TARGET = 100;
export const DEVELOPER_FREE_LEAD_TARGET = 10_000;

export interface VerifiedBrokerIdentity {
  canonicalBrokerId: string;
  verified: boolean;
}
export interface QualifiedDeveloperLead {
  canonicalLeadKey: string;
  scopeId: string;
  genuineVerified: boolean;
  commercialProjectVerified: boolean;
  tlcAttributionVerified: boolean;
}
export interface AcquisitionEvidence {
  brokerPopulationComplete: boolean;
  brokers: readonly VerifiedBrokerIdentity[];
  approvedLeadScopeId: string | null;
  leadPopulationComplete: boolean;
  leads: readonly QualifiedDeveloperLead[];
}

function milestone(count: number | null, target: number) {
  return {
    count,
    target,
    remaining: count === null ? null : Math.max(0, target - count),
    state: count === null ? 'Unverified' as const
      : count >= target ? 'Approval review required' as const
      : 'Free acquisition' as const,
    chargingEnabled: false as const,
  };
}

function validKey(key: string): boolean {
  return typeof key === 'string' && key.length > 0 && key === key.trim();
}

export function evaluateAcquisitionMilestones(evidence: AcquisitionEvidence) {
  const brokerIds = new Set<string>();
  for (const broker of evidence.brokers) {
    if (broker.verified === true && validKey(broker.canonicalBrokerId)) {
      brokerIds.add(broker.canonicalBrokerId);
    }
  }
  const scope = evidence.approvedLeadScopeId;
  const leadIds = new Set<string>();
  if (scope !== null && validKey(scope)) {
    for (const lead of evidence.leads) {
      if (lead.scopeId === scope && lead.genuineVerified === true &&
          lead.commercialProjectVerified === true && lead.tlcAttributionVerified === true &&
          validKey(lead.canonicalLeadKey)) {
        leadIds.add(lead.canonicalLeadKey);
      }
    }
  }
  return {
    brokers: milestone(evidence.brokerPopulationComplete === true ? brokerIds.size : null, BROKER_FREE_TARGET),
    developerLeads: milestone(evidence.leadPopulationComplete === true && scope !== null && validKey(scope)
      ? leadIds.size : null, DEVELOPER_FREE_LEAD_TARGET),
    paidServicesEnabled: false as const,
  };
}
