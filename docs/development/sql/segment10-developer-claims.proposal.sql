-- REVIEW ONLY: Cycle 09. Apply after Cycle 08 in disposable fixtures only.
BEGIN;
-- Trusted intake must establish these records separately. No browser access,
-- upload endpoint or ability for applicant to mark evidence verified is provided.
CREATE TABLE tlc_developer_sales.claim_evidence (
 evidence_ref text PRIMARY KEY CHECK(tlc_developer_sales.valid_evidence_key(evidence_ref)),
 account_id text NOT NULL CHECK(tlc_developer_sales.valid_evidence_key(account_id)),
 project_id text NOT NULL,
 developer_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('organization','authority')),
 state text NOT NULL CHECK(state IN ('received','verified','revoked')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 FOREIGN KEY(project_id,developer_id) REFERENCES tlc_developer_sales.project_authorizations(project_id,developer_id)
);
CREATE TABLE tlc_developer_sales.project_claims (
 claim_id text PRIMARY KEY CHECK(tlc_developer_sales.valid_evidence_key(claim_id)),
 account_id text NOT NULL,
 project_id text NOT NULL,
 developer_id text NOT NULL,
 organization_ref text NOT NULL REFERENCES tlc_developer_sales.claim_evidence(evidence_ref),
 authority_ref text NOT NULL REFERENCES tlc_developer_sales.claim_evidence(evidence_ref),
 organization_revision bigint NOT NULL,
 authority_revision bigint NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','evidence_reviewed','rejected')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(organization_ref<>authority_ref),
 UNIQUE(account_id,project_id),
 FOREIGN KEY(project_id,developer_id) REFERENCES tlc_developer_sales.project_authorizations(project_id,developer_id)
);
CREATE TABLE tlc_developer_sales.claim_events (
 claim_id text NOT NULL REFERENCES tlc_developer_sales.project_claims(claim_id),
 revision bigint NOT NULL CHECK(revision>0),
 actor_id text NOT NULL,
 event_kind text NOT NULL CHECK(event_kind IN ('submitted','evidence_reviewed','rejected')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(claim_id,revision)
);
CREATE TRIGGER claim_events_no_rewrite BEFORE UPDATE OR DELETE ON tlc_developer_sales.claim_events
 FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER claim_events_no_truncate BEFORE TRUNCATE ON tlc_developer_sales.claim_events
 FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();

-- Project eligibility is independent of any account's company/name or claim.
CREATE FUNCTION tlc_developer_sales.claim_project_eligible(p_project text,p_developer text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.project_authorizations a
 JOIN public.tlc_projects p ON p.id::text=a.project_id
 WHERE a.project_id=p_project AND a.developer_id=p_developer AND a.approved AND a.developer_association_verified
 AND p.payload->>'id'=a.project_id AND p.payload->>'developerId'=a.developer_id
 AND p.payload->>'division'='Commercial' AND p.payload->>'verificationStatus'='Developer Verified')
$$;

-- Minimal self-only readiness; refs are opaque identifiers, not uploaded documents.
CREATE FUNCTION tlc_developer_sales.claim_readiness(p_actor text,p_project text,p_org text,p_authority text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE a tlc_developer_sales.project_authorizations%ROWTYPE;
 c tlc_developer_sales.project_claims%ROWTYPE; org_ok boolean; authority_ok boolean; linked boolean;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_project) THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND role='Developer' AND status='Active';
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=p_project;
 IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(p_project,a.developer_id) THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_org
 AND account_id=p_actor AND project_id=p_project AND developer_id=a.developer_id AND kind='organization' AND state IN ('received','verified')) INTO org_ok;
 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_authority
 AND account_id=p_actor AND project_id=p_project AND developer_id=a.developer_id AND kind='authority' AND state IN ('received','verified')) INTO authority_ok;
 SELECT EXISTS(SELECT 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=p_project
 AND developer_id=a.developer_id AND verified AND active) INTO linked;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE account_id=p_actor AND project_id=p_project;
 RETURN jsonb_build_object('projectId',p_project,'missingOrganizationEvidence',NOT org_ok,
 'missingAuthorityEvidence',NOT authority_ok,'claimStatus',coalesce(c.status,'none'),
 'claimRevision',c.revision::text,'membershipAlreadyActive',linked,
 'canSubmit',org_ok AND authority_ok AND NOT linked AND c.claim_id IS NULL,
 'ownershipApproved',false);
