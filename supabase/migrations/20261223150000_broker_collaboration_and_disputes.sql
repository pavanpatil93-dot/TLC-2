-- Additive migration for Broker Collaboration & Referral Disputes (TLC-BROKER-CONNECT-P001)
-- Safe to run multiple times; preserves all existing production tables and data.

CREATE TABLE IF NOT EXISTS broker_collaborations (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  requester_company TEXT,
  target_broker_id TEXT NOT NULL,
  target_broker_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('Property Sourcing', 'Client Requirement', 'Co-Brokerage')),
  reference_code TEXT,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  proposed_split TEXT,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Declined', 'Withdrawn', 'Reported', 'Blocked')),
  contact_shared BOOLEAN NOT NULL DEFAULT FALSE,
  report_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_broker_collaborations_actors
  ON broker_collaborations (requester_id, target_broker_id, status);

CREATE TABLE IF NOT EXISTS referral_disputes (
  id TEXT PRIMARY KEY,
  claimant_id TEXT NOT NULL,
  claimant_name TEXT NOT NULL,
  respondent_id TEXT,
  lead_or_property_ref TEXT NOT NULL,
  referral_token TEXT,
  reason TEXT NOT NULL,
  evidence_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Review', 'Resolved - Claimant', 'Resolved - Respondent', 'Dismissed')),
  resolution_notes TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_disputes_claimant
  ON referral_disputes (claimant_id, status);

ALTER TABLE public.broker_collaborations ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.broker_collaborations FROM PUBLIC, anon, authenticated;

ALTER TABLE public.referral_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.referral_disputes FROM PUBLIC, anon, authenticated;
