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
