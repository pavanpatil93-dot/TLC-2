import type { CrmDealItem, JointDealSplitSummary } from '../types/tlc';
import { BrokerageMath } from './calculations';

const paise = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
const rupees = (amount: number) => Math.round(amount) / 100;

/**
 * Computes net commission split per Master Blueprint V1.0 Q037:
 * - Joint broker split: 50:50 net after approved expenses
 * - External referral: 20% of TLC brokerage share
 * - No commission on unsuccessful closure (Closed Lost)
 * - Settlement eligible only after full collection and successful closure
 */
export function calculateJointBrokerSplit(deal: {
  brokerageAmount: number;
  gstIncluded?: boolean;
  payments?: CrmDealItem['payments'];
  stage?: string;
  isJointDeal?: boolean;
  approvedExpenses?: number;
  hasExternalReferral?: boolean;
}): JointDealSplitSummary {
  const grossPaise = Math.max(0, Number.isFinite(deal.brokerageAmount) ? paise(deal.brokerageAmount) : 0);
  const rawExpensePaise = Math.max(
    0,
    Number.isFinite(deal.approvedExpenses) ? paise(deal.approvedExpenses ?? 0) : 0,
  );
  const expensePaise = Math.min(grossPaise, rawExpensePaise);
  const netPaise = Math.max(0, grossPaise - expensePaise);
  const isJointDeal = Boolean(deal.isJointDeal);
  const hasExternalReferral = Boolean(deal.hasExternalReferral);

  if (deal.stage === 'Closed Lost') {
    return {
      grossBrokerage: rupees(grossPaise),
      approvedExpenses: rupees(expensePaise),
      netCommission: rupees(netPaise),
      isJointDeal,
      tlcShare: 0,
      coBrokerShare: 0,
      hasExternalReferral,
      externalReferralShare: 0,
      tlcNetRetained: 0,
      settlementEligible: false,
    };
  }

  const coBrokerPaise = isJointDeal ? Math.floor(netPaise / 2) : 0;
  const tlcPaise = netPaise - coBrokerPaise;
  const externalReferralPaise = hasExternalReferral ? Math.round(tlcPaise * 0.2) : 0;
  const tlcNetRetainedPaise = Math.max(0, tlcPaise - externalReferralPaise);

  const payablePaise = paise(
    BrokerageMath.totalWithGst(rupees(grossPaise), Boolean(deal.gstIncluded)),
  );
  const receivedPaise = Array.isArray(deal.payments)
    ? deal.payments.reduce(
        (sum, p) => sum + (Number.isFinite(p.amount) && p.amount > 0 ? paise(p.amount) : 0),
        0,
      )
    : 0;
  const isSuccessfulClosure =
    deal.stage === 'Commission Collected' || deal.stage === 'Closed Won';
  const settlementEligible =
    isSuccessfulClosure &&
    Array.isArray(deal.payments) &&
    payablePaise > 0 &&
    receivedPaise >= payablePaise;

  return {
    grossBrokerage: rupees(grossPaise),
    approvedExpenses: rupees(expensePaise),
    netCommission: rupees(netPaise),
    isJointDeal,
    tlcShare: rupees(tlcPaise),
    coBrokerShare: rupees(coBrokerPaise),
    hasExternalReferral,
    externalReferralShare: rupees(externalReferralPaise),
    tlcNetRetained: rupees(tlcNetRetainedPaise),
    settlementEligible,
  };
}

/** Legacy stage-only records have unknown collection status, not proven zero receipts. */
export function summarizeBrokerageLedger(deals: readonly CrmDealItem[]) {
  let totalDue = 0, received = 0, unreconciledDeals = 0;
  for (const deal of deals) {
    const payable = BrokerageMath.totalWithGst(deal.brokerageAmount, deal.gstIncluded);
    if (!Number.isFinite(payable) || payable < 0) continue;
    totalDue += paise(payable);
    if (!Array.isArray(deal.payments)) {
      unreconciledDeals++;
      continue;
    }
    for (const payment of deal.payments) {
      if (Number.isFinite(payment.amount) && payment.amount > 0) received += paise(payment.amount);
    }
  }
  return { totalDue: rupees(totalDue), received: rupees(received), outstanding: rupees(Math.max(0, totalDue - received)), unreconciledDeals };
}

export function validateBrokerageReceipt(
  deal: CrmDealItem,
  receipt: { amount: number; receivedAt: string; reference: string },
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(receipt.amount) || receipt.amount <= 0 || paise(receipt.amount) <= 0)
    return { ok: false, error: 'Enter a valid amount above zero.' };
  const date = receipt.receivedAt;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
    return { ok: false, error: 'Enter a valid receipt date.' };
  if (!receipt.reference.trim()) return { ok: false, error: 'A payment reference is required.' };
  if ((deal.payments ?? []).some((p) => p.reference.trim().toLowerCase() === receipt.reference.trim().toLowerCase()))
    return { ok: false, error: 'This payment reference is already recorded for this deal.' };
  const outstanding = summarizeBrokerageLedger([deal]).outstanding;
  if (paise(receipt.amount) > paise(outstanding))
    return { ok: false, error: 'Receipt exceeds agreed outstanding brokerage. Reconcile the deal first.' };
  return { ok: true };
}
