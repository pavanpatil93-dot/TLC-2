-- DISPOSABLE CI FIXTURE ONLY, never a migration or live schema.
CREATE TABLE tlc_shorts_p1_video (
 id text PRIMARY KEY, provider text NOT NULL CHECK(provider IN ('youtube','instagram','facebook')),
 content_id text NOT NULL, version integer NOT NULL CHECK(version>0), record jsonb NOT NULL,
 CONSTRAINT tlc_shorts_p1_identity_unique UNIQUE(provider,content_id),
 CHECK ((record->>'id'=id AND record->>'provider'=provider AND record->>'contentId'=content_id AND (record->>'version')::integer=version) IS TRUE)
);
CREATE TABLE tlc_shorts_p1_evidence (
 kind text NOT NULL CHECK(kind IN ('principal','entity','rights')), evidence_key text NOT NULL,
 version integer NOT NULL CHECK(version>0), payload jsonb NOT NULL, PRIMARY KEY(kind,evidence_key)
);
CREATE TABLE tlc_shorts_p1_audit (
 video_id text NOT NULL REFERENCES tlc_shorts_p1_video(id), version integer NOT NULL CHECK(version>0),
 actor_id text NOT NULL, action text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(video_id,version)
);

-- P3 disposable synthetic receipt + enquiry plan. No live CRM schema.
CREATE TABLE tlc_shorts_p3_visit(
 requester_id text NOT NULL,request_key text NOT NULL,fingerprint text NOT NULL,
 receipt_id text NOT NULL UNIQUE,plan jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(requester_id,request_key),UNIQUE(receipt_id,requester_id),
 CHECK ((plan->>'requestKey'=request_key AND plan->>'source'='TLC_SHORTS' AND plan->>'contactConsent'='true') IS TRUE)
);
CREATE TABLE tlc_shorts_p3_visit_audit(
 receipt_id text PRIMARY KEY,requester_id text NOT NULL,action text NOT NULL CHECK(action='site-visit-accepted'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(receipt_id,requester_id) REFERENCES tlc_shorts_p3_visit(receipt_id,requester_id)
);
