-- Disposable fixture only. Do NOT execute against staging or production.
CREATE SCHEMA tlc_intake_private;
REVOKE ALL ON SCHEMA tlc_intake_private FROM PUBLIC;
CREATE TABLE tlc_intake_private.receipts(id text PRIMARY KEY, actor text NOT NULL, request_key text NOT NULL, fingerprint text NOT NULL, encrypted_payload text NOT NULL, media_count integer NOT NULL CHECK(media_count BETWEEN 0 AND 8), duplicate_review boolean NOT NULL, created_ms bigint NOT NULL, UNIQUE(actor,request_key));
CREATE TABLE tlc_intake_private.candidates(candidate_key text PRIMARY KEY,receipt_id text NOT NULL REFERENCES tlc_intake_private.receipts(id));
CREATE TABLE tlc_intake_private.audit(receipt_id text NOT NULL REFERENCES tlc_intake_private.receipts(id),actor text NOT NULL,action text NOT NULL,created_ms bigint NOT NULL,PRIMARY KEY(receipt_id,action));
CREATE TABLE tlc_intake_private.outbox(receipt_id text NOT NULL REFERENCES tlc_intake_private.receipts(id),destination text NOT NULL,state text NOT NULL CHECK(state='blocked_review'),PRIMARY KEY(receipt_id,destination));
REVOKE ALL ON ALL TABLES IN SCHEMA tlc_intake_private FROM PUBLIC;
