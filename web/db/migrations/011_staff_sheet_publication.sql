BEGIN;

CREATE TABLE tlc.submission_publications (
  submission_id uuid PRIMARY KEY REFERENCES tlc.property_submissions(id) ON DELETE RESTRICT,
  approved_by uuid NOT NULL REFERENCES tlc.accounts(id) ON DELETE RESTRICT,
  evidence_reference text NOT NULL CHECK (length(btrim(evidence_reference)) BETWEEN 3 AND 500),
  public_key text NOT NULL UNIQUE,
  metadata_id integer GENERATED ALWAYS AS IDENTITY (START WITH 1000000000) UNIQUE,
  approved_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

ALTER TABLE tlc.submission_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc.submission_publications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON tlc.submission_publications FROM PUBLIC;

CREATE POLICY submission_publication_read ON tlc.submission_publications FOR SELECT USING (
  EXISTS (SELECT 1 FROM tlc.property_submissions s WHERE s.id = submission_id)
);

CREATE POLICY submission_publication_approve ON tlc.submission_publications FOR INSERT WITH CHECK (
  published_at IS NULL
  AND EXISTS (
    SELECT 1 FROM tlc.accounts a JOIN tlc.account_roles r ON r.account_id = a.id
    WHERE a.id = approved_by AND a.account_kind = 'employee' AND r.role IN ('admin', 'commercial_manager')
  )
  AND EXISTS (SELECT 1 FROM tlc.property_submissions s WHERE s.id = submission_id AND s.state = 'approved')
);

CREATE POLICY submission_publication_finish ON tlc.submission_publications FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM tlc.accounts a JOIN tlc.account_roles r ON r.account_id = a.id
    WHERE a.account_kind = 'employee' AND r.role IN ('admin', 'commercial_manager')
  )
) WITH CHECK (published_at IS NOT NULL);

GRANT SELECT (submission_id, public_key, metadata_id, published_at),
  INSERT (submission_id, approved_by, evidence_reference, public_key),
  UPDATE (published_at) ON tlc.submission_publications TO tlc_web_runtime;
GRANT USAGE ON SEQUENCE tlc.submission_publications_metadata_id_seq TO tlc_web_runtime;

COMMIT;
