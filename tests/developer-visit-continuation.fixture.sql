\set ON_ERROR_STOP on
\ir ../docs/development/sql/segment10-visit-continuation.proposal.sql
BEGIN;
INSERT INTO tlc_developer_sales.visits(visit_id,enquiry_id,project_id,developer_id,registered_at,reviewed_by)
SELECT 'scale-'||lpad(n::text,4,'0'),'e1','p1','d1','2026-01-01 11:00Z','fixture' FROM generate_series(1,650) n;
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct2','p1','all',50,NULL,NULL)::text,NULL,'scalable cross-project denied');
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct6','p1','all',50,NULL,NULL)::text,NULL,'scalable revoked account denied');
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('admin2','p1','all',50,NULL,NULL)::text,NULL,'scalable cross-project reviewer denied');
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',51,NULL,NULL)->>'error','invalid_request','scalable page limit enforced');
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct2','p2','all',50,NULL,NULL)->'summary'->>'totalVisits','0','scalable authorized empty exact zero');
DO $$
DECLARE p jsonb; anchor text; fingerprint text; n integer:=0; count_seen integer:=0;
 expected integer; sum_current integer:=0; sum_review integer:=0;
BEGIN
 SELECT count(*) INTO expected FROM tlc_developer_sales.visits WHERE project_id='p1';
 LOOP
 p:=tlc_developer_sales.scan_visit_status('acct1','p1','all',50,anchor,fingerprint);
 IF p IS NULL OR p?'error' THEN RAISE EXCEPTION 'scan failed: %',p; END IF;
 n:=n+1; IF n>30 THEN RAISE EXCEPTION 'nonterminating pagination'; END IF;
 IF jsonb_array_length(p->'items')>50 OR (p->'summary'->>'observedVisits')::integer>200 THEN RAISE EXCEPTION 'scan budget exceeded'; END IF;
 IF p->>'coverage'<>'partial' OR p->'summary'->>'totalVisits' IS NOT NULL THEN RAISE EXCEPTION 'false complete total'; END IF;
 IF anchor IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(p->'items') x WHERE (x->>'visitId') COLLATE "C"<=anchor COLLATE "C") THEN RAISE EXCEPTION 'duplicate or unordered continuation'; END IF;
 count_seen:=count_seen+jsonb_array_length(p->'items');
 sum_current:=sum_current+(p->'summary'->>'currentEvidence')::integer;
 sum_review:=sum_review+(p->'summary'->>'needsReview')::integer;
 anchor:=p->>'nextAnchor'; fingerprint:=p->>'nextAnchorHash';
 EXIT WHEN anchor IS NULL;
 END LOOP;
 PERFORM public.assert_equal(count_seen::text,expected::text,'large static population fully traversed beyond 200');
 PERFORM public.assert_equal((n>4)::text,'true','large traversal uses multiple bounded pages');
 PERFORM public.assert_equal((sum_current+sum_review)::text,expected::text,'static fixture window aggregates partition exactly');
 PERFORM public.assert_equal(sum_current::text,'2','static fixture current evidence aggregate');
END $$;
DO $$
DECLARE p jsonb; anchor text; fingerprint text; pages integer:=0; seen integer:=0; empty_pages integer:=0;
BEGIN
 LOOP
 p:=tlc_developer_sales.scan_visit_status('acct1','p1','current_evidence',50,anchor,fingerprint);
 IF p IS NULL OR p?'error' THEN RAISE EXCEPTION 'sparse scan failed: %',p; END IF;
 pages:=pages+1; IF pages>10 THEN RAISE EXCEPTION 'sparse scan stalled'; END IF;
 IF (p->'summary'->>'observedVisits')::integer>200 THEN RAISE EXCEPTION 'sparse scan budget exceeded'; END IF;
 seen:=seen+jsonb_array_length(p->'items');
 IF jsonb_array_length(p->'items')=0 AND p->>'nextAnchor' IS NOT NULL THEN empty_pages:=empty_pages+1; END IF;
 anchor:=p->>'nextAnchor'; fingerprint:=p->>'nextAnchorHash';
 EXIT WHEN anchor IS NULL;
 END LOOP;
 PERFORM public.assert_equal(seen::text,'2','sparse current filter finds matches after first window');
 PERFORM public.assert_equal((empty_pages>0)::text,'true','empty filtered pages still continue');
END $$;
DO $$
DECLARE p jsonb; anchor text; fingerprint text;
BEGIN
 p:=tlc_developer_sales.scan_visit_status('acct1','p1','all',1,NULL,NULL);
 anchor:=p->>'nextAnchor'; fingerprint:=p->>'nextAnchorHash';
 PERFORM public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',1,anchor,repeat('0',64))->>'error','stale_cursor','incorrect anchor hash rejected');
 PERFORM public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',1,'missing',fingerprint)->>'error','stale_cursor','missing anchor rejected');
 -- mutate anchor status within the fixture only
 UPDATE tlc_developer_sales.visits SET source_namespace='changed',source_ref='changed-scan',registration_verified=true WHERE visit_id=anchor;
 PERFORM public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',1,anchor,fingerprint)->>'error','stale_cursor','changed anchor status rejects continuation');
END $$;
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.scan_visit_status(text,text,text,integer,text,text)','EXECUTE')::text,'false','public scalable scan denied');
ROLLBACK;
BEGIN READ ONLY;
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',50,NULL,NULL)->>'coverage','complete','small project fully scanned read-only');
SELECT public.assert_equal(tlc_developer_sales.scan_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'totalVisits',(SELECT count(*)::text FROM tlc_developer_sales.visits WHERE project_id='p1'),'small project exact registered visit count');
COMMIT;