END;
$$;

-- Actor supplied ONLY by authenticated server; claim ID generated by server.
-- Lock order: project authorization then source project then evidence/claim.
-- Other accounts may legitimately represent the same developer; never reserve
-- a whole project for an unverified claimant. No cross-account claim disclosure.
CREATE FUNCTION tlc_developer_sales.submit_project_claim(p_actor text,p_claim text,p_project text,p_org text,p_authority text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE a tlc_developer_sales.project_authorizations%ROWTYPE; c tlc_developer_sales.project_claims%ROWTYPE;
 o tlc_developer_sales.claim_evidence%ROWTYPE; h tlc_developer_sales.claim_evidence%ROWTYPE; inserted integer;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_actor) OR NOT tlc_developer_sales.valid_evidence_key(p_claim)
 OR NOT tlc_developer_sales.valid_evidence_key(p_project) THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND role='Developer' AND status='Active' FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO a FROM tlc_developer_sales.project_authorizations WHERE project_id=p_project FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_projects WHERE id::text=p_project FOR SHARE;
 IF NOT FOUND OR NOT tlc_developer_sales.claim_project_eligible(p_project,a.developer_id) THEN RETURN 'denied'; END IF;
 IF EXISTS(SELECT 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=p_project AND developer_id=a.developer_id AND verified AND active) THEN RETURN 'denied'; END IF;
 SELECT * INTO c FROM tlc_developer_sales.project_claims WHERE account_id=p_actor AND project_id=p_project;
 IF FOUND THEN
  IF c.claim_id=p_claim AND c.organization_ref=p_org AND c.authority_ref=p_authority AND c.developer_id=a.developer_id THEN RETURN 'already_submitted'; END IF;
  RETURN 'conflict';
 END IF;
 SELECT * INTO o FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_org AND account_id=p_actor AND project_id=p_project
 AND developer_id=a.developer_id AND kind='organization' AND state IN ('received','verified') FOR SHARE;
 IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
 SELECT * INTO h FROM tlc_developer_sales.claim_evidence WHERE evidence_ref=p_authority AND account_id=p_actor AND project_id=p_project
 AND developer_id=a.developer_id AND kind='authority' AND state IN ('received','verified') FOR SHARE;
 IF NOT FOUND THEN RETURN 'missing_evidence'; END IF;
 INSERT INTO tlc_developer_sales.project_claims(claim_id,account_id,project_id,developer_id,organization_ref,authority_ref,organization_revision,authority_revision)
 VALUES(p_claim,p_actor,p_project,a.developer_id,p_org,p_authority,o.revision,h.revision) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 IF inserted=0 THEN RETURN 'conflict'; END IF;
 INSERT INTO tlc_developer_sales.claim_events(claim_id,revision,actor_id,event_kind) VALUES(p_claim,1,p_actor,'submitted');
 RETURN 'submitted';
END;
$$;

-- Review is NOT approval. Independent membership grant remains a separate workflow.
-- Verify current evidence at the exact submitted revisions. Revoked/corrected
-- evidence requires a future explicit resubmission workflow, never silent refresh.
CREATE FUNCTION tlc_developer_sales.review_project_claim(p_actor text,p_claim text,p_decision text,p_expected_revision bigint)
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
 END IF;
 UPDATE tlc_developer_sales.project_claims SET status=p_decision,revision=c.revision+1 WHERE claim_id=p_claim;
 INSERT INTO tlc_developer_sales.claim_events(claim_id,revision,actor_id,event_kind) VALUES(p_claim,c.revision+1,p_actor,p_decision);
 RETURN p_decision;
END;
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA tlc_developer_sales FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_developer_sales FROM PUBLIC;
COMMIT;
