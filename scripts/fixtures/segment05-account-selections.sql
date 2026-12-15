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
