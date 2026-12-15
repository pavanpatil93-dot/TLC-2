-- REVIEW ONLY: after Cycle 10; disposable PostgreSQL only.
BEGIN;
-- Metadata is not document authenticity. Trusted intake must establish digest
-- and immutable source reference from independently inspected bytes.
CREATE TABLE tlc_developer_sales.claim_provenance (
 evidence_ref text PRIMARY KEY REFERENCES tlc_developer_sales.claim_evidence(evidence_ref),
 account_id text NOT NULL,
 project_id text NOT NULL,
 developer_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('organization','authority')),
 content_revision bigint NOT NULL CHECK(content_revision>0),
 source_namespace text NOT NULL CHECK(tlc_developer_sales.valid_evidence_key(source_namespace)),
 source_ref text NOT NULL CHECK(tlc_developer_sales.valid_evidence_key(source_ref)),
 content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[a-f0-9]{64}$'),
 intake_actor text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(source_namespace,source_ref)
);
CREATE TABLE tlc_developer_sales.claim_provenance_events (
 evidence_ref text NOT NULL REFERENCES tlc_developer_sales.claim_provenance(evidence_ref),
 revision bigint NOT NULL CHECK(revision>0),
 event_kind text NOT NULL CHECK(event_kind IN ('received','verified','revoked')),
 actor_id text NOT NULL,
 decision_ref text NOT NULL UNIQUE CHECK(tlc_developer_sales.valid_evidence_key(decision_ref)),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(evidence_ref,revision)
);
CREATE TRIGGER provenance_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.claim_provenance
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER provenance_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.claim_provenance
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER provenance_events_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.claim_provenance_events
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER provenance_events_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.claim_provenance_events
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();

CREATE FUNCTION tlc_developer_sales.intake_claim_evidence(
 p_actor text,p_account text,p_project text,p_kind text,p_ref text,p_namespace text,p_source text,p_digest text,p_decision text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE a tlc_developer_sales.project_authorizations%ROWTYPE; m tlc_developer_sales.claim_provenance%ROWTYPE; inserted integer;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_account)
 OR NOT tlc_developer_sales.valid_evidence_key(p_project) OR NOT tlc_developer_sales.valid_evidence_key(p_ref)
 OR NOT tlc_developer_sales.valid_evidence_key(p_namespace) OR NOT tlc_developer_sales.valid_evidence_key(p_source)
 OR NOT tlc_developer_sales.valid_evidence_key(p_decision) OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$'
 OR p_kind IS NULL OR p_kind NOT IN ('organization','authority') OR p_actor=p_account THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,p_project) THEN RETURN 'denied'; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=p_project FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_account AND role='Developer' AND status='Active' FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_projects WHERE id::text=p_project FOR SHARE;
 IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(p_project,a.developer_id) THEN RETURN 'denied'; END IF;
 SELECT * INTO m FROM tlc_developer_sales.claim_provenance WHERE evidence_ref=p_ref;
 IF FOUND THEN
  IF m.account_id=p_account AND m.project_id=p_project AND m.developer_id=a.developer_id AND m.kind=p_kind
  AND m.source_namespace=p_namespace AND m.source_ref=p_source AND m.content_sha256=p_digest AND m.intake_actor=p_actor
  AND EXISTS(SELECT 1 FROM tlc_developer_sales.claim_provenance_events WHERE evidence_ref=p_ref AND revision=1 AND decision_ref=p_decision)
  THEN RETURN 'already_received'; END IF;
  RETURN 'conflict';
 END IF;
 -- Subtransaction rolls back ALL partial inserts on conflicting keys.
 BEGIN
  INSERT INTO tlc_developer_sales.claim_evidence(evidence_ref,account_id,project_id,developer_id,kind,state,revision)
  VALUES(p_ref,p_account,p_project,a.developer_id,p_kind,'received',1);
  INSERT INTO tlc_developer_sales.claim_provenance(evidence_ref,account_id,project_id,developer_id,kind,content_revision,source_namespace,source_ref,content_sha256,intake_actor)
  VALUES(p_ref,p_account,p_project,a.developer_id,p_kind,1,p_namespace,p_source,p_digest,p_actor);
  INSERT INTO tlc_developer_sales.claim_provenance_events(evidence_ref,revision,event_kind,actor_id,decision_ref)
  VALUES(p_ref,1,'received',p_actor,p_decision);
 EXCEPTION WHEN unique_violation THEN RETURN 'conflict'; END;
 RETURN 'received';
