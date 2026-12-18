import type { CrmDealItem } from '../types/tlc';
import { BrokerageMath } from './calculations';

const paise = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
const rupees = (amount: number) => Math.round(amount) / 100;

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
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
    return { ok: false, error: 'Enter a valid receipt date.' };
  if (!receipt.reference.trim()) return { ok: false, error: 'A payment reference is required.' };
  if ((deal.payments ?? []).some((p) => p.reference.trim().toLowerCase() === receipt.reference.trim().toLowerCase()))
    return { ok: false, error: 'This payment reference is already recorded for this deal.' };
  const outstanding = summarizeBrokerageLedger([deal]).outstanding;
  if (paise(receipt.amount) > paise(outstanding))
    return { ok: false, error: 'Receipt exceeds agreed outstanding brokerage. Reconcile the deal first.' };
  return { ok: true };
}
