-- Synthetic fixture only: use a disposable PostgreSQL database.
\set ON_ERROR_STOP on
CREATE TABLE public.tlc_user_profiles (user_id text PRIMARY KEY, role text NOT NULL, status text NOT NULL);
CREATE TABLE public.tlc_projects (id text PRIMARY KEY, payload jsonb NOT NULL);
CREATE TABLE public.tlc_enquiries (id text PRIMARY KEY, payload jsonb NOT NULL);
CREATE TABLE public.tlc_properties (id text PRIMARY KEY, payload jsonb NOT NULL);
\ir ../docs/development/sql/segment10-developer-visit-persistence.proposal.sql

INSERT INTO public.tlc_user_profiles VALUES
 ('acct1','Developer','Active'),('acct2','Developer','Active'),
 ('acct3','Developer','Suspended'),('acct4','Property Owner','Active'),
 ('acct5','Developer','Active');
INSERT INTO public.tlc_projects VALUES
 ('p1','{"id":"p1","developerId":"d1","division":"Commercial","verificationStatus":"Developer Verified"}'),
 ('p2','{"id":"p2","developerId":"d2","division":"Commercial","verificationStatus":"Developer Verified"}');
INSERT INTO public.tlc_properties VALUES
 ('u1','{"id":"u1","projectId":"p1","portfolio":"Commercial"}'),
 ('u2','{"id":"u2","projectId":"p2","portfolio":"Commercial"}');
INSERT INTO public.tlc_enquiries VALUES
 ('e1','{"id":"e1","projectId":"p1","propertyId":"u1","kind":"Site Visit","contactConsent":true,"contactConsentVersion":"tlc-enquiry-contact-v1","contactConsentAt":"2026-01-01T10:00:00Z"}'),
 ('e2','{"id":"e2","projectId":"p1","propertyId":"u2","kind":"Site Visit","contactConsent":true,"contactConsentVersion":"tlc-enquiry-contact-v1","contactConsentAt":"2026-01-01T10:00:00Z"}'),
 ('e3','{"id":"e3","projectId":"p1","kind":"Site Visit","contactConsent":"true","contactConsentVersion":"tlc-enquiry-contact-v1","contactConsentAt":"2026-01-01T10:00:00Z"}');
INSERT INTO tlc_developer_sales.project_authorizations(project_id,developer_id,approved,developer_association_verified,reviewed_by) VALUES
 ('p1','d1',true,true,'reviewer'),('p2','d2',true,true,'reviewer');
INSERT INTO tlc_developer_sales.memberships(account_id,project_id,developer_id,verified,active,reviewed_by) VALUES
 ('acct1','p1','d1',true,true,'reviewer'),('acct2','p2','d2',true,true,'reviewer'),
 ('acct3','p1','d1',true,true,'reviewer'),('acct4','p1','d1',true,true,'reviewer'),
 ('acct5','p1','d1',false,true,'reviewer'),('missing','p1','d1',true,true,'reviewer');
INSERT INTO tlc_developer_sales.visits(visit_id,enquiry_id,project_id,developer_id,registered_at,registration_verified,tlc_attribution_verified,attendance_verified,attended_at,reviewed_by)
SELECT v.id,v.enquiry,'p1','d1','2026-01-01 11:00Z',true,true,v.attended,
 CASE WHEN v.attended THEN '2026-01-02 11:00Z'::timestamptz ELSE NULL END,'reviewer'
FROM (VALUES ('v1','e1',true),('v2','e1',false),('v3','e2',true),('v4','e3',true),('v-race','e1',true)) v(id,enquiry,attended);

CREATE FUNCTION public.assert_equal(actual text, expected text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '%: expected %, got %',label,expected,actual; END IF;
 RAISE NOTICE 'PASS: %',label;
END $$;
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct2','v1'),'denied','cross-project account');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct3','v1'),'denied','suspended account');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct4','v1'),'denied','wrong role');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct5','v1'),'denied','unverified membership');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('missing','v1'),'denied','missing exact profile');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v2'),'denied','unverified attendance');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v3'),'denied','property belongs to other project');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v4'),'denied','nonboolean consent rejected');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'acknowledged','authorized acknowledgement');
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'already_acknowledged','idempotent retry');
UPDATE tlc_developer_sales.memberships SET active=false WHERE account_id='acct1';
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'denied','revocation checked before replay');
UPDATE tlc_developer_sales.memberships SET active=true WHERE account_id='acct1';
UPDATE public.tlc_projects SET payload=jsonb_set(payload,'{developerId}','"d2"') WHERE id='p1';
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'denied','changed developer mapping');
UPDATE public.tlc_projects SET payload=jsonb_set(payload,'{developerId}','"d1"') WHERE id='p1';
UPDATE tlc_developer_sales.project_authorizations SET approved=false WHERE project_id='p1';
SELECT public.assert_equal(tlc_developer_sales.acknowledge_visit('acct1','v1'),'denied','revoked project approval');
UPDATE tlc_developer_sales.project_authorizations SET approved=true WHERE project_id='p1';
CREATE ROLE segment10_browser_fixture NOLOGIN;
SELECT public.assert_equal(has_schema_privilege('segment10_browser_fixture','tlc_developer_sales','USAGE')::text,'false','private schema inaccessible');
SELECT public.assert_equal(has_function_privilege('segment10_browser_fixture','tlc_developer_sales.acknowledge_visit(text,text)','EXECUTE')::text,'false','public execution denied');
SELECT public.assert_equal((SELECT count(*)::text FROM tlc_developer_sales.acknowledgements),'1','only authorized acknowledgement persisted');
