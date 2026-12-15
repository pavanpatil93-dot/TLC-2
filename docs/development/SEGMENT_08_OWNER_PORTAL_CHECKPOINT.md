# Segment 08 — Owner Portal checkpoint (2026-12-15)

Base: cb2d790106d38206be7ee5da260cb76a57c1779d. Existing main CI production build and Android check succeeded. No owner-specific branch found before this cycle.

Implemented: isolated server owner listing summary selector; exact authenticated account ID, active owner role, commercial tab allowlist, explicit output fields. Unclaimed Master Inventory is excluded; submission is not proof of legal ownership. Added 10 credential-free regression cases; the selector body passed the 10 cases in the isolated execution harness. Run committed tests with Node 22: `node --experimental-strip-types --test scripts/test-owner-listings.mjs`.

Audit: RoleDashboardScreen.getListingsForAccount matches owner/broker/source names as substrings. Server PATCH checks submittedById. Public projection removes submittedById; public inventory therefore cannot reconstruct a private owner workspace. PRs 99/105 already touch RoleDashboardScreen, MyListingsScreen, RoleEnquiriesScreen, server/app.ts and API/store integration. Do not wire this selector into shared routes until DEV 1 coordinates the release. No production changes, database writes, claims, paid integrations, or automation.

Next: verify PR CI and preview; coordinate owner-only no-store GET endpoint and client integration with DEV 1. Verify two-account isolation, approval states and owner claims separately; keep public inventory untouched.
