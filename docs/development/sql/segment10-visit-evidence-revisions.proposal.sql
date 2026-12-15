-- REVIEW ONLY: Cycle 05. Apply after Cycle 04 in disposable fixtures only.
BEGIN;
CREATE TABLE tlc_developer_sales.visit_evidence_history (
 visit_id text NOT NULL REFERENCES tlc_developer_sales.visits(visit_id),
 evidence_kind text NOT NULL CHECK(evidence_kind IN ('attendance','attribution')),
 revision bigint NOT NULL CHECK(revision>0),
 verified boolean NOT NULL,
 attended_at timestamptz,
 actor_id text NOT NULL,
 source_binding jsonb NOT NULL,
 evidence_ref text NOT NULL UNIQUE CHECK(tlc_developer_sales.valid_evidence_key(evidence_ref)),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(visit_id,evidence_kind,revision),
 CHECK ((evidence_kind='attendance' AND verified AND attended_at IS NOT NULL) OR
        ((evidence_kind='attribution' OR NOT verified) AND attended_at IS NULL))
);
CREATE TABLE tlc_developer_sales.acknowledgement_evidence (
 visit_id text PRIMARY KEY REFERENCES tlc_developer_sales.acknowledgements(visit_id),
 attendance_kind text GENERATED ALWAYS AS ('attendance'::text) STORED,
 attribution_kind text GENERATED ALWAYS AS ('attribution'::text) STORED,
 attendance_revision bigint NOT NULL,
 attribution_revision bigint NOT NULL,
 FOREIGN KEY(visit_id,attendance_kind,attendance_revision)
 REFERENCES tlc_developer_sales.visit_evidence_history(visit_id,evidence_kind,revision),
 FOREIGN KEY(visit_id,attribution_kind,attribution_revision)
 REFERENCES tlc_developer_sales.visit_evidence_history(visit_id,evidence_kind,revision)
);
CREATE TRIGGER history_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.visit_evidence_history
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER history_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.visit_evidence_history
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER ack_evidence_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.acknowledgement_evidence
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER ack_evidence_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.acknowledgement_evidence
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER ack_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.acknowledgements
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER ack_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.acknowledgements
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();

