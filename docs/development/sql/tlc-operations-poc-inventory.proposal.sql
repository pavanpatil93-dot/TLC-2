-- REVIEW ONLY: apply after existing Segment 10 membership/claim proposals in a disposable database.
-- Production schema and Master Sheet/DB canonical IDs must be reconciled before migration.
BEGIN;
CREATE SCHEMA tlc_operations;
REVOKE ALL ON SCHEMA tlc_operations FROM PUBLIC, anon, authenticated;
CREATE TABLE tlc_operations.contacts (
 contact_id text PRIMARY KEY CHECK(tlc_developer_sales.valid_evidence_key(contact_id)),
 account_id text UNIQUE,
 kind text NOT NULL CHECK(kind IN ('Owner','Broker','Developer Representative','Property Manager','Client','Vendor')),
 display_name text NOT NULL CHECK(length(btrim(display_name)) BETWEEN 1 AND 160),
 organization_name text,
 work_email text,
 work_phone text,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Reuse authoritative Segment 10 membership, no duplicate project or membership identity.
CREATE TABLE tlc_operations.project_poc (
 contact_id text NOT NULL REFERENCES tlc_operations.contacts(contact_id),
 account_id text NOT NULL,
 project_id text NOT NULL,
 developer_id text NOT NULL,
 designation text NOT NULL CHECK(designation IN ('Sourcing Manager','Channel Sales Head','Site Sales Manager','Sales Executive','CRM Executive','Accounts Executive')),
 can_propose_inventory boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT false,
 primary_poc boolean NOT NULL DEFAULT false,
 membership_revision bigint NOT NULL CHECK(membership_revision>0),
 PRIMARY KEY(contact_id,project_id,developer_id),
 FOREIGN KEY(account_id,project_id,developer_id) REFERENCES tlc_developer_sales.memberships(account_id,project_id,developer_id)
);
CREATE UNIQUE INDEX one_active_primary_poc ON tlc_operations.project_poc(project_id,developer_id) WHERE active AND primary_poc;
CREATE TABLE tlc_operations.inventory_proposals (
 proposal_id text PRIMARY KEY CHECK(tlc_developer_sales.valid_evidence_key(proposal_id)),
 account_id text NOT NULL, project_id text NOT NULL, developer_id text NOT NULL,
 source_ref text NOT NULL CHECK(tlc_developer_sales.valid_evidence_key(source_ref)),
 membership_revision bigint NOT NULL CHECK(membership_revision>0),
 draft jsonb NOT NULL CHECK(jsonb_typeof(draft)='object' AND draft->>'projectId'=project_id AND draft->>'publication'='review_required'),
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(account_id,project_id,developer_id) REFERENCES tlc_developer_sales.memberships(account_id,project_id,developer_id),
 UNIQUE(account_id,project_id,source_ref)
);
CREATE TABLE tlc_operations.inventory_reviews (
 proposal_id text PRIMARY KEY REFERENCES tlc_operations.inventory_proposals(proposal_id),
 reviewer_id text NOT NULL, decision text NOT NULL CHECK(decision IN ('reviewed','rejected')),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER immutable_proposals BEFORE UPDATE OR DELETE ON tlc_operations.inventory_proposals FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER immutable_proposals_truncate BEFORE TRUNCATE ON tlc_operations.inventory_proposals FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER immutable_reviews BEFORE UPDATE OR DELETE ON tlc_operations.inventory_reviews FOR EACH ROW EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
CREATE TRIGGER immutable_reviews_truncate BEFORE TRUNCATE ON tlc_operations.inventory_reviews FOR EACH STATEMENT EXECUTE FUNCTION tlc_developer_sales.reject_evidence_rewrite();
ALTER TABLE tlc_operations.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_operations.project_poc ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_operations.inventory_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_operations.inventory_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA tlc_operations FROM PUBLIC, anon, authenticated;
-- Submit trusted, validated draft; never call this with browser-supplied draft or actor.
-- Locks all scope rows and rechecks current revision; only creates immutable review record.
CREATE FUNCTION tlc_operations.submit_inventory_proposal(p_actor text,p_project text,p_developer text,p_proposal text,p_source text,p_revision bigint,p_draft jsonb)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE prior tlc_operations.inventory_proposals%ROWTYPE;
BEGIN
 IF NOT tlc_developer_sales.valid_evidence_key(p_proposal) OR NOT tlc_developer_sales.valid_evidence_key(p_source)
 OR p_revision IS NULL OR p_revision<=0 OR p_draft IS NULL OR jsonb_typeof(p_draft)<>'object'
 OR p_draft->>'projectId' IS DISTINCT FROM p_project OR p_draft->>'publication' IS DISTINCT FROM 'review_required' THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_user_profiles WHERE user_id::text=p_actor AND role='Developer' AND status='Active' FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM tlc_developer_sales.project_authorizations WHERE project_id=p_project AND developer_id=p_developer AND approved AND developer_association_verified FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM public.tlc_projects WHERE id::text=p_project AND payload->>'id'=p_project AND payload->>'developerId'=p_developer AND payload->>'division'='Commercial' AND payload->>'verificationStatus'='Developer Verified' FOR SHARE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM tlc_developer_sales.memberships WHERE account_id=p_actor AND project_id=p_project AND developer_id=p_developer AND active AND verified AND revision=p_revision FOR UPDATE;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 PERFORM 1 FROM tlc_operations.project_poc pp JOIN tlc_operations.contacts c ON c.contact_id=pp.contact_id WHERE pp.account_id=p_actor AND c.account_id=p_actor AND c.kind='Developer Representative' AND c.active AND pp.project_id=p_project AND pp.developer_id=p_developer AND pp.active AND pp.can_propose_inventory AND pp.membership_revision=p_revision FOR SHARE OF pp,c;
 IF NOT FOUND THEN RETURN 'denied'; END IF;
 SELECT * INTO prior FROM tlc_operations.inventory_proposals WHERE proposal_id=p_proposal OR (account_id=p_actor AND project_id=p_project AND source_ref=p_source) LIMIT 1;
 IF FOUND THEN
  IF prior.proposal_id=p_proposal AND prior.account_id=p_actor AND prior.project_id=p_project AND prior.developer_id=p_developer AND prior.source_ref=p_source AND prior.membership_revision=p_revision AND prior.draft=p_draft THEN RETURN 'already_submitted'; END IF;
  RETURN 'conflict';
 END IF;
 INSERT INTO tlc_operations.inventory_proposals(proposal_id,account_id,project_id,developer_id,source_ref,membership_revision,draft) VALUES(p_proposal,p_actor,p_project,p_developer,p_source,p_revision,p_draft) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN 'conflict'; END IF;
 RETURN 'submitted';
END;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tlc_operations FROM PUBLIC, anon, authenticated;
COMMIT;
