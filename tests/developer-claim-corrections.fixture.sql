\set ON_ERROR_STOP on
\ir ../docs/development/sql/segment10-claim-corrections.proposal.sql
INSERT INTO tlc_developer_sales.claim_evidence(evidence_ref,account_id,project_id,developer_id,kind,state) VALUES
 ('new-o6','acct6','p1','d1','organization','received'),('new-h6','acct6','p1','d1','authority','verified'),
 ('new-o5','acct5','p1','d1','organization','verified'),('race-org2','claim-race','p1','d1','organization','verified');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.claim_versions),(SELECT count(*)::text FROM tlc_developer_sales.claim_events),'existing event snapshots backfilled');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct5','c6','resubmitted',2,'new-o5','claim-h5'),'denied','cross-account correction denied');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct5','c6','withdrawn',2,NULL,NULL),'denied','cross-account withdrawal denied');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',1,'new-o6','new-h6'),'stale','stale correction denied');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',2,'new-o5','new-h6'),'missing_evidence','foreign evidence denied on correction');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',2,'new-o6','new-o6'),'missing_evidence','wrong evidence kind denied on correction');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',2,'new-o6','new-h6'),'resubmitted','correction inside transaction');
ROLLBACK;
SELECT public.assert_equal((SELECT revision::text FROM tlc_developer_sales.project_claims WHERE claim_id='c6'),'2','correction rollback');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.claim_versions WHERE claim_id='c6'),'2','snapshot rollback');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',2,'new-o6','new-h6'),'resubmitted','reviewed claim resubmitted');
SELECT public.assert_equal((SELECT status FROM tlc_developer_sales.project_claims WHERE claim_id='c6'),'pending','resubmission resets review');
SELECT public.assert_equal((SELECT organization_ref FROM tlc_developer_sales.claim_versions WHERE claim_id='c6' AND revision=1),'claim-o6','original evidence preserved');
SELECT public.assert_equal((SELECT organization_ref FROM tlc_developer_sales.claim_versions WHERE claim_id='c6' AND revision=3),'new-o6','new evidence snapshot captured');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',3,'new-o6','new-h6'),'unchanged','identical pending correction no-op');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',2),'stale','previous review revision invalid');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',3),'missing_evidence','corrected evidence needs verification');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('admin2','p1',10,NULL)::text,NULL,'cross-project reviewer queue denied');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('readonly','p1',10,NULL)::text,NULL,'read-only reviewer queue denied');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('acct6','p1',10,NULL)::text,NULL,'developer reviewer queue denied');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('admin1','p1',51,NULL)->>'error','invalid_request','queue limit enforced');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('admin1','p1',1,'missing')->>'error','stale_cursor','invalid queue anchor rejected');
SELECT public.assert_equal(tlc_developer_sales.read_claim_queue('admin1','p1',1,NULL)->>'coverage','partial','first bounded page partial');
DO $$
DECLARE p jsonb; q jsonb; anchor text;
BEGIN
 p:=tlc_developer_sales.read_claim_queue('admin1','p1',1,NULL); anchor:=p->>'nextAfter';
 q:=tlc_developer_sales.read_claim_queue('admin1','p1',1,anchor);
 PERFORM public.assert_equal(jsonb_array_length(q->'items')::text,'1','next queue page bounded');
 PERFORM public.assert_equal(((q->'items'->0->>'claimId') COLLATE "C">anchor COLLATE "C")::text,'true','queue deterministic keyset');
 PERFORM public.assert_equal((SELECT count(*)::text FROM jsonb_object_keys(q->'items'->0)),'8','queue minimal field count');
END $$;
SELECT public.assert_equal((SELECT x->>'organizationEvidence' FROM jsonb_array_elements(tlc_developer_sales.read_claim_queue('admin1','p1',50,NULL)->'items') x WHERE x->>'claimId'='c6'),'missing_verification','queue missing verification diagnostic');
UPDATE tlc_developer_sales.claim_evidence SET revision=2 WHERE evidence_ref='new-o6';
SELECT public.assert_equal((SELECT x->>'organizationEvidence' FROM jsonb_array_elements(tlc_developer_sales.read_claim_queue('admin1','p1',50,NULL)->'items') x WHERE x->>'claimId'='c6'),'stale','queue stale evidence diagnostic');
UPDATE tlc_developer_sales.claim_evidence SET state='revoked' WHERE evidence_ref='new-h6';
SELECT public.assert_equal((SELECT x->>'authorityEvidence' FROM jsonb_array_elements(tlc_developer_sales.read_claim_queue('admin1','p1',50,NULL)->'items') x WHERE x->>'claimId'='c6'),'revoked','queue revoked evidence diagnostic');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',3,'new-o6','new-h6'),'missing_evidence','revoked evidence cannot resubmit');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','withdrawn',3,NULL,NULL),'withdrawn','withdrawal despite stale evidence');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','withdrawn',4,NULL,NULL),'unchanged','repeat withdrawal no-op');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',4),'conflict','withdrawn claim cannot be reviewed');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1',NULL,NULL)->>'claimStatus','withdrawn','withdrawn readiness visible');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct6','c6','resubmitted',4,'claim-o6','claim-h6'),'resubmitted','withdrawn claim can explicitly resubmit');
SELECT public.assert_equal(tlc_developer_sales.change_project_claim('acct5','c5','resubmitted',2,'new-o5','claim-h5'),'resubmitted','rejected claim can resubmit');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.memberships WHERE account_id IN ('acct5','acct6') AND active AND verified),'0','correction never grants verified membership');
DO $$
BEGIN
 BEGIN UPDATE tlc_developer_sales.claim_versions SET organization_ref='rewrite'; RAISE EXCEPTION 'rewrite not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: historical snapshot update blocked';
 BEGIN TRUNCATE tlc_developer_sales.claim_versions; RAISE EXCEPTION 'truncate not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: historical snapshot truncate blocked';
END $$;
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.change_project_claim(text,text,text,bigint,text,text)','EXECUTE')::text,'false','public correction denied');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.read_claim_queue(text,text,integer,text)','EXECUTE')::text,'false','public queue denied');
