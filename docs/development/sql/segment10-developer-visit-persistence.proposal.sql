-- REVIEW ONLY: not in a migration directory. Never run against live TLC without DEV 1 approval.
-- Separate private schema. No grants to browser roles; future server-only runtime grant
-- must be reviewed. Existing source tables are read/locked, never mutated here.
BEGIN;
CREATE SCHEMA tlc_developer_sales;
REVOKE ALL ON SCHEMA tlc_developer_sales FROM PUBLIC;

CREATE TABLE tlc_developer_sales.project_authorizations (
  project_id text PRIMARY KEY CHECK (project_id <> '' AND project_id = btrim(project_id)),
  developer_id text NOT NULL CHECK (developer_id <> '' AND developer_id = btrim(developer_id)),
  approved boolean NOT NULL DEFAULT false,
  developer_association_verified boolean NOT NULL DEFAULT false,
  reviewed_by text NOT NULL CHECK (btrim(reviewed_by) <> ''),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(project_id, developer_id)
);
CREATE TABLE tlc_developer_sales.memberships (
  account_id text NOT NULL CHECK (account_id <> '' AND account_id = btrim(account_id)),
  project_id text NOT NULL,
  developer_id text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT false,
  reviewed_by text NOT NULL CHECK (btrim(reviewed_by) <> ''),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(account_id, project_id, developer_id),
  FOREIGN KEY(project_id, developer_id) REFERENCES tlc_developer_sales.project_authorizations(project_id, developer_id)
);
CREATE TABLE tlc_developer_sales.visits (
  visit_id text PRIMARY KEY CHECK (visit_id <> '' AND visit_id = btrim(visit_id)),
  enquiry_id text NOT NULL CHECK (enquiry_id <> '' AND enquiry_id = btrim(enquiry_id)),
  project_id text NOT NULL,
  developer_id text NOT NULL,
  registered_at timestamptz NOT NULL,
  registration_verified boolean NOT NULL DEFAULT false,
  tlc_attribution_verified boolean NOT NULL DEFAULT false,
  attendance_verified boolean NOT NULL DEFAULT false,
  attended_at timestamptz,
  reviewed_by text NOT NULL CHECK (btrim(reviewed_by) <> ''),
  CHECK (NOT attendance_verified OR attended_at IS NOT NULL),
  CHECK (attended_at IS NULL OR attended_at >= registered_at),
  FOREIGN KEY(project_id, developer_id) REFERENCES tlc_developer_sales.project_authorizations(project_id, developer_id),
  UNIQUE(visit_id, enquiry_id, project_id, developer_id)
);
CREATE TABLE tlc_developer_sales.acknowledgements (
  visit_id text PRIMARY KEY,
  enquiry_id text NOT NULL,
  project_id text NOT NULL,
  developer_id text NOT NULL,
  acknowledged_by text NOT NULL,
  acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(visit_id, enquiry_id, project_id, developer_id)
    REFERENCES tlc_developer_sales.visits(visit_id, enquiry_id, project_id, developer_id),
  FOREIGN KEY(acknowledged_by, project_id, developer_id)
    REFERENCES tlc_developer_sales.memberships(account_id, project_id, developer_id)
);

