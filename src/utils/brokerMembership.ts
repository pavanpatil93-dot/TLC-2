import type {
  BrokerCreditLedgerEntry,
  BrokerMembershipRequest,
  BrokerMembershipTier,
  BrokerProfile,
} from '../types/tlc.js';

export interface BrokerMembershipPlan {
  tier: BrokerMembershipTier;
  label: string;
  monthlyFeeInr: number;
  activeListingLimit: number;
  monthlyContactCredits: number;
  betaAvailable: boolean;
  summary: string;
}

export const BROKER_MEMBERSHIP_PLANS: Record<BrokerMembershipTier, BrokerMembershipPlan> = {
  Free: {
    tier: 'Free',
    label: 'Free',
    monthlyFeeInr: 0,
    activeListingLimit: 50,
    monthlyContactCredits: 0,
    betaAvailable: true,
    summary: '50 active commercial listings · Beta free access',
  },
  Basic: {
    tier: 'Basic',
    label: 'Basic',
    monthlyFeeInr: 999,
    activeListingLimit: 100,
    monthlyContactCredits: 20,
    betaAvailable: false,
    summary: '₹999/month · 100 active listings · 20 contact credits (Finance/Admin approval required)',
  },
  Pro: {
    tier: 'Pro',
    label: 'Pro',
    monthlyFeeInr: 2499,
    activeListingLimit: 250,
    monthlyContactCredits: 60,
    betaAvailable: false,
    summary: '₹2,499/month · 250 active listings · 60 contact credits (Finance/Admin approval required)',
  },
};

export const BROKER_MEMBERSHIP_TIER_ORDER: readonly BrokerMembershipTier[] = ['Free', 'Basic', 'Pro'];

export interface BrokerMembershipSummary {
  tier: BrokerMembershipTier;
  activeListingLimit: number;
  activeCount: number;
  remainingListings: number;
  contactCreditsBalance: number;
  paidActivationEnabled: false;
  pendingRequest: BrokerMembershipRequest | null;
  creditLedger: BrokerCreditLedgerEntry[];
  plans: BrokerMembershipPlan[];
}

export function normalizeBrokerMembershipTier(raw: unknown): BrokerMembershipTier {
  if (raw === 'Basic' || raw === 'Pro' || raw === 'Free') return raw;
  return 'Free';
}

export function resolveBrokerMembershipSummary(
  profile: Pick<
    BrokerProfile,
    'membershipTier' | 'contactCreditsBalance' | 'membershipRequest' | 'creditLedger'
  > | null | undefined,
  activeCount: number,
  freeTierLimit = BROKER_MEMBERSHIP_PLANS.Free.activeListingLimit,
): BrokerMembershipSummary {
  const tier = normalizeBrokerMembershipTier(profile?.membershipTier);
  const plan = BROKER_MEMBERSHIP_PLANS[tier];
  const activeListingLimit = tier === 'Free' ? freeTierLimit : plan.activeListingLimit;
  const safeActiveCount = Math.max(0, Math.floor(Number(activeCount) || 0));
  const remainingListings = Math.max(0, activeListingLimit - safeActiveCount);
  const contactCreditsBalance = Math.max(
    0,
    Math.floor(Number(profile?.contactCreditsBalance) || 0),
  );
  const pendingRequest =
    profile?.membershipRequest?.status === 'Pending Admin Approval'
      ? profile.membershipRequest
      : null;
  const creditLedger = Array.isArray(profile?.creditLedger) ? profile.creditLedger : [];

  return {
    tier,
    activeListingLimit,
    activeCount: safeActiveCount,
    remainingListings,
    contactCreditsBalance,
    paidActivationEnabled: false,
    pendingRequest,
    creditLedger,
    plans: BROKER_MEMBERSHIP_TIER_ORDER.map((key) => BROKER_MEMBERSHIP_PLANS[key]),
  };
}
