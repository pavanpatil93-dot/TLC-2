# TLC DEV03 Execution Log

## Run: `TLC-DEV03-P002` (2026-12-20 IST)

- **Baseline `main` SHA:** `b4295a6` (reconciled with PR `#209`, PR `#210` `6c4427a`, and PR `#211` `65d895e`)
- **Branch:** `dev03/tlc-dev03-p002-20261220`
- **Previous DEV03 Record:** `805419e` (`TLC-DEV03-P001` — bulk portals, auth profile/notifications, CRM site-visits & persistent WhatsApp comm log) and `6c4427a` (`PR #210` — ledger 503 error code test alignment)

### Completed Work
1. **Brokerage Ledger RBAC, Error Contract & PG Concurrency Hardening:**
   - Restored mandatory non-empty `userId` check in `canManageBrokerageLedger` (`server/brokerageLedgerRoute.ts`).
   - Preserved `503 LEDGER_STORAGE_UNAVAILABLE` (aligned with PR `#210`) and `409 LEDGER_CONFLICT` (`23505`) sanitization (`server/brokerageLedgerRoute.ts`).
   - Added incoming-payment + DB-sum overpayment enforcement (`OVERPAYMENT_NOT_ALLOWED`) and safe `refreshedDealRes` handling in `server/brokerageLedgerPostgres.ts`.
   - Aligned `tests/dev3-cycle04-integration.test.ts` schema regex with `public.tlc_crm_*`.
2. **10-Active-Free-Listing Broker Limit (Blueprint V1.0 Section 1 & `DEV1_4_EXECUTION_PACKAGES.md`):**
   - Added `server/brokerQuota.ts` (`DEFAULT_BROKER_FREE_LISTING_LIMIT = 10`, configurable via `TLC_BROKER_FREE_LISTING_LIMIT`; excludes Drafts, Archived, Sold, Leased, Not Available, and Withdrawn listings).
   - Enforced `403 BROKER_FREE_LISTING_LIMIT_REACHED` on `POST /api/properties` (single and paired listings) and `PATCH /api/properties/:id` (reactivation/draft promotion) in `server/app.ts`; exposed `quota` on `GET /api/properties/mine` for Brokers.
   - Updated `src/lib/apiClient.ts`, `src/screens/RoleDashboardScreen.tsx`, and `src/screens/MyListingsScreen.tsx` to show accurate broker active quota (`X / 10`).
3. **50:50 Joint-Deal Split Arithmetic & Settlement Gating (Blueprint V1.0 Q037):**
   - Implemented `calculateJointBrokerSplit` (integer paise math) in `src/utils/brokerageLedger.ts` and `JointDealSplitSummary` in `src/types/tlc.ts`: net after approved expenses, 50:50 TLC/co-broker split, 20% external referral of TLC share, zeroed on `Closed Lost`, settlement eligible only after full collection and `Commission Collected` / `Closed Won`.
   - Wired `isJointDeal`, `coBrokerId`, `coBrokerName`, `approvedExpenses`, `hasExternalReferral`, and `commissionSplit` into `server/brokerageLedgerRoute.ts`, `server/brokerageLedgerPostgres.ts` (audit-backed hydration compatible with `20261219100000_crm_brokerage_ledger.sql`), and `src/screens/DealPipelineScreen.tsx`.
4. **WhatsApp Share Redaction & `+91 9766880099` Enforcement (`DEV1_4_EXECUTION_PACKAGES.md`):**
   - Added `sanitizeWhatsAppShareText` in `src/utils/whatsapp.ts` to strip confidential owner/broker/POC contacts, unit numbers, private prices, internal remarks, and non-TLC phone numbers while preserving `+91 9766880099`.
   - Enforced sanitization on copy/send in `src/components/WhatsAppShareModal.tsx` and logged `Share Initiated` events to `/api/crm/communications` for authenticated brokers/staff.
5. **Regression Coverage:**
   - Added `tests/dev3-p002-blueprint-closure.test.ts`.

### Pending Work & Exact Blockers
- **B01 (Live Database Migrations):** Supabase migrations (`20261218220500` through `20261219121000`) require `TLC_DATABASE_POOLER_URL` (absent in local environment) to be applied by DEV 5 / authorized operator.
- **B02 (Live Production Acceptance):** Authenticated end-to-end verification on `https://www.theleasingcompany.in` (including MFA/OTP provider verification and Render live DB persistence) remains gated until PR merge and migration execution.
- **B03 (Unrelated DEV1 Pre-Existing Test):** `tests/database-publication.test.ts` has 3 pre-existing failures on `origin/main` (`222ce99`) regarding `TLC_DATABASE_PROPERTY_AUTHORITY` (owned by DEV1; left untouched).
