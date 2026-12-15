\set ON_ERROR_STOP on
-- Depends on Cycle 03 fixture, in a disposable database only.
\ir ../docs/development/sql/segment10-developer-evidence-lifecycle.proposal.sql
INSERT INTO public.tlc_user_profiles VALUES
 ('admin1','Admin','Active'),('admin2','Admin','Active'),('admin3','Admin','Suspended'),
 ('readonly','Read-Only','Active'),('acct6','Developer','Active'),('acct7','Developer','Active');
INSERT INTO tlc_developer_sales.reviewers VALUES
 ('admin1','p1',true),('admin2','p2',true),('admin3','p1',true),('readonly','p1',true),('acct1','p1',true);
SELECT public.assert_equal(tlc_developer_sales.review_membership('acct1','acct6','p1','d1',true,0,'ev-1'),'denied','developer cannot approve');
SELECT public.assert_equal(tlc_developer_sales.review_membership('readonly','acct6','p1','d1',true,0,'ev-1'),'denied','read-only cannot approve');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin2','acct6','p1','d1',true,0,'ev-1'),'denied','cross-project reviewer');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin3','acct6','p1','d1',true,0,'ev-1'),'denied','suspended reviewer');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','admin1','p1','d1',true,0,'ev-1'),'denied','self approval denied');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct3','p1','d1',true,1,'ev-1'),'denied','suspended target approval');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',true,0,'ev-1'),'approved','membership approved');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',true,1,'ev-1'),'unchanged','no duplicate approval audit');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',false,0,'ev-2'),'stale','stale revision denied');
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',false,1,'ev-2'),'revoked','membership revoked');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct6','v1'),'denied','revoked membership cannot acknowledge');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.evidence_events WHERE subject_id='acct6'),'2','exactly two membership events');
SELECT public.assert_equal((SELECT revision::text FROM tlc_developer_sales.memberships WHERE account_id='acct6'),'2','revision monotonic');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',true,2,'ev-rollback'),'approved','transactional approval before rollback');
ROLLBACK;
SELECT public.assert_equal((SELECT revision::text FROM tlc_developer_sales.memberships WHERE account_id='acct6'),'2','membership rollback');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.evidence_events WHERE evidence_ref='ev-rollback'),'0','audit rollback');

SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin2','new-v1','e1','p1','d1','crm','ref-1','2026-01-01 11:00Z','proof-1'),'denied','cross-project visit registration');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v1','e2','p1','d1','crm','ref-1','2026-01-01 11:00Z','proof-1'),'denied','mismatched property registration');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v1','e1','p1','d1','crm','ref-1','2026-01-01 09:00Z','proof-1'),'denied','registration before consent');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v1','e1','p1','d1','crm','ref-1','2026-01-01 11:00Z','proof-1'),'registered','authorized registration');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v1','e1','p1','d1','crm','ref-1','2026-01-01 11:00Z','proof-1'),'already_registered','idempotent registration');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v2','e1','p1','d1','crm','ref-1','2026-01-01 11:00Z','proof-1'),'conflict','same source different visit');
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v1','e1','p1','d1','crm','ref-2','2026-01-01 11:00Z','proof-2'),'conflict','same visit different source');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','new-v1'),'denied','registration does not imply attendance or TLC attribution');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.evidence_events WHERE event_kind='visit_registered'),'1','one registration audit');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.register_reviewed_visit('admin1','new-v3','e1','p1','d1','crm','ref-3','2026-01-01 11:00Z','proof-3'),'registered','transactional registration before rollback');
ROLLBACK;
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.visits WHERE visit_id='new-v3'),'0','visit rollback');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.evidence_events WHERE subject_id='new-v3'),'0','visit audit rollback');
UPDATE tlc_developer_sales.reviewers SET active=false WHERE account_id='admin1';
SELECT public.assert_equal(tlc_developer_sales.review_membership('admin1','acct6','p1','d1',true,2,'ev-4'),'denied','revoked reviewer');
UPDATE tlc_developer_sales.reviewers SET active=true WHERE account_id='admin1';
DO $$
BEGIN
 BEGIN UPDATE tlc_developer_sales.evidence_events SET evidence_ref='changed'; RAISE EXCEPTION 'rewrite not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: audit update blocked';
 BEGIN DELETE FROM tlc_developer_sales.evidence_events; RAISE EXCEPTION 'delete not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: audit delete blocked';
 BEGIN TRUNCATE tlc_developer_sales.evidence_events; RAISE EXCEPTION 'truncate not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: audit truncate blocked';
END $$;
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.review_membership(text,text,text,text,boolean,bigint,text)','EXECUTE')::text,'false','no public reviewer execution');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.register_reviewed_visit(text,text,text,text,text,text,text,timestamptz,text)','EXECUTE')::text,'false','no public registration execution');
