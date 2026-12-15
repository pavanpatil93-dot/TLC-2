-- Synthetic CI database only. Never apply to a live database.
DO $$ BEGIN IF current_database() <> 'tlc_owner_claim_fixture' THEN RAISE EXCEPTION 'fixture database required'; END IF; END $$;
CREATE SCHEMA owner_claim_fixture;
SET search_path TO owner_claim_fixture;
CREATE TABLE properties(id text PRIMARY KEY,payload jsonb NOT NULL CHECK(payload->>'id'=id));
CREATE TABLE authorities(id text PRIMARY KEY,payload jsonb NOT NULL CHECK(payload->>'id'=id));
CREATE TABLE sessions(id text PRIMARY KEY,account_id text NOT NULL REFERENCES authorities(id),payload jsonb NOT NULL CHECK(payload->>'id'=id AND payload->>'accountId'=account_id));
CREATE TABLE claims(id text PRIMARY KEY,property_id text NOT NULL REFERENCES properties(id),claimant_id text NOT NULL REFERENCES authorities(id),payload jsonb NOT NULL CHECK(payload->>'id'=id AND payload->>'propertyId'=property_id AND payload->>'claimantId'=claimant_id),UNIQUE(property_id,id));
CREATE TABLE evidence(claim_id text PRIMARY KEY REFERENCES claims(id),payload jsonb NOT NULL CHECK(payload->>'claimId'=claim_id));
CREATE TABLE reservations(property_id text PRIMARY KEY,claim_id text UNIQUE NOT NULL,FOREIGN KEY(property_id,claim_id) REFERENCES claims(property_id,id));
CREATE TABLE audit(claim_id text NOT NULL,claim_version integer NOT NULL,property_id text NOT NULL,actor_id text NOT NULL REFERENCES authorities(id),status text NOT NULL CHECK(status IN ('Approved','Rejected')),expected jsonb NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(claim_id,claim_version),FOREIGN KEY(property_id,claim_id) REFERENCES claims(property_id,id));
-- Append-only for ordinary DML; fixture setup may TRUNCATE between cases.
CREATE FUNCTION deny_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $audit$ BEGIN RAISE EXCEPTION 'fixture audit is append-only' USING ERRCODE='55000'; END; $audit$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
RESET search_path;
