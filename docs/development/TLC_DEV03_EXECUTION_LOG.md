# TLC DEV03 Execution Log

## Run: `TLC-DEV03-P003` (2026-12-23 IST)

- **Baseline `main` SHA:** `cc36996` (latest GitHub `main`, post PR `#212`, `#220`, `#222`, `#224`–`#228`, and project governance updates)
- **Branch:** `dev03/tlc-dev03-p003-20261223` (isolated DEV03 worktree; supersedes stale `PR #214` on `dev03/tlc-dev03-p002-20261220` whose core items landed via `PR #212` + `TLC-BETA-008/009`)
- **Previous DEV03 Records:** `19db686` (`PR #212` / `TLC-DEV03-P001`), `50d5dc9` (`PR #214` / `TLC-DEV03-P002`, held due to `main` overlap/rebase drift)

### Completed Work
1. **Broker Beta Quota & Sourcing Intake Wiring (P0):**
   - Typed and propagated server-authoritative `quota` (`activeCount`, `freeLimit`, `remaining`, `allowed`, `paidSlotsEnabled`) from `GET /api/properties/mine` through `tlcApi.getMyPropertySummaries()` (`src/lib/apiClient.ts`) and `ownListingQuota` (`src/store/useTlcStore.ts`, cleared on sign-out/account switch).
   - Updated `src/screens/MyListingsScreen.tsx` to display the server-authoritative broker quota (with local fallback when offline) and added the Broker Free Quota status strip + `BetaIntakeAndFeedbackPanel` (`showQuickActions={false}` to preserve the single `Post Property` CTA) on the Broker Dashboard in `src/screens/RoleDashboardScreen.tsx`.
2. **Developer Portal Project Claim Selector Fix (P2):**
   - Replaced the `projects.slice(0, 50)` truncation in `src/screens/RoleDashboardScreen.tsx` (`Project Claim & Correction Requests`) with a searchable, alphabetically sorted selector across all commercial projects (`414+`).
3. **Transactions & Brokerage Ledger Pipeline (`DealPipelineScreen.tsx`, P1):**
   - Added `'Closed Won'` and `'Closed Lost'` to `CrmDealStage` (`src/types/tlc.ts`) and `src/screens/DealPipelineScreen.tsx` (stage filter, stage selector, and dedicated `"Closed Deal Outcomes"` section so closed deals never disappear from the board).
   - Locked `"Record brokerage receipt"` on `'Closed Lost'` deals in the UI (matching server `400` guard), added explicit inline validation messages in `handleCreateDeal`, and surfaced `TLC Net Retained` and the 7-working-day settlement gate in the LOI / Deal Sheet modal.
4. **Client CRM, Site Visits & WhatsApp Communication Hub (`CrmWorkspaceScreen.tsx`, P1):**
   - Decoupled `Schedule Site Visit` and `WhatsApp Visit Template` actions from `matchedForSelected.length > 0` so visits and confirmations work for every lead.
   - Added `'Rescheduled'` (inline IST date/time reschedule editor) and `'No Show'` status transitions alongside `Confirmed`, `Completed`, and `Cancelled`, plus `503` storage error surfacing on `listSiteVisits()`.
   - Wired `GET /api/crm/communications?leadId=...` history display, `POST /api/crm/communications` persistence on manual `WhatsApp` activity logs, and active site-visit details in the `WhatsApp Visit Template` (redacted via `redactWhatsAppShareText` preserving `+91 9766880099`).
5. **Regression Coverage:**
   - Added `tests/dev3-p003-closure.test.ts` (4 tests covering configurable broker quota, `Closed Won` / `Closed Lost` split & receipt lock, 6-status site visit reschedule/no-show & WhatsApp follow-up persistence, and UI wiring contracts).

### Verification Results (Run After Final Edit)
- `npm run build` (includes `test:auth` 28/28, `test:projects` 63/63, `test:ai` 25/25, `test:dev-handoff` 9/9, `tsc --noEmit`, `vite build`): **PASS** (125/125 tests + typecheck + production bundle).
- DEV03 suite (`tests/dev3-*.test.ts` including `tests/dev3-p003-closure.test.ts`): **38/38 PASS**.
- RBAC, CRM, Developer, and Inventory Publication suites (`personal-staff-access`, `crm-*`, `developer-*`, `inventory-publication`, `auth-liveness-exact-source`): **186/186 PASS**.
- Real PostgreSQL fixture tests (`tests/dev1-brokerage-postgres.test.ts`, `tests/dev1-site-visits-postgres.test.ts`, `tests/dev5-postgres-e2e-acceptance.test.ts`, `tests/dev3-neon-real-pg.test.ts`): **Skipped / unavailable locally** (`Synthetic inventory fixture disabled` / `TEST_DATABASE_URL` not set; verified in GitHub Actions PostgreSQL workflows).

### Pending Work & Exact Blockers
- **B01 (Live Database Migrations):** Additive SQL migrations in `supabase/migrations/` (including reconciling duplicate `20261219093000_crm_brokerage_ledger.sql` vs `20261219100000_crm_brokerage_ledger.sql` — both currently referenced by CI tests) require `TLC_DATABASE_POOLER_URL` and DEV 1 / DEV 5 operator execution against live Supabase `cphnghmxnylcmpusmnvl`.
- **B02 (Live Production Acceptance & Mobile Browser CI):** Authenticated end-to-end verification on `https://www.theleasingcompany.in` (including SMS OTP / Google OAuth providers and Render live DB persistence) and Playwright mobile browser acceptance suites run in GitHub Actions / unrestricted operator environment.
- **B03 (Held PR #214 & PR #221 Coordination):** Open `PR #214` (`dev03/tlc-dev03-p002-20261220`) is superseded by merged `PR #212`, `TLC-BETA-008/009`, and this `TLC-DEV03-P003` PR (`dev03/tlc-dev03-p003-20261223`). Open `PR #221` (`development/tlc-auth-001`) modifies auth/roles and remains independent.

---

## Run: `TLC-DEV03-P002` (2026-12-20 IST)

- **Baseline `main` SHA:** `b4295a6` (reconciled with PR `#209`, PR `#210` `6c4427a`, and PR `#211` `65d895e`)
- **Branch:** `dev03/tlc-dev03-p002-20261220`
- **Previous DEV03 Record:** `805419e` (`TLC-DEV03-P001` — bulk portals, auth profile/notifications, CRM site-visits & persistent WhatsApp comm log) and `6c4427a` (`PR #210` — ledger 503 error code test alignment)

### Completed Work
1. **Brokerage Ledger RBAC, Error Contract & PG Concurrency Hardening:** Restored mandatory `userId` check, preserved `503`/`409`, overpayment guard, and schema regex alignment.
2. **10-Active-Free-Listing Broker Limit:** Added `server/brokerQuota.ts` and `403 BROKER_FREE_LISTING_LIMIT_REACHED`.
3. **50:50 Joint-Deal Split & Settlement Gating:** Implemented exact paise split math and UI split selectors.
4. **WhatsApp Share Redaction & `+91 9766880099` Enforcement:** Added sanitization and `Share Initiated` logging.
5. **Regression Coverage:** Added `tests/dev3-p002-blueprint-closure.test.ts` (later consolidated on `main` via `PR #212` + `TLC-BETA-008/009`).
