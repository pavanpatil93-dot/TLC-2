BEGIN;
CREATE POLICY account_create_public_profile ON tlc.accounts FOR INSERT WITH CHECK (
  auth_subject = current_setting('tlc.auth_subject', true)
  AND account_kind IN ('broker', 'owner', 'client')
  AND approval_state = 'active'
);
CREATE POLICY role_create_public_profile ON tlc.account_roles FOR INSERT WITH CHECK (
  role IN ('broker', 'owner', 'client')
  AND EXISTS (
    SELECT 1 FROM tlc.accounts a
    WHERE a.id = account_id AND a.auth_subject = current_setting('tlc.auth_subject', true)
    AND a.account_kind = role AND a.approval_state = 'active'
  )
);
ALTER TABLE tlc.accounts ADD COLUMN IF NOT EXISTS agency_name text;
ALTER TABLE tlc.accounts ADD COLUMN IF NOT EXISTS service_areas text;
CREATE UNIQUE INDEX IF NOT EXISTS submission_request_identity
ON tlc.property_submissions (submitted_by, (proposed_values->>'requestId'));
-- Grant only to the restricted website runtime role.
GRANT INSERT ON tlc.accounts, tlc.account_roles TO tlc_web_runtime;
COMMIT;
