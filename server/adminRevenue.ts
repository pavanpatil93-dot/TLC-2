import { Router, type Request } from 'express';
import type { Pool } from 'pg';
import { UserRole, type CrmDealItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import type { BrokerageLedgerStore } from './brokerageLedgerRoute.js';

// The existing immutable, private audit log holds versioned monthly targets.
// No schema migration, localStorage financial data or change to deal receipts.
export const TARGET_ACTION = 'ADMIN_MONTHLY_RECEIPT_TARGET_SET';
export const MAX_TARGET_PAISE = 100_000_000_000;
export function currentBusinessMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).formatToParts(now);
  return parts.find(p => p.type === 'year')!.value + '-' + parts.find(p => p.type === 'month')!.value;
}
export function validTarget(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= MAX_TARGET_PAISE);
}
export function monthlyReceiptSummary(deals: readonly CrmDealItem[], month: string) {
  let collectedPaise = 0, unreconciledDeals = 0;
  const seen = new Set<string>();
  for (const deal of deals) {
    if (!Array.isArray(deal.payments)) { unreconciledDeals++; continue; }
    for (const payment of deal.payments) {
      if (!payment.receivedAt?.startsWith(month + '-')) continue;
      const day = payment.receivedAt;
      const amount = Math.round(payment.amount * 100);
      const key = JSON.stringify([deal.id, payment.id]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
          new Date(day).toISOString().slice(0, 10) !== day || !payment.id || seen.has(key) ||
          !Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(collectedPaise + amount))
        throw new Error('Invalid receipt evidence');
      seen.add(key);
      collectedPaise += amount;
    }
  }
  return { collectedPaise, unreconciledDeals };
}
export interface RevenueTargetStore {
  get(month: string): Promise<number | null>;
  set(month: string, target: number | null, actor: AuthenticatedPrincipal): Promise<void>;
}
export function postgresRevenueTargets(pool: Pool): RevenueTargetStore {
  return {
    async get(month) {
      const result = await pool.query(
        "SELECT metadata->'targetPaise' AS target FROM public.tlc_audit_logs WHERE action=$1 AND resource_type='monthly_receipt_target' AND resource_id=$2 ORDER BY id DESC LIMIT 1",
        [TARGET_ACTION, month]);
      if (!result.rows.length) return null;
      const target = result.rows[0].target;
      if (!validTarget(target)) throw new Error('Invalid revenue target');
      return target;
    },
    async set(month, target, actor) {
      const result = await pool.query(
        "INSERT INTO public.tlc_audit_logs (actor_id,actor_email,actor_role,action,resource_type,resource_id,metadata) VALUES ($1,$2,$3,$4,'monthly_receipt_target',$5,$6::jsonb) RETURNING id",
        [actor.id, actor.email, actor.role, TARGET_ACTION, month, JSON.stringify({ targetPaise: target })]);
      if (result.rowCount !== 1) throw new Error('Target write not confirmed');
    },
  };
}
export function createAdminRevenueRouter(deps: {
  targets: RevenueTargetStore | null;
  ledger: BrokerageLedgerStore | null;
  getPrincipal: (req: Request) => AuthenticatedPrincipal | null;
  clock?: () => Date;
}) {
  const router = Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.vary('Authorization');
    const actor = deps.getPrincipal(req);
    if (!actor) { res.status(401).json({ ok: false, message: 'Authentication required.' }); return; }
    if (actor.role !== UserRole.SUPER_ADMIN || actor.status !== 'Active' || actor.tokenVerified !== true || !actor.id) {
      res.status(403).json({ ok: false, message: 'Super Admin only.' }); return;
    }
    if (!deps.targets || !deps.ledger) { res.status(503).json({ ok: false, message: 'Revenue database unavailable.' }); return; }
    next();
  });
  router.get('/', async (_req, res) => {
    try {
      const month = currentBusinessMonth(deps.clock?.());
      const [targetPaise, deals] = await Promise.all([deps.targets!.get(month), deps.ledger!.listDeals()]);
      res.json({ ok: true, month, targetPaise, ...monthlyReceiptSummary(deals, month) });
    } catch { res.status(503).json({ ok: false, message: 'Revenue data unavailable.' }); }
  });
  router.put('/target', async (req, res) => {
    const month = currentBusinessMonth(deps.clock?.());
    if (!req.body || typeof req.body !== 'object' || Object.keys(req.body).some(k => !['month','targetPaise'].includes(k)) ||
        req.body.month !== month || !validTarget(req.body.targetPaise)) {
      res.status(400).json({ ok: false, message: 'Enter a valid target for the current month.' }); return;
    }
    try {
      await deps.targets!.set(month, req.body.targetPaise, deps.getPrincipal(req)!);
      res.json({ ok: true, month, targetPaise: req.body.targetPaise });
    } catch { res.status(503).json({ ok: false, message: 'Target save was not confirmed.' }); }
  });
  return router;
}
