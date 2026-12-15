-- REVIEW ONLY: after Cycle 06; disposable PostgreSQL only.
BEGIN;
CREATE INDEX segment10_visits_project_order ON tlc_developer_sales.visits(project_id,visit_id COLLATE "C");
-- Bounded project window, NOT a complete market or lead population. At most 201
-- candidate IDs and 200 status evaluations per call. Cursor binds to the exact
-- observed window, actor, project, filter and limit; it is not authorization.
CREATE FUNCTION tlc_developer_sales.list_visit_status(
 p_actor text,p_project text,p_filter text,p_limit integer,p_after text,p_snapshot text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE role_name text; a tlc_developer_sales.project_authorizations%ROWTYPE;
 p jsonb; candidate record; item jsonb; observed jsonb:='[]'::jsonb;
 page_items jsonb; fingerprint text; last_id text; more boolean; partial boolean:=false;
 scanned integer:=0; total integer; current_evidence integer; current_ack integer;
 historical_ack integer; legacy_ack integer; unack integer; review_count integer;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_project)
 THEN RETURN NULL; END IF;
 IF p_filter IS NULL OR p_filter NOT IN ('all','current_evidence','current_acknowledgement','historical_acknowledgement','needs_review')
 OR p_limit IS NULL OR p_limit<1 OR p_limit>50
 OR ((p_after IS NULL)<>(p_snapshot IS NULL))
 OR (p_after IS NOT NULL AND (NOT tlc_developer_sales.valid_evidence_key(p_after) OR p_snapshot !~ '^[a-f0-9]{64}$'))
 THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 SELECT role INTO role_name FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND status='Active';
 IF NOT FOUND OR role_name NOT IN ('Developer','Admin','Super Administrator') THEN RETURN NULL; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=p_project;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF role_name='Developer' THEN
   SELECT payload INTO p FROM public.tlc_projects WHERE id::text=p_project;
   IF NOT a.approved OR NOT a.developer_association_verified OR p IS NULL
   OR p->>'id' IS DISTINCT FROM p_project OR p->>'developerId' IS DISTINCT FROM a.developer_id
   OR p->>'division' IS DISTINCT FROM 'Commercial' OR p->>'verificationStatus' IS DISTINCT FROM 'Developer Verified'
   THEN RETURN NULL; END IF;
   PERFORM 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=p_project
    AND developer_id=a.developer_id AND active AND verified;
   IF NOT FOUND THEN RETURN NULL; END IF;
 ELSE
   PERFORM 1 FROM tlc_developer_sales.reviewers WHERE account_id=p_actor AND project_id=p_project AND active;
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 FOR candidate IN SELECT visit_id FROM tlc_developer_sales.visits WHERE project_id=p_project
 ORDER BY visit_id COLLATE "C" LIMIT 201 LOOP
   scanned:=scanned+1;
   IF scanned>200 THEN partial:=true; EXIT; END IF;
   item:=tlc_developer_sales.read_visit_status(p_actor,candidate.visit_id);
   IF item IS NULL THEN partial:=true; ELSE observed:=observed||jsonb_build_array(item); END IF;
 END LOOP;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('v1',p_actor,p_project,p_filter,p_limit,partial,observed)::text,'UTF8')),'hex');
 IF p_after IS NOT NULL AND (p_snapshot<>fingerprint OR NOT EXISTS(
 SELECT 1 FROM jsonb_array_elements(observed) x WHERE x->>'visitId'=p_after AND
 (p_filter='all' OR (p_filter='current_evidence' AND x->>'evidenceState'='current')
 OR (p_filter='current_acknowledgement' AND x->>'acknowledgementState'='current')
 OR (p_filter='historical_acknowledgement' AND x->>'acknowledgementState' IN ('historical','legacy'))
 OR (p_filter='needs_review' AND x->>'evidenceState'<>'current'))))
 THEN RETURN jsonb_build_object('error','stale_cursor'); END IF;
 SELECT count(*)::integer,
 count(*) FILTER(WHERE x->>'evidenceState'='current')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='current')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='historical')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='legacy')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='none')::integer,
 count(*) FILTER(WHERE x->>'evidenceState'<>'current')::integer
 INTO total,current_evidence,current_ack,historical_ack,legacy_ack,unack,review_count FROM jsonb_array_elements(observed) x;
 SELECT coalesce(jsonb_agg(x ORDER BY x->>'visitId' COLLATE "C"),'[]'::jsonb) INTO page_items
 FROM (SELECT x FROM jsonb_array_elements(observed) x
 WHERE (p_after IS NULL OR (x->>'visitId') COLLATE "C">p_after COLLATE "C")
 AND (p_filter='all' OR (p_filter='current_evidence' AND x->>'evidenceState'='current')
 OR (p_filter='current_acknowledgement' AND x->>'acknowledgementState'='current')
 OR (p_filter='historical_acknowledgement' AND x->>'acknowledgementState' IN ('historical','legacy'))
 OR (p_filter='needs_review' AND x->>'evidenceState'<>'current'))
 ORDER BY x->>'visitId' COLLATE "C" LIMIT p_limit+1) subset;
 more:=jsonb_array_length(page_items)>p_limit;
 IF more THEN page_items:=page_items-p_limit; last_id:=page_items->(p_limit-1)->>'visitId'; END IF;
 RETURN jsonb_build_object('projectId',p_project,'items',page_items,
 'coverage',CASE WHEN partial THEN 'partial' ELSE 'complete' END,
 'nextCursor',CASE WHEN more THEN fingerprint||':'||last_id ELSE NULL END,
 'summary',jsonb_build_object('observedVisits',total,'totalVisits',CASE WHEN partial THEN NULL ELSE total END,
 'currentEvidence',current_evidence,'currentAcknowledgements',current_ack,
 'historicalAcknowledgements',historical_ack,'legacyAcknowledgements',legacy_ack,'unacknowledged',unack,'needsReview',review_count));
END;
$$;
REVOKE ALL ON FUNCTION tlc_developer_sales.list_visit_status(text,text,text,integer,text,text) FROM PUBLIC;
COMMIT;
