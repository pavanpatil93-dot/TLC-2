-- DISPOSABLE CI FIXTURE ONLY. Never execute against TLC/Supabase.
CREATE TABLE public.tlc_user_profiles (
 user_id text PRIMARY KEY, role text NOT NULL, status text NOT NULL
);
CREATE TABLE public.tlc_properties (
 id text PRIMARY KEY, property_code text NOT NULL UNIQUE,
 verification_status text NOT NULL, availability_status text NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object')
);
CREATE TABLE public.tlc_selection_session_authority (
 account_id text NOT NULL REFERENCES public.tlc_user_profiles(user_id),
 session_digest text NOT NULL CHECK(session_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 PRIMARY KEY(account_id,session_digest)
);
CREATE TABLE public.tlc_account_selections (
 account_id text PRIMARY KEY REFERENCES public.tlc_user_profiles(user_id),
 version bigint NOT NULL CHECK(version>=1 AND version<9007199254740991),
 codes jsonb NOT NULL CHECK(jsonb_typeof(codes)='object'
   AND codes ?& ARRAY['favorites','shortlist','compare']
   AND jsonb_typeof(codes->'favorites')='array'
   AND jsonb_typeof(codes->'shortlist')='array'
   AND jsonb_typeof(codes->'compare')='array'
   AND jsonb_array_length(codes->'favorites')<=200
   AND jsonb_array_length(codes->'shortlist')<=200
   AND jsonb_array_length(codes->'compare')<=4
   AND octet_length(codes::text)<=32768)
);

-- Scoped locking protocol proposal, installed ONLY in this disposable fixture.
-- Require ASCII code storage so C-collation normalization agrees with JS.
ALTER TABLE public.tlc_properties ADD CONSTRAINT tlc_selection_code_domain_v1 CHECK (
 property_code COLLATE "C" ~ '^[A-Za-z]{2,12}-[A-Za-z0-9-]{1,48}$'
 AND jsonb_typeof(payload->'propertyCode') IS NOT DISTINCT FROM 'string'
 AND (payload->>'propertyCode') COLLATE "C" ~ '^[A-Za-z]{2,12}-[A-Za-z0-9-]{1,48}$'
);
ALTER TABLE public.tlc_properties ADD CONSTRAINT tlc_selection_id_domain_v1 CHECK (
 length(id) BETWEEN 1 AND 128
 AND jsonb_typeof(payload->'id') IS NOT DISTINCT FROM 'string'
 AND length(payload->>'id') BETWEEN 1 AND 128
);
CREATE INDEX tlc_selection_column_code_v1 ON public.tlc_properties (lower(property_code COLLATE "C"));
CREATE INDEX tlc_selection_payload_code_v1 ON public.tlc_properties (lower((payload->>'propertyCode') COLLATE "C"));
CREATE INDEX tlc_selection_payload_id_v1 ON public.tlc_properties ((payload->>'id'));

-- Both readers and writers share one versioned lock namespace.
-- Hash collisions only create extra contention, never missed protection.
CREATE FUNCTION public.tlc_selection_lock_keys_v1(keys text[], shared_lock boolean)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE key_hash bigint;
BEGIN
 FOR key_hash IN SELECT DISTINCT hashtextextended('tlc:selection:v1:'||k,0)
   FROM unnest(keys) AS u(k) WHERE k IS NOT NULL ORDER BY 1
 LOOP
  IF shared_lock THEN PERFORM pg_advisory_xact_lock_shared(key_hash);
  ELSE PERFORM pg_advisory_xact_lock(key_hash); END IF;
 END LOOP;
END $$;
CREATE FUNCTION public.tlc_selection_identity_writer_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE codes text[]:=ARRAY[]::text[]; ids text[]:=ARRAY[]::text[];
BEGIN
 IF TG_OP<>'INSERT' THEN
  codes:=codes||ARRAY['code:'||lower(OLD.property_code COLLATE "C"),'code:'||lower((OLD.payload->>'propertyCode') COLLATE "C")];
  ids:=ids||ARRAY['id:'||OLD.id,'id:'||(OLD.payload->>'id')];
 END IF;
 IF TG_OP<>'DELETE' THEN
  codes:=codes||ARRAY['code:'||lower(NEW.property_code COLLATE "C"),'code:'||lower((NEW.payload->>'propertyCode') COLLATE "C")];
  ids:=ids||ARRAY['id:'||NEW.id,'id:'||(NEW.payload->>'id')];
 END IF;
 PERFORM public.tlc_selection_lock_keys_v1(codes,false);
 PERFORM public.tlc_selection_lock_keys_v1(ids,false);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tlc_selection_identity_writer_v1 BEFORE INSERT OR UPDATE OR DELETE
 ON public.tlc_properties FOR EACH ROW EXECUTE FUNCTION public.tlc_selection_identity_writer_v1();
ALTER TABLE public.tlc_properties ENABLE ALWAYS TRIGGER tlc_selection_identity_writer_v1;
