-- CRM Deals, Partial Brokerage Receipts, and Immutable Deal Audit Trail
-- Additive migration only. Zero existing inventory/CRM tables modified.
-- All tables enable Row-Level Security and revoke direct PostgREST browser roles (PUBLIC, anon, authenticated).
--
-- Rollback:
--   DROP TABLE IF EXISTS public.tlc_crm_deal_audit;
--   DROP TABLE IF EXISTS public.tlc_crm_deal_receipts;
--   DROP TABLE IF EXISTS public.tlc_crm_deals;

BEGIN;

CREATE TABLE IF NOT EXISTS public.tlc_crm_deals (
  id TEXT PRIMARY KEY,
  lead_id TEXT,
  client_id TEXT,
  property_id TEXT,
  broker_id TEXT,
  client_name TEXT NOT NULL,
  property_code TEXT NOT NULL,
  project_name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  transaction TEXT NOT NULL CHECK (transaction IN ('Lease', 'Sale')),
  deal_value NUMERIC(14, 2) NOT NULL CHECK (deal_value > 0),
  brokerage_amount NUMERIC(14, 2) NOT NULL CHECK (brokerage_amount > 0),
  gst_included BOOLEAN NOT NULL DEFAULT FALSE,
  brokerage_side TEXT NOT NULL DEFAULT 'Owner' CHECK (brokerage_side IN ('Owner', 'Client', 'Split')),
  stage TEXT NOT NULL,
  expected_close_date TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  assigned_to TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  reconciled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tlc_crm_deal_receipts (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES public.tlc_crm_deals(id) ON DELETE CASCADE,
  received_at TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  side TEXT NOT NULL DEFAULT 'Owner' CHECK (side IN ('Owner', 'Client')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tlc_crm_deal_receipt_ref
  ON public.tlc_crm_deal_receipts (deal_id, LOWER(TRIM(reference)));

CREATE TABLE IF NOT EXISTS public.tlc_crm_deal_audit (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES public.tlc_crm_deals(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_tlc_crm_deal_audit_deal
  ON public.tlc_crm_deal_audit (deal_id, timestamp ASC);

ALTER TABLE public.tlc_crm_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_crm_deal_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_crm_deal_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tlc_crm_deals FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_crm_deal_receipts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_crm_deal_audit FROM PUBLIC, anon, authenticated;

COMMIT;
