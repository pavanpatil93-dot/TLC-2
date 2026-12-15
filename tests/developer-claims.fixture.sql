\set ON_ERROR_STOP on
\ir ../docs/development/sql/segment10-developer-claims.proposal.sql
INSERT INTO tlc_developer_sales.claim_evidence(evidence_ref,account_id,project_id,developer_id,kind,state) VALUES
 ('claim-o6','acct6','p1','d1','organization','received'),
 ('claim-h6','acct6','p1','d1','authority','received'),
 ('claim-o5','acct5','p1','d1','organization','verified'),
 ('claim-h5','acct5','p1','d1','authority','verified');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct3','p1',NULL,NULL)::text,NULL,'suspended applicant denied');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct4','p1',NULL,NULL)::text,NULL,'owner cannot claim developer project');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','missing',NULL,NULL)::text,NULL,'unknown project denied');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1',NULL,NULL)->>'missingOrganizationEvidence','true','organization evidence missing');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1','claim-o6',NULL)->>'missingAuthorityEvidence','true','authority evidence missing');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1','claim-o5','claim-h5')->>'canSubmit','false','another account evidence not usable');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1','claim-o6','claim-h6')->>'canSubmit','true','received evidence ready for submission only');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct1','p1',NULL,NULL)->>'membershipAlreadyActive','true','existing membership recognized');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct1','c-existing','p1',NULL,NULL),'denied','active member duplicate claim denied');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6','p1','claim-o5','claim-h6'),'missing_evidence','foreign evidence denied');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6','p1','claim-o6','claim-o6'),'missing_evidence','wrong evidence kind denied');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6','p1','claim-o6','claim-h6'),'submitted','submission inside transaction');
ROLLBACK;
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.project_claims),'0','claim rollback');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.claim_events),'0','claim audit rollback');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6','p1','claim-o6','claim-h6'),'submitted','valid claim pending');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6','p1','claim-o6','claim-h6'),'already_submitted','exact retry idempotent');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct6','c6-other','p1','claim-o6','claim-h6'),'conflict','duplicate account project claim rejected');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct5','c6','p1','claim-o5','claim-h5'),'conflict','claim identifier collision rejected');
SELECT public.assert_equal(tlc_developer_sales.submit_project_claim('acct5','c5','p1','claim-o5','claim-h5'),'submitted','separate applicant not blocked by unverified claimant');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1','claim-o6','claim-h6')->>'claimStatus','pending','applicant sees own pending status');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('acct6','c6','evidence_reviewed',1),'denied','self review denied');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin2','c6','evidence_reviewed',1),'denied','cross-project reviewer denied');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('readonly','c6','evidence_reviewed',1),'denied','read-only reviewer denied');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',1),'missing_evidence','received evidence insufficient for review');
UPDATE tlc_developer_sales.claim_evidence SET state='verified' WHERE account_id='acct6';
BEGIN;
UPDATE tlc_developer_sales.claim_evidence SET revision=2 WHERE evidence_ref='claim-o6';
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',1),'missing_evidence','changed evidence revision denied');
ROLLBACK;
BEGIN;
UPDATE public.tlc_projects SET payload=jsonb_set(payload,'{developerId}','"d2"') WHERE id='p1';
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',1),'stale','canonical developer change blocks review');
ROLLBACK;
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',2),'stale','stale expected claim revision denied');
BEGIN;
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',1),'evidence_reviewed','review inside transaction');
ROLLBACK;
SELECT public.assert_equal((SELECT status FROM tlc_developer_sales.project_claims WHERE claim_id='c6'),'pending','review rollback preserves status');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.claim_events WHERE claim_id='c6'),'1','review rollback preserves audit');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','evidence_reviewed',1),'evidence_reviewed','authorized evidence review');
SELECT public.assert_equal(tlc_developer_sales.claim_readiness('acct6','p1','claim-o6','claim-h6')->>'ownershipApproved','false','review never approves ownership');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.memberships WHERE account_id='acct6' AND active),'0','review never activates membership');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c6','rejected',2),'conflict','terminal claim cannot be overwritten');
SELECT public.assert_equal(tlc_developer_sales.review_project_claim('admin1','c5','rejected',1),'rejected','explicit rejection recorded');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.claim_events),'4','one audit per actual transition');
DO $$
BEGIN
 BEGIN UPDATE tlc_developer_sales.claim_events SET actor_id='rewrite'; RAISE EXCEPTION 'rewrite not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: claim audit rewrite blocked';
 BEGIN DELETE FROM tlc_developer_sales.claim_events; RAISE EXCEPTION 'delete not rejected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'evidence history is append-only' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: claim audit delete blocked';
END $$;
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.submit_project_claim(text,text,text,text,text)','EXECUTE')::text,'false','public claim submission denied');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.review_project_claim(text,text,text,bigint)','EXECUTE')::text,'false','public claim review denied');
INSERT INTO public.tlc_user_profiles VALUES ('claim-race','Developer','Active');
INSERT INTO tlc_developer_sales.claim_evidence(evidence_ref,account_id,project_id,developer_id,kind,state) VALUES
 ('race-org','claim-race','p1','d1','organization','verified'),('race-auth','claim-race','p1','d1','authority','verified');
