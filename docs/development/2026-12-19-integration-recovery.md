# TLC release conflict reconciliation — 19 December 2026

Base: GitHub main `13e1bfde096c2a2e719540c69708bad8d961b104`. Local recovery used the DEV3 bundle's historical `a869b3a` tree plus all 80 changed files from GitHub's compare; transferred blobs matched their remote SHA. No production records or service configuration changed.

## Release PR disposition

- #139, #140, #142, #143, #144, #147: already consolidated in `95ac29e` via #150; current source contains the acceptance tests and subsequent corrections.
- #141, #145, #146, #148: integrated in `7fb384d` via #150; preserve the later authorized role and mobile changes.
- #172 and #173: integrated by #174 (`7b0f68e`), including bulk selection/cancellation, draft queues, quick-edit safety, responsive data lists and card geometry.
- #193: all ten patch hunks in four files match the current main source. No duplicate reapplication.
- #149: the old all-in-one host would conflict with the explicitly enabled Postgres public reader already in main. Recovered status, validated read-only playback and association transport, stable mounted feed, CSS and deep-link history against that host. Kept Reels discoverable with an explicit unavailable state; no new moderation writes, no fake feed, no implicit provider consent, and no publication bypass.

## Regressions and remaining gates

- Full runnable suites found a legacy media projection leak: only an approved, explicitly tower-scoped project record with no unit link may carry a tower label in the public project directory; public individual property media no longer exposes tower labels. Added regressions retaining approved media and protecting private legacy labels.
- Local expanded regression run: 971 passing, 6 requiring a disposable PostgreSQL service. TypeScript and Vite build pass. The independent real PostgreSQL site-visits test also requires a fixture; added it to existing disposable inventory CI, not production. New mounted Shorts browser test uses controlled synthetic responses; local Chromium binary was absent, so Chromium/WebKit acceptance remains a CI gate.
- Do not merge this candidate until exact-head CI is green. Original duplicate PR branches remain intact for traceability; after release acceptance mark them superseded instead of blindly resolving conflicts with a stale branch.
- Production Shorts requires separately approved storage, fresh authoritative rights/entity evidence and enabled configuration. Project governance persistence and authenticated staff acceptance remain separate release work. No migration, production data write, or paid service was initiated by this cycle.
