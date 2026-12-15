-- REVIEW ONLY: Cycle 10, after Cycle 09, disposable PostgreSQL only.
BEGIN;
ALTER TABLE tlc_developer_sales.project_claims DROP CONSTRAINT project_claims_status_check,
 ADD CHECK(status IN ('pending','evidence_reviewed','rejected','withdrawn'));
ALTER TABLE tlc_developer_sales.claim_events DROP CONSTRAINT claim_events_event_kind_check,
 ADD CHECK(event_kind IN ('submitted','evidence_reviewed','rejected','resubmitted','withdrawn'));
-- Historical references and content revisions, not document bytes. Existing
-- Cycle 09 claims never changed evidence, so their initial refs are recoverable.
CREATE TABLE tlc_developer_sales.claim_versions (
 claim_id text NOT NULL,
 revision bigint NOT NULL,
 organization_ref text NOT NULL,
 authority_ref text NOT NULL,
 organization_revision bigint NOT NULL,
 authority_revision bigint NOT NULL,
 PRIMARY KEY(claim_id,revision),
 FOREIGN KEY(claim_id,revision) REFERENCES tlc_developer_sales.claim_events(claim_id,revision)
);
INSERT INTO tlc_developer_sales.claim_versions
 SELECT c.claim_id,e.revision,c.organization_ref,c.authority_ref,c.organization_revision,c.authority_revision
 FROM tlc_developer_sales.project_claims c JOIN tlc_developer_sales.claim_events e USING(claim_id);
CREATE FUNCTION tlc_developer_sales.capture_claim_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO tlc_developer_sales.claim_versions
 SELECT c.claim_id,NEW.revision,c.organization_ref,c.authority_ref,c.organization_revision,c.authority_revision
 FROM tlc_developer_sales.project_claims c WHERE c.claim_id=NEW.claim_id AND c.revision=NEW.revision;
 IF NOT FOUND THEN RAISE EXCEPTION 'claim revision mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER claim_version_capture AFTER INSERT ON tlc_developer_sales.claim_events
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.capture_claim_version();
CREATE TRIGGER claim_version_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.claim_versions
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER claim_version_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.claim_versions
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();

-- Resubmit own existing claim with current, independently intake-bound evidence.
-- Reviewed/rejected/withdrawn records can be resubmitted, but not active members.
-- Withdrawal is terminal until an explicit resubmission; does not revoke membership.
CREATE FUNCTION tlc_developer_sales.change_project_claim(p_actor text,p_claim text,p_action text,p_revision bigint,p_org text,p_authority text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE c tlc_developer_sales.project_claims%ROWTYPE; o tlc_developer_sales.claim_evidence%ROWTYPE;
 h tlc_developer_sales.claim_evidence%ROWTYPE;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_claim)
 OR p_action IS NULL OR p_action NOT IN ('resubmitted','withdrawn') OR p_revision IS NULL OR p_revision<1 THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND role='Developer' AND status='Active' FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE claim_id=p_claim AND account_id=p_actor;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM tlc_developer_sales.project_authorizations WHERE project_id=c.project_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE claim_id=p_claim AND account_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 IF c.revision<>p_revision THEN RETURN 'stale'; END IF;
 IF p_action='withdrawn' THEN
  IF p_org IS NOT NULL OR p_authority IS NOT NULL THEN RETURN 'denied'; END IF;
  IF c.status='withdrawn' THEN RETURN 'unchanged'; END IF;
  UPDATE tlc_developer_sales.project_claims SET status='withdrawn',revision=c.revision+1 WHERE claim_id=p_claim;
 ELSE
  PERFORM 1 FROM public.tlc_projects WHERE id::text=c.project_id FOR SHARE;
  IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(c.project_id,c.developer_id) THEN RETURN 'stale'; END IF;
  IF EXISTS(SELECT 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=c.project_id AND developer_id=c.developer_id AND active AND verified) THEN RETURN 'denied'; END IF;
  SELECT * INTO o FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_org AND account_id=p_actor AND project_id=c.project_id
   AND developer_id=c.developer_id AND kind='organization' AND state IN ('received','verified') FOR SHARE;
  IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
  SELECT * INTO h FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_authority AND account_id=p_actor AND project_id=c.project_id
   AND developer_id=c.developer_id AND kind='authority' AND state IN ('received','verified') FOR SHARE;
  IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
  IF c.status='pending' AND c.organization_ref=p_org AND c.authority_ref=p_authority
   AND c.organization_revision=o.revision AND c.authority_revision=h.revision THEN RETURN 'unchanged'; END IF;
  UPDATE tlc_developer_sales.project_claims SET status='pending',revision=c.revision+1,
   organization_ref=p_org,authority_ref=p_authority,organization_revision=o.revision,authority_revision=h.revision WHERE claim_id=p_claim;
 END IF;
 INSERT INTO tlc_developer_sales.claim_events(claim_id,revision,actor_id,event_kind)
 VALUES(p_claim,c.revision+1,p_actor,p_action);
 RETURN p_action;
