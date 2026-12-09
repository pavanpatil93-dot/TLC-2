ALTER POLICY submission_submitter_create ON tlc.property_submissions WITH CHECK (
  state IN ('draft','submitted')
  AND submitted_by IN (
    SELECT id FROM tlc.accounts WHERE auth_subject = current_setting('tlc.auth_subject', true)
  )
  AND EXISTS (
    SELECT 1 FROM tlc.account_roles r JOIN tlc.accounts a ON a.id = r.account_id
    WHERE a.auth_subject = current_setting('tlc.auth_subject', true) AND a.approval_state = 'active'
    AND r.role IN ('admin','commercial_manager','residential_manager','inventory_manager','sales_executive','owner','broker','developer','client')
  )
);
