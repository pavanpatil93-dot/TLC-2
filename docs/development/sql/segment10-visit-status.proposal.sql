-- REVIEW ONLY: Cycle 06. Apply after Cycle 05 in disposable fixtures only.
BEGIN;
-- STABLE uses one statement snapshot. No writes, row locks, or raw evidence output.
-- Trusted server supplies actor from verified session; this function independently
-- checks exact persisted role and project membership/reviewer scope.
CREATE FUNCTION tlc_developer_sales.read_visit_status(p_actor text,p_visit text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v tlc_developer_sales.visits%ROWTYPE;
 a tlc_developer_sales.project_authorizations%ROWTYPE;
 attendance tlc_developer_sales.visit_evidence_history%ROWTYPE;
 attribution tlc_developer_sales.visit_evidence_history%ROWTYPE;
 snap tlc_developer_sales.acknowledgement_evidence%ROWTYPE;
 actor_role text; p jsonb; e jsonb; u jsonb; binding jsonb;
 consent_time timestamptz; source_ok boolean:=false;
 evidence_state text; ack_state text; has_ack boolean; has_snapshot boolean;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_visit)
 THEN RETURN NULL; END IF;
 SELECT role INTO actor_role FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND status='Active';
 IF NOT FOUND OR actor_role NOT IN ('Developer','Admin','Super Administrator') THEN RETURN NULL; END IF;
 SELECT * INTO v FROM tlc_developer_sales.visits WHERE visit_id=p_visit;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=v.project_id AND developer_id=v.developer_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT payload INTO p FROM public.tlc_projects WHERE id::text=v.project_id;
 IF actor_role='Developer' THEN
   IF NOT a.approved OR NOT a.developer_association_verified OR p IS NULL
     OR p->>'id' IS DISTINCT FROM v.project_id OR p->>'developerId' IS DISTINCT FROM v.developer_id
     OR p->>'division' IS DISTINCT FROM 'Commercial' OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified'
   THEN RETURN NULL; END IF;
   PERFORM 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=v.project_id
     AND developer_id=v.developer_id AND active AND verified;
   IF NOT FOUND THEN RETURN NULL; END IF;
 ELSE
   PERFORM 1 FROM tlc_developer_sales.reviewers WHERE account_id=p_actor AND project_id=v.project_id AND active;
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 SELECT payload INTO e FROM public.tlc_enquiries WHERE id::text=v.enquiry_id;
 IF a.approved AND a.developer_association_verified AND p->>'id'=v.project_id
 AND p->>'developerId'=v.developer_id AND p->>'division'='Commercial' AND p->>'verificationStatus'='Developer Verified'
 AND e->>'id'=v.enquiry_id AND e->>'projectId'=v.project_id AND e->>'kind'='Site Visit'
 AND e->'contactConsent'='true'::jsonb AND e->>'contactConsentVersion'='tlc-enquiry-contact-v1'
 AND coalesce(e->>'contactConsentAt','') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
 AND isfinite(v.registered_at) AND v.registered_at<=statement_timestamp()
 THEN
   BEGIN
     consent_time:=(e->>'contactConsentAt')::timestamptz;
     source_ok:=consent_time<=v.registered_at;
   EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN source_ok:=false; END;
   IF e->>'propertyId' IS NOT NULL THEN
     SELECT payload INTO u FROM public.tlc_properties WHERE id::text=e->>'propertyId';
     source_ok:=source_ok AND coalesce(u->>'id'=e->>'propertyId' AND u->>'projectId'=v.project_id AND u->>'portfolio'='Commercial',false);
   END IF;
 END IF;
 SELECT * INTO attendance FROM tlc_developer_sales.visit_evidence_history
 WHERE visit_id=v.visit_id AND evidence_kind='attendance' ORDER BY revision DESC LIMIT 1;
 SELECT * INTO attribution FROM tlc_developer_sales.visit_evidence_history
 WHERE visit_id=v.visit_id AND evidence_kind='attribution' ORDER BY revision DESC LIMIT 1;
 binding:=jsonb_build_array(v.enquiry_id,v.project_id,v.developer_id,extract(epoch from v.registered_at),v.source_namespace,v.source_ref);
 IF NOT source_ok THEN evidence_state:='source_invalid';
 ELSIF NOT v.registration_verified OR NOT tlc_developer_sales.valid_evidence_key(v.source_namespace)
 OR NOT tlc_developer_sales.valid_evidence_key(v.source_ref) THEN evidence_state:='legacy_or_unverified_registration';
 ELSIF (attendance.revision IS NOT NULL AND attendance.source_binding IS DISTINCT FROM binding)
 OR (attribution.revision IS NOT NULL AND attribution.source_binding IS DISTINCT FROM binding)
 THEN evidence_state:='stale_binding';
 ELSIF attendance.verified=false OR attribution.verified=false THEN evidence_state:='revoked';
 ELSIF attendance.revision IS NULL OR attribution.revision IS NULL THEN evidence_state:='incomplete';
 ELSIF NOT v.attendance_verified OR NOT v.tlc_attribution_verified OR attendance.attended_at IS DISTINCT FROM v.attended_at
 OR v.attended_at IS NULL OR NOT isfinite(v.attended_at) OR v.attended_at<v.registered_at OR v.attended_at>statement_timestamp()
 THEN evidence_state:='inconsistent';
 ELSE evidence_state:='current'; END IF;

 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.acknowledgements WHERE visit_id=v.visit_id) INTO has_ack;
 SELECT * INTO snap FROM tlc_developer_sales.acknowledgement_evidence WHERE visit_id=v.visit_id;
 has_snapshot:=FOUND;
 IF NOT has_ack THEN ack_state:='none';
 ELSIF NOT has_snapshot THEN ack_state:='legacy';
 ELSIF evidence_state='current' AND snap.attendance_revision=attendance.revision AND snap.attribution_revision=attribution.revision
 THEN ack_state:='current';
 ELSE ack_state:='historical'; END IF;
 -- No raw source payload, contacts, reviewer IDs, evidence references or agreement fields.
 RETURN jsonb_build_object('visitId',v.visit_id,'evidenceState',evidence_state,'acknowledgementState',ack_state,
 'attendanceRevision',attendance.revision::text,'attributionRevision',attribution.revision::text,
 'canRequestAcknowledgement',actor_role='Developer' AND evidence_state='current' AND ack_state='none',
 'brokerageEligibility','Not determined');
END;
$$;
REVOKE ALL ON FUNCTION tlc_developer_sales.read_visit_status(text,text) FROM PUBLIC;
COMMIT;
