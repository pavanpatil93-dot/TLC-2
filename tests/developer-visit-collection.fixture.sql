\set ON_ERROR_STOP on
-- Disposable database after Cycle 06 fixtures only.
\ir ../docs/development/sql/segment10-visit-collection.proposal.sql
BEGIN READ ONLY;
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct2','p1','all',10,NULL,NULL)::text,NULL,'cross-project collection denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','missing','all',10,NULL,NULL)::text,NULL,'missing project indistinguishable');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct6','p1','all',10,NULL,NULL)::text,NULL,'revoked membership collection denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('admin2','p1','all',10,NULL,NULL)::text,NULL,'cross-project reviewer collection denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('readonly','p1','all',10,NULL,NULL)::text,NULL,'read-only role collection denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct3','p1','all',10,NULL,NULL)::text,NULL,'suspended collection denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',51,NULL,NULL)->>'error','invalid_request','maximum page limit enforced');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',0,NULL,NULL)->>'error','invalid_request','minimum page limit enforced');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','unknown',10,NULL,NULL)->>'error','invalid_request','invalid filter denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',10,'v1',NULL)->>'error','invalid_request','incomplete cursor denied');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct2','p2','all',10,NULL,NULL)->>'coverage','complete','authorized empty project complete');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct2','p2','all',10,NULL,NULL)->'summary'->>'totalVisits','0','authorized empty project true zero');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->>'coverage','complete','small project complete');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'totalVisits',(SELECT count(*)::text FROM tlc_developer_sales.visits WHERE project_id='p1'),'complete total matches source');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'currentEvidence','2','current evidence aggregate');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'currentAcknowledgements','1','current acknowledgement aggregate');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'historicalAcknowledgements','1','historical acknowledgement aggregate');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'legacyAcknowledgements','2','legacy acknowledgement aggregate');
SELECT public.assert_equal(jsonb_array_length(tlc_developer_sales.list_visit_status('acct1','p1','current_evidence',50,NULL,NULL)->'items')::text,'2','current evidence filter');
SELECT public.assert_equal(jsonb_array_length(tlc_developer_sales.list_visit_status('acct1','p1','historical_acknowledgement',50,NULL,NULL)->'items')::text,'3','historical and legacy filter');
SELECT public.assert_equal((tlc_developer_sales.list_visit_status('acct1','p1','current_evidence',50,NULL,NULL)->'summary')::text,(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary')::text,'summary independent of filter');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('admin1','p1','current_evidence',50,NULL,NULL)->'items'->0->>'canRequestAcknowledgement','false','reviewer action flag false');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.list_visit_status(text,text,text,integer,text,text)','EXECUTE')::text,'false','public collection execution denied');
DO $$
DECLARE first_page jsonb; second_page jsonb; cursor_value text; anchor text; fingerprint text;
BEGIN
 first_page:=tlc_developer_sales.list_visit_status('acct1','p1','all',2,NULL,NULL);
 cursor_value:=first_page->>'nextCursor'; fingerprint:=left(cursor_value,64); anchor:=substring(cursor_value from 66);
 second_page:=tlc_developer_sales.list_visit_status('acct1','p1','all',2,anchor,fingerprint);
 PERFORM public.assert_equal(jsonb_array_length(first_page->'items')::text,'2','first page bounded');
 PERFORM public.assert_equal(jsonb_array_length(second_page->'items')::text,'2','second page bounded');
 PERFORM public.assert_equal((SELECT bool_and((x->>'visitId') COLLATE "C">anchor COLLATE "C")::text FROM jsonb_array_elements(second_page->'items') x),'true','second page deterministic after anchor');
 PERFORM public.assert_equal(tlc_developer_sales.list_visit_status('acct7','p1','all',2,anchor,fingerprint)->>'error','stale_cursor','cursor bound to actor');
 PERFORM public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',3,anchor,fingerprint)->>'error','stale_cursor','cursor bound to limit');
 PERFORM public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','needs_review',2,anchor,fingerprint)->>'error','stale_cursor','cursor bound to filter');
 PERFORM public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',2,'not-in-window',fingerprint)->>'error','stale_cursor','cursor anchor must exist');
END $$;
COMMIT;
BEGIN;
DO $$
DECLARE cursor_value text;
BEGIN
 cursor_value:=tlc_developer_sales.list_visit_status('acct1','p1','all',2,NULL,NULL)->>'nextCursor';
 UPDATE tlc_developer_sales.visits SET source_ref='changed-collection' WHERE visit_id='v-evidence-race';
 PERFORM public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',2,substring(cursor_value from 66),left(cursor_value,64))->>'error','stale_cursor','changed evidence invalidates cursor');
END $$;
ROLLBACK;
BEGIN;
INSERT INTO tlc_developer_sales.visits(visit_id,enquiry_id,project_id,developer_id,registered_at,reviewed_by)
SELECT 'bulk-'||lpad(n::text,3,'0'),'e1','p1','d1','2026-01-01 11:00Z','fixture' FROM generate_series(1,201) n;
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->>'coverage','partial','oversized project explicitly partial');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'totalVisits',NULL,'partial total unknown');
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'summary'->>'observedVisits','200','observed window capped');
SELECT public.assert_equal(jsonb_array_length(tlc_developer_sales.list_visit_status('acct1','p1','all',50,NULL,NULL)->'items')::text,'50','partial page remains bounded');
ROLLBACK;
BEGIN;
UPDATE public.tlc_projects SET payload=jsonb_set(payload,'{developerId}','"d2"') WHERE id='p1';
SELECT public.assert_equal(tlc_developer_sales.list_visit_status('acct1','p1','all',10,NULL,NULL)::text,NULL,'changed association denies collection');
ROLLBACK;
