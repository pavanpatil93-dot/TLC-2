CREATE TABLE tlc_metrics.sourcing_requests (
 project_id text NOT NULL, source_name text NOT NULL, locality text NOT NULL,
 account_id text NOT NULL, account_email text NOT NULL, affiliation text NOT NULL,
 state text NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Approved','Declined','Revoked')),
 proposal text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(), last_actor text NOT NULL,
 PRIMARY KEY(project_id,account_id)
);
ALTER TABLE tlc_metrics.sourcing_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tlc_metrics.sourcing_requests FROM PUBLIC, anon, authenticated, service_role;