END $$;

-- Content revision remains unchanged on verification; decision revision is CAS.
-- Independent verifier required; revocation may be performed by scoped intake reviewer.
-- Revoked content cannot be reinstated. Corrected bytes need new intake/source IDs.
CREATE FUNCTION tlc_developer_sales.decide_claim_evidence(p_actor text,p_ref text,p_action text,p_expected bigint,p_decision text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE m tlc_developer_sales.claim_provenance%ROWTYPE; e tlc_developer_sales.claim_evidence%ROWTYPE;
 prior tlc_developer_sales.claim_provenance_events%ROWTYPE;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_ref)
 OR NOT tlc_developer_sales.valid_evidence_key(p_decision) OR p_action IS NULL OR p_action NOT IN ('verified','revoked')
 OR p_expected IS NULL OR p_expected<1 THEN RETURN 'denied'; END IF;
 SELECT * INTO m FROM tlc_developer_sales.claim_provenance WHERE evidence_ref=p_ref;
 IF NOT FOUND OR p_actor=m.account_id THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,m.project_id) THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM tlc_developer_sales.project_authorizations WHERE project_id=m.project_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO e FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_ref FOR UPDATE;
 IF NOT FOUND OR e.account_id<>m.account_id OR e.project_id<>m.project_id OR e.developer_id<>m.developer_id
 OR e.kind<>m.kind OR e.revision<>m.content_revision THEN RETURN 'stale'; END IF;
 SELECT * INTO prior FROM tlc_developer_sales.claim_provenance_events WHERE evidence_ref=p_ref ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR prior.revision<>p_expected OR prior.event_kind<>e.state THEN RETURN 'stale'; END IF;
 IF e.state='revoked' THEN RETURN 'conflict'; END IF;
 IF p_action='verified' THEN
  IF p_actor=m.intake_actor THEN RETURN 'denied'; END IF;
  IF e.state<>'received' THEN RETURN 'conflict'; END IF;
  PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=m.account_id AND role='Developer' AND status='Active' FOR SHARE;
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  PERFORM 1 FROM public.tlc_projects WHERE id::text=m.project_id FOR SHARE;
  IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(m.project_id,m.developer_id) THEN RETURN 'stale'; END IF;
 END IF;
 BEGIN
  INSERT INTO tlc_developer_sales.claim_provenance_events(evidence_ref,revision,event_kind,actor_id,decision_ref)
  VALUES(p_ref,prior.revision+1,p_action,p_actor,p_decision);
  UPDATE tlc_developer_sales.claim_evidence SET state=p_action WHERE evidence_ref=p_ref;
 EXCEPTION WHEN unique_violation THEN RETURN 'conflict'; END;
 RETURN p_action;
END $$;
CREATE FUNCTION tlc_developer_sales.current_claim_provenance(p_ref text,p_revision bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.claim_provenance m
 JOIN tlc_developer_sales.claim_evidence e USING(evidence_ref)
 JOIN LATERAL (SELECT event_kind,actor_id FROM tlc_developer_sales.claim_provenance_events WHERE evidence_ref=m.evidence_ref ORDER BY revision DESC LIMIT 1) d ON true
 WHERE m.evidence_ref=p_ref AND m.content_revision=p_revision AND e.revision=p_revision
 AND e.account_id=m.account_id AND e.project_id=m.project_id AND e.developer_id=m.developer_id AND e.kind=m.kind
 AND e.state='verified' AND d.event_kind='verified' AND d.actor_id<>m.intake_actor)
