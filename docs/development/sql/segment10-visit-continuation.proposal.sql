-- REVIEW ONLY: Cycle 08. Apply after Cycle 07 in disposable fixtures only.
BEGIN;
-- Forward seek, not OFFSET. Each request observes a fresh statement snapshot.
-- At most 201 candidate IDs and 200 status evaluations (plus one anchor check).
-- A sparse filter can return an empty page with continuation. No cross-page
-- snapshot or global total is promised. Server signs actor-bound cursors.
CREATE FUNCTION tlc_developer_sales.scan_visit_status(
 p_actor text,p_project text,p_filter text,p_limit integer,p_after text,p_anchor_hash text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE role_name text; a tlc_developer_sales.project_authorizations%ROWTYPE;
 p jsonb; candidate record; item jsonb; observed jsonb:='[]'::jsonb;
 page_items jsonb:='[]'::jsonb; last_id text; last_hash text;
 more boolean:=false; scanned integer:=0; total integer; current_evidence integer;
 current_ack integer; historical_ack integer; legacy_ack integer; unack integer; review_count integer;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_project)
 THEN RETURN NULL; END IF;
 IF p_filter IS NULL OR p_filter NOT IN ('all','current_evidence','current_acknowledgement','historical_acknowledgement','needs_review')
 OR p_limit IS NULL OR p_limit<1 OR p_limit>50 OR ((p_after IS NULL)<>(p_anchor_hash IS NULL))
 OR (p_after IS NOT NULL AND (NOT tlc_developer_sales.valid_evidence_key(p_after) OR p_anchor_hash !~ '^[a-f0-9]{64}$'))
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
 IF p_after IS NOT NULL THEN
   PERFORM 1 FROM tlc_developer_sales.visits WHERE project_id=p_project AND visit_id=p_after;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','stale_cursor'); END IF;
   item:=tlc_developer_sales.read_visit_status(p_actor,p_after);
   IF item IS NULL OR encode(sha256(convert_to(item::text,'UTF8')),'hex')<>p_anchor_hash
   THEN RETURN jsonb_build_object('error','stale_cursor'); END IF;
 END IF;
 FOR candidate IN SELECT visit_id FROM tlc_developer_sales.visits
 WHERE project_id=p_project AND (p_after IS NULL OR visit_id COLLATE "C">p_after COLLATE "C")
 ORDER BY visit_id COLLATE "C" LIMIT 201 LOOP
   IF scanned>=200 OR jsonb_array_length(page_items)>=p_limit THEN more:=true; EXIT; END IF;
   item:=tlc_developer_sales.read_visit_status(p_actor,candidate.visit_id);
   -- Do not leak an unprojectable record through cursor or count. Retry/reconcile.
   IF item IS NULL THEN RETURN jsonb_build_object('error','source_unavailable'); END IF;
   scanned:=scanned+1; last_id:=candidate.visit_id;
   last_hash:=encode(sha256(convert_to(item::text,'UTF8')),'hex');
   observed:=observed||jsonb_build_array(item);
   IF p_filter='all' OR (p_filter='current_evidence' AND item->>'evidenceState'='current')
   OR (p_filter='current_acknowledgement' AND item->>'acknowledgementState'='current')
   OR (p_filter='historical_acknowledgement' AND item->>'acknowledgementState' IN ('historical','legacy'))
   OR (p_filter='needs_review' AND item->>'evidenceState'<>'current')
   THEN page_items:=page_items||jsonb_build_array(item); END IF;
 END LOOP;
 SELECT count(*)::integer,
 count(*) FILTER(WHERE x->>'evidenceState'='current')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='current')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='historical')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='legacy')::integer,
 count(*) FILTER(WHERE x->>'acknowledgementState'='none')::integer,
 count(*) FILTER(WHERE x->>'evidenceState'<>'current')::integer
 INTO total,current_evidence,current_ack,historical_ack,legacy_ack,unack,review_count FROM jsonb_array_elements(observed) x;
 RETURN jsonb_build_object('projectId',p_project,'items',page_items,
 'coverage',CASE WHEN p_after IS NULL AND NOT more THEN 'complete' ELSE 'partial' END,
 'nextAnchor',CASE WHEN more THEN last_id ELSE NULL END,
 'nextAnchorHash',CASE WHEN more THEN last_hash ELSE NULL END,
 'summary',jsonb_build_object('observedVisits',total,'totalVisits',CASE WHEN p_after IS NULL AND NOT more THEN total ELSE NULL END,
 'currentEvidence',current_evidence,'currentAcknowledgements',current_ack,
 'historicalAcknowledgements',historical_ack,'legacyAcknowledgements',legacy_ack,'unacknowledged',unack,'needsReview',review_count));
END;
$$;
REVOKE ALL ON FUNCTION tlc_developer_sales.scan_visit_status(text,text,text,integer,text,text) FROM PUBLIC;
COMMIT;
