-- Additive idempotent migration for Super Admin Project Claim Requests workflow
-- Extends existing tlc_developer_project_claims table without creating a duplicate system.

ALTER TABLE tlc_developer_project_claims
  DROP CONSTRAINT IF EXISTS tlc_developer_project_claims_status_check;

ALTER TABLE tlc_developer_project_claims
  ADD CONSTRAINT tlc_developer_project_claims_status_check
  CHECK (status IN ('Submitted', 'Under Review', 'Documents Requested', 'Needs Correction', 'Approved', 'Rejected'));

ALTER TABLE tlc_developer_project_claims
  ADD COLUMN IF NOT EXISTS developer_name TEXT,
  ADD COLUMN IF NOT EXISTS developer_company TEXT,
  ADD COLUMN IF NOT EXISTS developer_email TEXT,
  ADD COLUMN IF NOT EXISTS developer_phone TEXT,
  ADD COLUMN IF NOT EXISTS developer_rera TEXT,
  ADD COLUMN IF NOT EXISTS verification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS audit_history JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_tlc_dev_claims_status
  ON tlc_developer_project_claims (status, created_at DESC);
