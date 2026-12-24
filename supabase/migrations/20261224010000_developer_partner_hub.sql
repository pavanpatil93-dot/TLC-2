-- Additive idempotent migration for P1-03 & P1-04:
-- Developer 30-day inventory reconfirmations, CP brokerage offers, CP empanelments, and client registration terms.
-- Preserves all existing production tables, projects, properties, brokers, and leads.

CREATE TABLE IF NOT EXISTS tlc_developer_reconfirmations (
  project_id TEXT PRIMARY KEY,
  stock_status TEXT NOT NULL CHECK (stock_status IN ('Active', 'Limited', 'Sold Out')),
  available_units_count INTEGER,
  note TEXT NOT NULL DEFAULT '',
  reconfirmed_by TEXT NOT NULL,
  reconfirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_due_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tlc_developer_cp_offers (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  developer_id TEXT NOT NULL,
  commission_type TEXT NOT NULL CHECK (commission_type IN ('SALE_PERCENT', 'LEASE_MONTHS', 'HYBRID')),
  commission_value NUMERIC(8,2) NOT NULL CHECK (commission_value > 0),
  payment_terms TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Active', 'Paused', 'Archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_cp_offers_project
  ON tlc_developer_cp_offers (project_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS tlc_developer_cp_empanelments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  broker_user_id TEXT NOT NULL,
  broker_profile_id TEXT,
  broker_name TEXT NOT NULL,
  broker_company TEXT NOT NULL DEFAULT '',
  broker_rera TEXT NOT NULL DEFAULT '',
  proposed_team_size INTEGER,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Suspended')),
  decision_reason TEXT,
  decided_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_cp_empanelments_project
  ON tlc_developer_cp_empanelments (project_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_cp_empanelments_broker
  ON tlc_developer_cp_empanelments (broker_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tlc_developer_registration_terms (
  project_id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  protection_window_days INTEGER NOT NULL CHECK (protection_window_days BETWEEN 1 AND 365),
  registration_lead_notice_hours INTEGER NOT NULL CHECK (registration_lead_notice_hours BETWEEN 0 AND 168),
  require_joint_site_visit BOOLEAN NOT NULL DEFAULT TRUE,
  client_phone_mode TEXT NOT NULL CHECK (client_phone_mode IN ('MASKED_LAST4', 'FULL_ON_VISIT_CONFIRM')),
  terms_summary TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tlc_developer_reconfirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_developer_cp_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_developer_cp_empanelments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_developer_registration_terms ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_reconfirmations FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_cp_offers FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_cp_empanelments FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_registration_terms FROM PUBLIC, anon, authenticated;