-- Trusted server must independently validate evidence provenance, derive actor from
-- verified session and provide opaque unique evidence reference. No caller-supplied
-- request fields should be forwarded unchecked. No consent to share contacts implied.
CREATE FUNCTION tlc_developer_sales.review_visit_evidence(
 p_actor text,p_visit text,p_kind text,p_verified boolean,p_expected_revision bigint,
 p_evidence_ref text,p_attended_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v tlc_developer_sales.visits%ROWTYPE;
 prior tlc_developer_sales.visit_evidence_history%ROWTYPE;
 a tlc_developer_sales.project_authorizations%ROWTYPE;
 p jsonb; e jsonb; u jsonb; consent_time timestamptz; old_revision bigint; inserted integer; binding jsonb;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor)
 OR NOT tlc_developer_sales.valid_evidence_key(p_visit)
 OR NOT tlc_developer_sales.valid_evidence_key(p_evidence_ref)
 OR p_kind IS NULL OR p_kind NOT IN ('attendance','attribution')
 OR p_verified IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0
 THEN RETURN 'denied'; END IF;
 SELECT * INTO v FROM tlc_developer_sales.visits WHERE visit_id=p_visit FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,v.project_id) THEN RETURN 'denied'; END IF;
 IF p_kind='attendance' AND p_verified THEN
   IF p_attended_at IS NULL OR NOT isfinite(p_attended_at) OR p_attended_at<v.registered_at OR p_attended_at>clock_timestamp()
   THEN RETURN 'denied'; END IF;
 ELSIF p_attended_at IS NOT NULL THEN RETURN 'denied'; END IF;
 IF p_verified THEN
   IF NOT v.registration_verified OR NOT tlc_developer_sales.valid_evidence_key(v.source_namespace)
   OR NOT tlc_developer_sales.valid_evidence_key(v.source_ref) THEN RETURN 'denied'; END IF;
   SELECT * INTO a FROM tlc_developer_sales.project_authorizations
   WHERE project_id=v.project_id AND developer_id=v.developer_id FOR SHARE;
   IF NOT FOUND OR NOT a.approved OR NOT a.developer_association_verified THEN RETURN 'denied'; END IF;
   SELECT payload INTO p FROM public.tlc_projects WHERE id::text=v.project_id FOR SHARE;
   IF NOT FOUND OR p->>'id' IS DISTINCT FROM v.project_id OR p->>'developerId' IS DISTINCT FROM v.developer_id
   OR p->>'division' IS DISTINCT FROM 'Commercial' OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified'
   THEN RETURN 'denied'; END IF;
   SELECT payload INTO e FROM public.tlc_enquiries WHERE id::text=v.enquiry_id FOR SHARE;
   IF NOT FOUND OR e->>'id' IS DISTINCT FROM v.enquiry_id OR e->>'projectId' IS DISTINCT FROM v.project_id
   OR e->>'kind' IS DISTINCT FROM 'Site Visit' OR e->'contactConsent' IS DISTINCT FROM 'true'::jsonb
   OR e->>'contactConsentVersion' IS DISTINCT FROM 'tlc-enquiry-contact-v1'
   OR coalesce(e->>'contactConsentAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
   THEN RETURN 'denied'; END IF;
   BEGIN consent_time:=(e->>'contactConsentAt')::timestamptz;
   EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN 'denied'; END;
   IF consent_time>v.registered_at THEN RETURN 'denied'; END IF;
   IF e->>'propertyId' IS NOT NULL THEN
     SELECT payload INTO u FROM public.tlc_properties WHERE id::text=e->>'propertyId' FOR SHARE;
     IF NOT FOUND OR u->>'id' IS DISTINCT FROM e->>'propertyId' OR u->>'projectId' IS DISTINCT FROM v.project_id
     OR u->>'portfolio' IS DISTINCT FROM 'Commercial' THEN RETURN 'denied'; END IF;
   END IF;
 END IF;
 binding:=jsonb_build_array(v.enquiry_id,v.project_id,v.developer_id,extract(epoch from v.registered_at),v.source_namespace,v.source_ref);
 SELECT * INTO prior FROM tlc_developer_sales.visit_evidence_history
 WHERE visit_id=p_visit AND evidence_kind=p_kind ORDER BY revision DESC LIMIT 1;
 old_revision:=CASE WHEN FOUND THEN prior.revision ELSE 0 END;
 IF old_revision<>p_expected_revision THEN RETURN 'stale'; END IF;
 IF old_revision>0 AND prior.verified=p_verified AND prior.attended_at IS NOT DISTINCT FROM p_attended_at
 AND prior.evidence_ref=p_evidence_ref AND prior.source_binding=binding THEN RETURN 'unchanged'; END IF;
 INSERT INTO tlc_developer_sales.visit_evidence_history(visit_id,evidence_kind,revision,verified,attended_at,actor_id,source_binding,evidence_ref)
 VALUES(p_visit,p_kind,old_revision+1,p_verified,p_attended_at,p_actor,binding,p_evidence_ref)
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 IF inserted=0 THEN RETURN 'conflict'; END IF;
 IF p_kind='attendance' THEN
 UPDATE tlc_developer_sales.visits SET attendance_verified=p_verified,attended_at=p_attended_at WHERE visit_id=p_visit;
 ELSE UPDATE tlc_developer_sales.visits SET tlc_attribution_verified=p_verified WHERE visit_id=p_visit;
 END IF;
 RETURN CASE WHEN p_verified THEN 'verified' ELSE 'revoked' END;
END;
$$;
-- Old unversioned entry point fails closed. Legacy acknowledgements remain historical;
-- do not manufacture evidence or retroactively attribute them.
CREATE OR REPLACE FUNCTION tlc_developer_sales.acknowledge_visit(p_account_id text,p_visit_id text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT 'denied'::text $$;
CREATE FUNCTION tlc_developer_sales.acknowledge_visit(p_account_id text, p_visit_id text, p_attendance_revision bigint, p_attribution_revision bigint)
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
  attendance tlc_developer_sales.visit_evidence_history%ROWTYPE;
  attribution tlc_developer_sales.visit_evidence_history%ROWTYPE;
  binding jsonb;
BEGIN
  IF p_account_id IS NULL OR p_account_id = '' OR p_account_id <> btrim(p_account_id)
     OR p_visit_id IS NULL OR p_visit_id = '' OR p_visit_id <> btrim(p_visit_id) THEN
    RETURN 'denied';
  END IF;

  -- Serialize retries; lock all authoritative source rows through the write.
  SELECT * INTO v FROM tlc_developer_sales.visits WHERE visit_id = p_visit_id FOR UPDATE;
  IF NOT FOUND OR NOT v.registration_verified OR NOT v.tlc_attribution_verified
     OR NOT v.attendance_verified OR v.attended_at IS NULL THEN RETURN 'denied'; END IF;

  SELECT * INTO attendance FROM tlc_developer_sales.visit_evidence_history
    WHERE visit_id=v.visit_id AND evidence_kind='attendance' ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR NOT attendance.verified THEN RETURN 'denied'; END IF;
  SELECT * INTO attribution FROM tlc_developer_sales.visit_evidence_history
    WHERE visit_id=v.visit_id AND evidence_kind='attribution' ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR NOT attribution.verified OR attendance.attended_at IS DISTINCT FROM v.attended_at THEN RETURN 'denied'; END IF;

  binding:=jsonb_build_array(v.enquiry_id,v.project_id,v.developer_id,extract(epoch from v.registered_at),v.source_namespace,v.source_ref);
  IF attendance.source_binding IS DISTINCT FROM binding OR attribution.source_binding IS DISTINCT FROM binding THEN RETURN 'denied'; END IF;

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

  IF p_attendance_revision IS DISTINCT FROM attendance.revision OR p_attribution_revision IS DISTINCT FROM attribution.revision THEN
    RETURN 'stale';
  END IF;
  INSERT INTO tlc_developer_sales.acknowledgements
    (visit_id, enquiry_id, project_id, developer_id, acknowledged_by)
    VALUES (v.visit_id, v.enquiry_id, v.project_id, v.developer_id, p_account_id)
    ON CONFLICT (visit_id) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted=1 THEN
    INSERT INTO tlc_developer_sales.acknowledgement_evidence(visit_id,attendance_revision,attribution_revision)
    VALUES(v.visit_id,attendance.revision,attribution.revision);
    RETURN 'acknowledged';
  END IF;
  IF EXISTS (SELECT 1 FROM tlc_developer_sales.acknowledgement_evidence
    WHERE visit_id=v.visit_id AND attendance_revision=attendance.revision AND attribution_revision=attribution.revision)
  THEN RETURN 'already_acknowledged'; END IF;
  RETURN 'historical_acknowledgement';
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_developer_sales FROM PUBLIC;
COMMIT;
