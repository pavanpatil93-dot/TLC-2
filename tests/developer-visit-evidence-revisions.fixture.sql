\set ON_ERROR_STOP on
-- Run after Cycle 04 tests on disposable PostgreSQL only.
\ir ../docs/development/sql/segment10-visit-evidence-revisions.proposal.sql
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'denied','unversioned acknowledgement disabled');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1',1,1),'denied','legacy flags cannot establish reviewed evidence');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','v1','attendance',true,0,'old-proof','2026-01-02 11:00Z'),'denied','unmapped legacy visit cannot be verified');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin2','new-v1','attendance',true,0,'a1','2026-01-02 11:00Z'),'denied','cross-project reviewer denied');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('readonly','new-v1','attendance',true,0,'a1','2026-01-02 11:00Z'),'denied','read-only reviewer denied');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',true,0,'a1','2026-01-01 09:00Z'),'denied','attendance before registration denied');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attribution',true,0,'t1','2026-01-02 11:00Z'),'denied','attribution cannot include attendance timestamp');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',true,0,'a1','2026-01-02 11:00Z'),'verified','attendance independently verified');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'denied','attendance alone insufficient');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attribution',true,0,'a1',NULL),'conflict','same evidence reference cannot establish both facts');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attribution',true,0,'t1',NULL),'verified','independent attribution verified');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',true,1,'a1','2026-01-02 11:00Z'),'unchanged','exact evidence replay unchanged');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct2','new-v1',1,1),'denied','unauthorized developer cannot acknowledge');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',0,1),'stale','stale expected evidence revision');
UPDATE tlc_developer_sales.visits SET source_ref='changed-ref' WHERE visit_id='new-v1';
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'denied','changed source binding denied');
UPDATE tlc_developer_sales.visits SET source_ref='ref-1' WHERE visit_id='new-v1';
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'acknowledged','acknowledgement before rollback');
ROLLBACK;
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.acknowledgements WHERE visit_id='new-v1'),'0','acknowledgement rollback');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.acknowledgement_evidence WHERE visit_id='new-v1'),'0','snapshot rollback');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'acknowledged','versioned acknowledgement');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'already_acknowledged','idempotent versioned acknowledgement');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',true,1,'a2','2026-01-02 12:00Z'),'verified','attendance correction');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',1,1),'stale','old acknowledgement evidence stale');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',2,1),'historical_acknowledgement','correction does not rewrite original acknowledgement');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attribution',false,1,'t2',NULL),'revoked','attribution independently revoked');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1',2,2),'denied','revocation blocks replay');
SELECT public.assert_equal((SELECT attendance_revision::text||':'||attribution_revision::text FROM tlc_developer_sales.acknowledgement_evidence WHERE visit_id='new-v1'),'1:1','original evidence revisions preserved');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.acknowledgements WHERE visit_id IN ('new-v1','v1')),'2','new and legacy acknowledgement history preserved');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attribution',true,2,'t-rollback',NULL),'verified','evidence correction before rollback');
ROLLBACK;
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.visit_evidence_history WHERE evidence_ref='t-rollback'),'0','evidence rollback');
SELECT public.assert_equal((SELECT tlc_attribution_verified::text FROM tlc_developer_sales.visits WHERE visit_id='new-v1'),'false','evidence projection rollback');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',false,1,'a-stale',NULL),'stale','stale revocation denied');
SELECT public.assert_equal(tlc_developer_sales.review_visit_evidence('admin1','new-v1','attendance',false,2,'a3',NULL),'revoked','attendance independently revoked');
DO $$
BEGIN
 BEGIN UPDATE tlc_developer_sales.visit_evidence_history SET evidence_ref='rewrite'; RAISE EXCEPTION 'rewrite not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: evidence history update blocked';
 BEGIN DELETE FROM tlc_developer_sales.acknowledgements WHERE visit_id='new-v1'; RAISE EXCEPTION 'delete not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: acknowledgement delete blocked';
 BEGIN UPDATE tlc_developer_sales.acknowledgement_evidence SET attendance_revision=2; RAISE EXCEPTION 'rewrite not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: acknowledgement snapshot update blocked';
END $$;
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.review_visit_evidence(text,text,text,boolean,bigint,text,timestamptz)','EXECUTE')::text,'false','public evidence review denied');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.acknowledge_visit(text,text,bigint,bigint)','EXECUTE')::text,'false','public versioned acknowledgement denied');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','v-evidence-race','e1','p1','d1','crm','evidence-race','2026-01-01 11:00Z','reg-race-5'),'registered','concurrent evidence fixture registered');
