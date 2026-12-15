-- REVIEW ONLY. Apply after cycle 03 proposal, only in disposable fixtures until DEV 1 approves.
BEGIN;
ALTER TABLE tlc_developer_sales.memberships ADD COLUMN revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0);
CREATE TABLE tlc_developer_sales.reviewers (
  account_id text NOT NULL,
  project_id text NOT NULL REFERENCES tlc_developer_sales.project_authorizations(project_id),
  active boolean NOT NULL DEFAULT false,
  PRIMARY KEY(account_id,project_id)
);
CREATE TABLE tlc_developer_sales.evidence_events (
  event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_kind text NOT NULL CHECK (event_kind IN ('membership_approved','membership_revoked','visit_registered')),
  actor_id text NOT NULL,
  project_id text NOT NULL,
  developer_id text NOT NULL,
  subject_id text NOT NULL,
  evidence_ref text NOT NULL,
  prior_revision bigint,
  new_revision bigint,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION tlc_developer_sales.reject_evidence_rewrite() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'evidence history is append-only'; END;
$$;
CREATE TRIGGER evidence_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.evidence_events
FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER evidence_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.evidence_events
FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();

-- Exact account IDs; callers must derive actor from a verified server session.
-- Scope bootstrap is intentionally not exposed. Existing project evidence is locked.
CREATE FUNCTION tlc_developer_sales.is_project_reviewer(p_actor text,p_project text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public.tlc_user_profiles
   WHERE user_id::text=p_actor AND role IN ('Admin','Super Administrator') AND status='Active' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM tlc_developer_sales.reviewers
   WHERE account_id=p_actor AND project_id=p_project AND active FOR SHARE;
  RETURN FOUND;
END;
$$;
CREATE FUNCTION tlc_developer_sales.valid_evidence_key(p_value text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(p_value ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$',false)
$$;

CREATE FUNCTION tlc_developer_sales.review_membership(
 p_actor text,p_account text,p_project text,p_developer text,p_approve boolean,
 p_expected_revision bigint,p_evidence_ref text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE a tlc_developer_sales.project_authorizations%ROWTYPE;
 m tlc_developer_sales.memberships%ROWTYPE;
 p jsonb; old_revision bigint;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor)
 OR NOT tlc_developer_sales.valid_evidence_key(p_account)
 OR NOT tlc_developer_sales.valid_evidence_key(p_evidence_ref)
 OR p_actor=p_account OR p_approve IS NULL OR p_expected_revision IS NULL
 OR p_expected_revision<0 THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,p_project) THEN RETURN 'denied'; END IF;
 -- Serialize absent-row creation as well as existing membership changes.
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations
 WHERE project_id=p_project AND developer_id=p_developer FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 IF p_approve THEN
   IF NOT a.approved OR NOT a.developer_association_verified THEN RETURN 'denied'; END IF;
   PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_account AND role='Developer' AND status='Active' FOR SHARE;
   IF NOT FOUND THEN RETURN 'denied'; END IF;
   SELECT payload INTO p FROM public.tlc_projects WHERE id::text=p_project FOR SHARE;
   IF NOT FOUND OR p->>'id' IS DISTINCT FROM p_project OR p->>'developerId' IS DISTINCT FROM p_developer
   OR p->>'division' IS DISTINCT FROM 'Commercial' OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified'
   THEN RETURN 'denied'; END IF;
 END IF;
 SELECT * INTO m FROM tlc_developer_sales.memberships
 WHERE account_id=p_account AND project_id=p_project AND developer_id=p_developer FOR UPDATE;
 old_revision:=CASE WHEN FOUND THEN m.revision ELSE 0 END;
 IF old_revision<>p_expected_revision THEN RETURN 'stale'; END IF;
 IF old_revision=0 AND NOT p_approve THEN RETURN 'denied'; END IF;
 IF old_revision>0 AND m.active=p_approve AND (NOT p_approve OR m.verified) THEN RETURN 'unchanged'; END IF;
 INSERT INTO tlc_developer_sales.memberships(account_id,project_id,developer_id,verified,active,reviewed_by,revision)
 VALUES(p_account,p_project,p_developer,p_approve,p_approve,p_actor,old_revision+1)
 ON CONFLICT(account_id,project_id,developer_id) DO UPDATE SET
 verified=excluded.verified,active=excluded.active,reviewed_by=excluded.reviewed_by,
 reviewed_at=clock_timestamp(),revision=excluded.revision;
 INSERT INTO tlc_developer_sales.evidence_events(event_kind,actor_id,project_id,developer_id,subject_id,evidence_ref,prior_revision,new_revision)
 VALUES(CASE WHEN p_approve THEN 'membership_approved' ELSE 'membership_revoked' END,
 p_actor,p_project,p_developer,p_account,p_evidence_ref,old_revision,old_revision+1);
 RETURN CASE WHEN p_approve THEN 'approved' ELSE 'revoked' END;
END;
$$;

-- Canonical registration identity is an independently verified source namespace/reference,
-- not a phone, contact name, enquiry ID, or a guessed deduplication window.
-- Existing visits remain unmapped; reconcile before runtime adoption.
ALTER TABLE tlc_developer_sales.visits ADD COLUMN source_namespace text, ADD COLUMN source_ref text,
 ADD CONSTRAINT visit_source_pair CHECK ((source_namespace IS NULL AND source_ref IS NULL) OR
 (tlc_developer_sales.valid_evidence_key(source_namespace) AND tlc_developer_sales.valid_evidence_key(source_ref))),
 ADD CONSTRAINT visit_source_unique UNIQUE(source_namespace,source_ref);

CREATE FUNCTION tlc_developer_sales.register_reviewed_visit(
 p_actor text,p_visit text,p_enquiry text,p_project text,p_developer text,
 p_namespace text,p_ref text,p_registered_at timestamptz,p_evidence_ref text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE a tlc_developer_sales.project_authorizations%ROWTYPE;
 v tlc_developer_sales.visits%ROWTYPE; p jsonb; e jsonb; u jsonb;
 consent_time timestamptz; inserted integer;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_visit)
 OR NOT tlc_developer_sales.valid_evidence_key(p_namespace) OR NOT tlc_developer_sales.valid_evidence_key(p_ref)
 OR NOT tlc_developer_sales.valid_evidence_key(p_evidence_ref)
 OR p_registered_at IS NULL OR NOT isfinite(p_registered_at) OR p_registered_at>clock_timestamp()
 THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,p_project) THEN RETURN 'denied'; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations
 WHERE project_id=p_project AND developer_id=p_developer FOR UPDATE;
 IF NOT FOUND OR NOT a.approved OR NOT a.developer_association_verified THEN RETURN 'denied'; END IF;
 SELECT payload INTO p FROM public.tlc_projects WHERE id::text=p_project FOR SHARE;
 IF NOT FOUND OR p->>'id' IS DISTINCT FROM p_project OR p->>'developerId' IS DISTINCT FROM p_developer
 OR p->>'division' IS DISTINCT FROM 'Commercial' OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified'
 THEN RETURN 'denied'; END IF;
 SELECT payload INTO e FROM public.tlc_enquiries WHERE id::text=p_enquiry FOR SHARE;
 IF NOT FOUND OR e->>'id' IS DISTINCT FROM p_enquiry OR e->>'projectId' IS DISTINCT FROM p_project
 OR e->>'kind' IS DISTINCT FROM 'Site Visit' OR e->'contactConsent' IS DISTINCT FROM 'true'::jsonb
 OR e->>'contactConsentVersion' IS DISTINCT FROM 'tlc-enquiry-contact-v1'
 OR coalesce(e->>'contactConsentAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
 THEN RETURN 'denied'; END IF;
 BEGIN consent_time:=(e->>'contactConsentAt')::timestamptz;
 EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN 'denied'; END;
 IF consent_time>p_registered_at THEN RETURN 'denied'; END IF;
 IF e->>'propertyId' IS NOT NULL THEN
   SELECT payload INTO u FROM public.tlc_properties WHERE id::text=e->>'propertyId' FOR SHARE;
   IF NOT FOUND OR u->>'id' IS DISTINCT FROM e->>'propertyId' OR u->>'projectId' IS DISTINCT FROM p_project
   OR u->>'portfolio' IS DISTINCT FROM 'Commercial' THEN RETURN 'denied'; END IF;
 END IF;
 INSERT INTO tlc_developer_sales.visits(visit_id,enquiry_id,project_id,developer_id,registered_at,
 registration_verified,reviewed_by,source_namespace,source_ref)
 VALUES(p_visit,p_enquiry,p_project,p_developer,p_registered_at,true,p_actor,p_namespace,p_ref)
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 IF inserted=0 THEN
   SELECT * INTO v FROM tlc_developer_sales.visits WHERE visit_id=p_visit;
   IF FOUND AND v.enquiry_id=p_enquiry AND v.project_id=p_project AND v.developer_id=p_developer
   AND v.registered_at=p_registered_at AND v.source_namespace=p_namespace AND v.source_ref=p_ref
   THEN RETURN 'already_registered'; END IF;
   RETURN 'conflict';
 END IF;
 INSERT INTO tlc_developer_sales.evidence_events(event_kind,actor_id,project_id,developer_id,subject_id,evidence_ref)
 VALUES('visit_registered',p_actor,p_project,p_developer,p_visit,p_evidence_ref);
 RETURN 'registered';
END;
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_developer_sales FROM PUBLIC;
COMMIT;