END $$;

-- Only called behind scoped queue. Distinguish current evidence from content revision
-- changes and revocation; never expose evidence refs, actor IDs or documents.
CREATE FUNCTION tlc_developer_sales.claim_evidence_diagnostic(p_ref text,p_account text,p_project text,p_developer text,p_kind text,p_revision bigint)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT CASE WHEN revision<>p_revision THEN 'stale' WHEN state='revoked' THEN 'revoked'
 WHEN state='verified' THEN 'verified' ELSE 'missing_verification' END
 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_ref AND account_id=p_account AND project_id=p_project
 AND developer_id=p_developer AND kind=p_kind),'missing')
$$;
CREATE INDEX segment10_claim_queue_order ON tlc_developer_sales.project_claims(project_id,claim_id COLLATE "C");
CREATE FUNCTION tlc_developer_sales.read_claim_queue(p_actor text,p_project text,p_limit integer,p_after text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE items jsonb:='[]'::jsonb; c tlc_developer_sales.project_claims%ROWTYPE;
 n integer:=0; more boolean:=false; anchor text;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_project) THEN RETURN NULL; END IF;
 IF p_limit IS NULL OR p_limit<1 OR p_limit>50 OR (p_after IS NOT NULL AND NOT tlc_developer_sales.valid_evidence_key(p_after)) THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND role IN ('Admin','Super Administrator') AND status='Active';
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM tlc_developer_sales.reviewers WHERE account_id=p_actor AND project_id=p_project AND active;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_after IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tlc_developer_sales.project_claims WHERE project_id=p_project AND claim_id=p_after)
 THEN RETURN jsonb_build_object('error','stale_cursor'); END IF;
 FOR c IN SELECT * FROM tlc_developer_sales.project_claims WHERE project_id=p_project
 AND claim_id COLLATE "C">coalesce(p_after,'') COLLATE "C" ORDER BY claim_id COLLATE "C" LIMIT p_limit+1 LOOP
  IF n>=p_limit THEN more:=true; EXIT; END IF;
  n:=n+1; anchor:=c.claim_id;
  items:=items||jsonb_build_array(jsonb_build_object('claimId',c.claim_id,'revision',c.revision::text,'status',c.status,
   'organizationEvidence',tlc_developer_sales.claim_evidence_diagnostic(c.organization_ref,c.account_id,c.project_id,c.developer_id,'organization',c.organization_revision),
   'authorityEvidence',tlc_developer_sales.claim_evidence_diagnostic(c.authority_ref,c.account_id,c.project_id,c.developer_id,'authority',c.authority_revision),
   'projectCurrent',tlc_developer_sales.claim_project_eligible(c.project_id,c.developer_id),
   'applicantActive',EXISTS(SELECT 1 FROM public.tlc_user_profiles WHERE user_id::text=c.account_id AND role='Developer' AND status='Active'),
   'ownershipApproved',false));
 END LOOP;
 RETURN jsonb_build_object('projectId',p_project,'items',items,'nextAfter',CASE WHEN more THEN anchor ELSE NULL END,
 'coverage',CASE WHEN p_after IS NULL AND NOT more THEN 'complete' ELSE 'partial' END);
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_developer_sales FROM PUBLIC;
COMMIT;
