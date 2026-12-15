# Segment 02 security checkpoint — 2026-12-15

- Base main: `cb2d790106d38206be7ee5da260cb76a57c1779d`.
- Source PR #84: `b6d0b69efe4a4b29735af2cac15fb3686b994543`; historical build and Android checks passed. PR #30 superseded. PRs #99 and #100 lack #84 auth changes and regression gate at inspected heads.
- Recovered four files only after verifying original base and current main blob identities. Added mocked revoked-session and changed-account-status regression cases.
- Authorized TLC2-Staging is healthy; no DB changes. Supabase advisors: 17 informational RLS-enabled/no-policy findings (review intended server-only access); leaked-password protection disabled (warning; no paid activation).
- Vercel metadata shows different preview and production auth configuration names; actual issuer, database and redirect alignment unverified. No secrets decrypted or modified.
- Release gates: current candidate CI, exact SHA preview, synthetic login/refresh/logout, cross-tab and device persistence, server-authoritative role/ownership and public redaction checks. DEV 1 must coordinate a single auth integration with PRs #99/#100; do not merge both #84 and this recovery candidate independently. No production promotion or migration by Segment 02.

## Cycle 02 — shared permission boundary
- Previous exact head `f90775443ab33538e4636c03cce2821dae3e7031`: GitHub web and Android checks passed; web log confirms 10/10 auth tests (job 152613056481). Vercel status failure (build-rate-limit), no deployment for exact SHA.
- Main remains `cb2d790`; reviewed release PRs #99, #100, #105 and portal/inventory PRs #103/#107/#113/#116. #105 incorporates auth recovery; DEV 1 should integrate only the additional approved delta if choosing #105. No route or role-helper files changed in this cycle.
- Fixed shared `requirePermission` guard in server/auth.ts: suspended principals receive 403 ACCOUNT_SUSPENDED before any role predicate. Previously role-only admin broker governance, enquiry coordination and other permission-gated endpoints could pass suspended principals. Added four synthetic middleware tests (suspended, anonymous, unauthorized active, authorized active). No database changes.
- Remaining: authoritative profile fallback currently considers editable user metadata; review registration/profile lifecycle and approval semantics before changing it. Email signup lacks explicit emailRedirectTo; confirm approved callback and allowlist. Logout currently ignores sign-out result; verify session revocation behavior with staging synthetic identities. Cross-account ownership route checks and private data isolation require additional HTTP regression coverage; not certified.
- New head CI, Vercel preview, real browser/device checks and DEV 1 integration remain required; no paid services or automation changes.

## Cycle 03 — trusted role and approval resolution
- Exact prior head c25c0d4: web/Android CI passed, 14/14 auth tests (job 152654508970). Main cb2d790; PR #105 fdacec8.
- TLC2-Staging read-only aggregate: 4 Auth users, 3 UUID-matched profiles, zero profileless users with role claims in either metadata source or matching profile by email. No identities or credentials exported. Production compatibility still requires DEV 1 verification.
- Removed user-editable role/status authority; server-validated signup role retains pending approval for external applicants. Missing or invalid staff status and pending staff fail closed; valid existing authoritative profiles retain precedence. Obfuscated signup response without session/identities does not yield a profile for persistence. Authoritative DB lookup now matches only Auth user ID, not email.
- Added six synthetic principal-resolution regression cases (20 total); current-head CI pending. No live signup or data writes. Separate tests for duplicate-signup response, strict UUID SQL integration, enrollment persistence failure, ownership by contact fields, verified email redirects and logout revocation still required.
- Coordinate auth.ts/db.ts and test deltas with PR #105 (do not merge competing full branches); no production, migration, RLS, paid services or automation changes. Vercel quota remains blocked.
