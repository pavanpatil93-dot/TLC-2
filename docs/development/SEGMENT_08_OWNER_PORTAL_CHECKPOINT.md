# Segment 08 — Owner Portal checkpoint (2026-12-15)

Base: cb2d790106d38206be7ee5da260cb76a57c1779d. Existing main CI production build and Android check succeeded. No owner-specific branch found before this cycle.

Implemented: isolated server owner listing summary selector; exact authenticated account ID, active owner role, commercial tab allowlist, explicit output fields. Unclaimed Master Inventory is excluded; submission is not proof of legal ownership. Added 10 credential-free regression cases; the selector body passed the 10 cases in the isolated execution harness. Run committed tests with Node 22: `node --experimental-strip-types --test scripts/test-owner-listings.mjs`.

Audit: RoleDashboardScreen.getListingsForAccount matches owner/broker/source names as substrings. Server PATCH checks submittedById. Public projection removes submittedById; public inventory therefore cannot reconstruct a private owner workspace. PRs 99/105 already touch RoleDashboardScreen, MyListingsScreen, RoleEnquiriesScreen, server/app.ts and API/store integration. Do not wire this selector into shared routes until DEV 1 coordinates the release. No production changes, database writes, claims, paid integrations, or automation.

Next: verify PR CI and preview; coordinate owner-only no-store GET endpoint and client integration with DEV 1. Verify two-account isolation, approval states and owner claims separately; keep public inventory untouched.

## Cycle 02 — 2026-12-15

Recovered head 5de114783f929c2a26bf3582b9836dcc6ddeb202; main cb2d790. Exact-head GitHub web CI run 49562460496 passed typecheck and production build. Android workflow 49562460585 succeeded but APK build steps were skipped. Vercel deployment dpl_HwRMGTB5KfMP3vVXUW4wT6ZsaRj7 READY; no authenticated runtime certification.

Implemented isolated registerOwnerListingsRoute with GET /api/owner/listings, verified active owner principal only, account-ID scoped summaries, no-store and Vary: Authorization on every handler response, generic 503 on read failure. No user-provided identity accepted. Six new mock-handler regression tests plus original ten: Node 22.16.0, node --experimental-strip-types --test scripts/test-owner-listings*.mjs, 16 passed, zero failures. Original source/test blob hashes matched GitHub. New files locally tested; verify resulting blobs and new-head CI.

DEV 1 integration handoff (PR #117 registry): import registerOwnerListingsRoute from './ownerListingsRoute.js' and call registerOwnerListingsRoute(app, db) immediately after app.use('/api', attachPrincipal), before fallback. Shared app/auth/db/client/store files untouched to avoid conflicts with #105/#112/#113/#116. No route is reachable until central mounting; this is not an end-to-end or production release. Repository listProperties reads all rows before server-side scoping; DEV 1 and inventory segment should coordinate parameterized account-scoped repository query for efficiency and least privilege. No legal ownership or automatic claim inferred.

Next: verify new exact-head CI/preview, coordinate mounting and scoped database query with DEV 1, add synthetic HTTP integration tests and then owner dashboard wiring with DEV 2. No data changes, paid activation, merge or automation changes.

## Cycle 03 — 2026-12-15

Starting head 71fdc961a447b4535a321def3d901f88da4fe49a, main cb2d790. PR #107 draft/mergeable before edits; web CI 49576605811 passed lint and build, Android workflow 49576605721 succeeded (APK steps skipped). Vercel status failure: build-rate-limit; skip paid upgrade. PR #105 fdacec8 does not mount the owner route; PR #117 8b4e801 assigns shared server integration to DEV 1; #112 also edits db.ts/app.ts.

Implemented isolated createOwnerListingsRepository(safeQuery), with parameterized exact submittedById and commercial tab predicates. Route now requires listOwnerProperties(principal.id) and fails closed if absent; no fallback to listProperties. Existing server-side selector remains a second authorization/redaction check. Read-only SQL returns scoped row payloads internally; no private contacts in API summary. Submission is not legal ownership. No new claim flow or public policy change.

Node 22.16.0 local fixture tests: node --experimental-strip-types --test scripts/test-owner-listings*.mjs — 21 passed, zero failures (10 selector, 7 mocked handler, 4 query contract). No actual PostgreSQL execution or HTTP middleware integration; verify new-head CI and blob hashes. No DB writes or shared files changed.

Supersedes Cycle 02 mounting instructions: DEV 1 + inventory integrate createOwnerListingsRepository(safeQuery) into existing db.ts repository (safeQuery is closure-local); expose listOwnerProperties on TlcDataRepository, then registerOwnerListingsRoute(app, db) after attachPrincipal. Coordinate with #105/#112/#113. Validate synthetic PostgreSQL and authenticated HTTP two-account denial, then coordinate UI with DEV 2. No production merge, paid service, data mutation or automation changes.

## Cycle 04 — 2026-12-15

Starting head dbe9aceacea7acfac4404cb69abce0bfd980e55a, main cb2d790. PR #107 draft/mergeable; exact-head web CI 49585948419 passed lint/build, Android 49585948346 succeeded but APK steps skipped. Vercel build-rate-limit remains; no paid upgrade or deployment retry. PR #117 8b4e801 inspected; DEV 1 #105 fdacec8 and #121 2d021d4 do not mount owner route. Shared app/auth/db/dashboard paths remain reserved; no shared runtime edits.

Added eight independent HTTP regression tests using actual loopback HTTP requests and the unchanged selector, route and parameterized repository with synthetic session/SQL fixtures. Native Node transport used locally because Express was not installed and npm registry DNS was unavailable. Default test path uses real Express with the same synthetic principal middleware; added dedicated pull_request CI workflow (no scheduled jobs or existing workflow changes). Local command TLC_OWNER_HTTP_NATIVE_FIXTURE=1 node --experimental-strip-types --test scripts/test-owner-listings*.mjs on Node 22.16.0: 29 passed, zero failures, 8 new and 21 rerun. Existing six source/test blobs matched GitHub; new HTTP test local blob 810f6c14e05f152137d57b515eda1a5d0e6dc38e. Real Express CI, actual Supabase authentication/revocation, actual PostgreSQL and mounted runtime are not certified by local results.

Claim audit: main and inspected DEV 1 integration contain broker profile claim routes, not an owner-property claim endpoint. Existing non-admin property PATCH checks exact submittedById and preserves submitter identity, POST assigns the authenticated submitter and a generated ID. That is submission attribution, not proof of legal ownership. Admin POST can target existing IDs and upsert can replace payload; coordinate provenance preservation with DEV 1/03/06 before any claim mutation. RoleDashboardScreen on #105 still matches owner/broker/source name substrings; do not reuse that heuristic for access, claim eligibility or association. Identical names/phones and unclaimed/foreign synthetic rows are excluded by the isolated selector. No grants, claims or data writes made.

Proposed claim safety gate for next isolated cycle: distinct pending claim request, canonical existing property ID, verified active claimant account, privately reviewed documentary evidence, explicit authorized staff decision, reject ambiguous/conflicting active associations, compare-and-set version and atomic audit trail. Keep submission attribution separate from verified ownership; never automatically grant based on name, phone, duplicate listing or broker referral. Do not mount or enable until DEV 1/02/03/06 approve the shared persistence and authorization contract.

Next: verify exact-head regression CI (including real Express fixture), coordinate mounted route and parameterized repository with DEV 1, implement isolated claim decision/eligibility policy and synthetic race/conflict tests; no live writes, production merge, paid activation or automation changes.
