BEGIN;
ALTER TABLE tlc.property_enquiries
  ADD COLUMN web_broker_referrals jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN web_credited_broker uuid REFERENCES tlc.accounts(id) ON DELETE RESTRICT,
  ADD COLUMN web_visit_requested_at timestamptz,
  ADD CONSTRAINT web_broker_referrals_shape CHECK (jsonb_typeof(web_broker_referrals) = 'array' AND jsonb_array_length(web_broker_referrals) <= 5);
GRANT INSERT (id, web_broker_referrals, web_visit_requested_at) ON tlc.property_enquiries TO tlc_web_runtime;
GRANT SELECT ON tlc.property_enquiries TO tlc_web_runtime;
GRANT UPDATE (web_credited_broker) ON tlc.property_enquiries TO tlc_web_runtime;
CREATE POLICY web_enquiry_staff_read ON tlc.property_enquiries FOR SELECT TO tlc_web_runtime USING (
  web_consent_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM tlc.account_roles r JOIN tlc.accounts a ON a.id = r.account_id
    WHERE a.auth_subject = current_setting('tlc.auth_subject', true) AND a.approval_state = 'active'
    AND r.role IN ('admin', 'commercial_manager', 'residential_manager', 'inventory_manager', 'sales_executive', 'read_only')
  )
);
CREATE POLICY web_enquiry_admin_credit ON tlc.property_enquiries FOR UPDATE TO tlc_web_runtime USING (
  web_consent_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM tlc.account_roles r JOIN tlc.accounts a ON a.id = r.account_id
    WHERE a.auth_subject = current_setting('tlc.auth_subject', true) AND a.approval_state = 'active'
    AND r.role = 'admin'
  )
) WITH CHECK (
  web_credited_broker IS NULL OR web_broker_referrals @> jsonb_build_array(jsonb_build_object('brokerId', web_credited_broker::text))
);
COMMIT;