$$;
CREATE OR REPLACE FUNCTION tlc_developer_sales.claim_evidence_diagnostic(p_ref text,p_account text,p_project text,p_developer text,p_kind text,p_revision bigint)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT CASE WHEN revision<>p_revision THEN 'stale' WHEN state='revoked' THEN 'revoked'
 WHEN NOT EXISTS(SELECT 1 FROM tlc_developer_sales.claim_provenance m WHERE m.evidence_ref=p_ref AND m.content_revision=p_revision
 AND m.account_id=p_account AND m.project_id=p_project AND m.developer_id=p_developer AND m.kind=p_kind) THEN 'missing_provenance'
 WHEN tlc_developer_sales.current_claim_provenance(p_ref,p_revision) THEN 'verified'
 ELSE 'missing_verification' END
 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_ref AND account_id=p_account AND project_id=p_project
 AND developer_id=p_developer AND kind=p_kind),'missing')
$$;
CREATE OR REPLACE FUNCTION tlc_developer_sales.review_project_claim(p_actor text,p_claim text,p_decision text,p_expected_revision bigint)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE c tlc_developer_sales.project_claims%ROWTYPE; a tlc_developer_sales.project_authorizations%ROWTYPE;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_claim)
 OR p_decision IS NULL OR p_decision NOT IN ('evidence_reviewed','rejected') OR p_expected_revision IS NULL OR p_expected_revision<1
 THEN RETURN 'denied'; END IF;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE claim_id=p_claim;
 IF NOT FOUND OR c.account_id=p_actor THEN RETURN 'denied'; END IF;
 IF NOT tlc_developer_sales.is_project_reviewer(p_actor,c.project_id) THEN RETURN 'denied'; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=c.project_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE claim_id=p_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 IF c.revision<>p_expected_revision THEN RETURN 'stale'; END IF;
 IF c.status<>'pending' THEN RETURN 'conflict'; END IF;
 IF p_decision='evidence_reviewed' THEN
  PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=c.account_id AND role='Developer' AND status='Active' FOR SHARE;
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  PERFORM 1 FROM public.tlc_projects WHERE id::text=c.project_id FOR SHARE;
  IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(c.project_id,c.developer_id) THEN RETURN 'stale'; END IF;
  PERFORM 1 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=c.organization_ref AND account_id=c.account_id AND project_id=c.project_id AND developer_id=c.developer_id AND kind='organization' AND revision=c.organization_revision AND state='verified' FOR SHARE;
  IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
  PERFORM 1 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=c.authority_ref AND account_id=c.account_id AND project_id=c.project_id AND developer_id=c.developer_id AND kind='authority' AND revision=c.authority_revision AND state='verified' FOR SHARE;
  IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
  IF NOT tlc_developer_sales.current_claim_provenance(c.organization_ref,c.organization_revision)
  OR NOT tlc_developer_sales.current_claim_provenance(c.authority_ref,c.authority_revision)
  OR EXISTS(SELECT 1 FROM tlc_developer_sales.claim_provenance o JOIN tlc_developer_sales.claim_provenance h ON o.content_sha256=h.content_sha256 WHERE o.evidence_ref=c.organization_ref AND h.evidence_ref=c.authority_ref)
  THEN RETURN 'missing_evidence'; END IF;
 END IF;
 UPDATE tlc_developer_sales.project_claims SET status=p_decision,revision=c.revision+1 WHERE claim_id=p_claim;
 INSERT INTO tlc_developer_sales.claim_events(claim_id,revision,actor_id,event_kind) VALUES(p_claim,c.revision+1,p_actor,p_decision);
 RETURN p_decision;
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_developer_sales FROM PUBLIC;
COMMIT;