-- SECURITY INVOKER intentionally. Trusted server must derive p_account_id from
-- a freshly verified session, never a client-supplied account ID. Acknowledge
-- only; no contact sharing, charging, booking or brokerage determination.
CREATE FUNCTION tlc_developer_sales.acknowledge_visit(p_account_id text, p_visit_id text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v tlc_developer_sales.visits%ROWTYPE;
  a tlc_developer_sales.project_authorizations%ROWTYPE;
  m tlc_developer_sales.memberships%ROWTYPE;
  p jsonb;
  e jsonb;
  u jsonb;
  consent_time timestamptz;
  inserted integer;
BEGIN
  IF p_account_id IS NULL OR p_account_id = '' OR p_account_id <> btrim(p_account_id)
     OR p_visit_id IS NULL OR p_visit_id = '' OR p_visit_id <> btrim(p_visit_id) THEN
    RETURN 'denied';
  END IF;

  -- Serialize retries; lock all authoritative source rows through the write.
  SELECT * INTO v FROM tlc_developer_sales.visits WHERE visit_id = p_visit_id FOR UPDATE;
  IF NOT FOUND OR NOT v.registration_verified OR NOT v.tlc_attribution_verified
     OR NOT v.attendance_verified OR v.attended_at IS NULL THEN RETURN 'denied'; END IF;

  -- Exact account ID only; never email, metadata, submitter or developer name.
  PERFORM 1 FROM public.tlc_user_profiles
   WHERE user_id::text = p_account_id AND role = 'Developer' AND status = 'Active' FOR SHARE;
  IF NOT FOUND THEN RETURN 'denied'; END IF;

  SELECT * INTO a FROM tlc_developer_sales.project_authorizations
    WHERE project_id = v.project_id AND developer_id = v.developer_id FOR SHARE;
  IF NOT FOUND OR NOT a.approved OR NOT a.developer_association_verified THEN RETURN 'denied'; END IF;

  SELECT * INTO m FROM tlc_developer_sales.memberships
    WHERE account_id = p_account_id AND project_id = v.project_id AND developer_id = v.developer_id FOR SHARE;
  IF NOT FOUND OR NOT m.active OR NOT m.verified THEN RETURN 'denied'; END IF;

  SELECT payload INTO p FROM public.tlc_projects WHERE id::text = v.project_id FOR SHARE;
  IF NOT FOUND OR p->>'id' IS DISTINCT FROM v.project_id
     OR p->>'developerId' IS DISTINCT FROM v.developer_id
     OR p->>'division' IS DISTINCT FROM 'Commercial'
     OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified' THEN RETURN 'denied'; END IF;

  SELECT payload INTO e FROM public.tlc_enquiries WHERE id::text = v.enquiry_id FOR SHARE;
  IF NOT FOUND OR e->>'id' IS DISTINCT FROM v.enquiry_id
     OR e->>'projectId' IS DISTINCT FROM v.project_id
     OR e->>'kind' IS DISTINCT FROM 'Site Visit'
     OR e->'contactConsent' IS DISTINCT FROM 'true'::jsonb
     OR e->>'contactConsentVersion' IS DISTINCT FROM 'tlc-enquiry-contact-v1'
     OR coalesce(e->>'contactConsentAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
     THEN RETURN 'denied'; END IF;

  IF e->>'propertyId' IS NOT NULL THEN
    SELECT payload INTO u FROM public.tlc_properties WHERE id::text = e->>'propertyId' FOR SHARE;
    IF NOT FOUND OR u->>'id' IS DISTINCT FROM e->>'propertyId'
       OR u->>'projectId' IS DISTINCT FROM v.project_id
       OR u->>'portfolio' IS DISTINCT FROM 'Commercial' THEN RETURN 'denied'; END IF;
  END IF;

  BEGIN
    consent_time := (e->>'contactConsentAt')::timestamptz;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
    RETURN 'denied';
  END;
  IF consent_time > v.registered_at OR v.registered_at > v.attended_at
     OR v.attended_at > clock_timestamp() THEN RETURN 'denied'; END IF;

  INSERT INTO tlc_developer_sales.acknowledgements
    (visit_id, enquiry_id, project_id, developer_id, acknowledged_by)
    VALUES (v.visit_id, v.enquiry_id, v.project_id, v.developer_id, p_account_id)
    ON CONFLICT (visit_id) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN CASE WHEN inserted = 1 THEN 'acknowledged' ELSE 'already_acknowledged' END;
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON FUNCTION tlc_developer_sales.acknowledge_visit(text,text) FROM PUBLIC;
COMMIT;
