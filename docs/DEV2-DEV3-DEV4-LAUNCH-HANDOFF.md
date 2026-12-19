# DEV 2–4 consolidated launch candidate — handoff to DEV 1

Base: main 59193c1028da61f10e9b400728aa3dd62166fb02 (DEV 4 PR 194, all 8 exact-head workflows successful).

## Recovered changes
- DEV 2: exact tested file blobs from PR 193 (service categories, aliases, schematic corridor/list toggle) and PR 195 (remove GIA mandate hero; retain normal directory and listing discovery). Verified that main's corresponding source blobs match both original bases. Do not merge superseded branches separately.
- DEV 3: PR 189 already merged. Site visit API now requires verified active authenticated user ID, scopes brokers' list/get/update to their own immutable creator identity, prohibits spoofed assignments; validates dates and times. CRM requires explicit user-entered date/time/location/contact, records activity only after confirmed server acceptance. PostgreSQL adapter uses parameterized owner-scoped queries; production no longer falls back to memory. Missing table or storage errors give 503.
- DEV 4: PR 183 and 194 merged; verified asking benchmarks, calculators, marketing draft panel, advisor safeguards and regression tests. PR 154 is review-only inventory extraction, not live Gemini activation.

## DEV 1 acceptance gates
1. Confirm consolidated exact-head CI passes (new test:dev-handoff runs in build), then merge this candidate only; preserve public inventory. Do not merge stale PR 193/195 separately.
2. Validate new additive site-visit migration in disposable Postgres with Supabase-equivalent roles, authorized pool role privileges, RLS, restart persistence, and competing broker sessions. Apply to authorized production schema only after validation; no automatic DDL. Do not expose table to anon/authenticated browser roles.
3. Brokerage ledger remains fail-closed: separately verify durable schema, runtime pool wiring and receipt concurrency before enabling. Do not pretend the current ledger is persistent.
4. DEV 2 Shorts remains unavailable until actual approved licensed media, durable tables and public-read configuration are verified; do not simulate clips or counters.
5. Verify project/property upload/edit, owner/broker/developer/sourcing-manager account boundaries, login before full details, authorized HE5-0 reconciliation, mobile and desktop smoke tests.
6. DEV 4: verify configured Gemini runtime using privacy-safe fixture or leave disabled; validate staff-only marketing copy and truthful benchmark/assistant outputs.
7. Deploy once through Render after verified acceptance, record exact live SHA and rollback candidate, verify public domain. No destructive inventory writes or paid services.

No production data, configuration or deployment is changed by this PR. External testing requires DEV 1's verified release clearance.
