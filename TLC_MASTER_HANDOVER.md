# TLC Master Handover (`main` @ `59193c1`)

**Repository:** `https://github.com/pavanpatil93-dot/TLC-2`  
**Live Production:** `https://www.theleasingcompany.in` (Render)  
**Verified Production Baseline:** `59193c1`  
**Authorized Inventory Source:** Master Sheet `HE5-0`  
**Authorized Database:** Supabase PostgreSQL  

---

## 1. Consolidated DEV 1–4 History & Merged Pull Requests

- **DEV 1 (Core Infrastructure, Cleanup, Operational & Governance):**
  - PR `#173`: Focus-ring alignment (`#E96932`), `ResponsiveDataList.tsx`, `BrandedMediaPlaceholder.tsx`, `CardMedia.tsx`, `CardActionFooter.tsx`, `PropertyCard.tsx` & `ProjectCard.tsx` equal-height `16:9` alignment, `ExploreScreen.tsx` active filter chips, `RoleDashboardScreen.tsx` & `DashboardScreen.tsx` mobile cards.
  - PR `#175`: `PropertyDetailDrawer.tsx` (`90dvh` mobile bottom sheet / `560px` desktop drawer), `ProjectDetailPage.tsx` (`developerStockStatus === 'Sold Out'` TLC enquiry routing), `ProjectDirectoryScreen.tsx` (10-field completeness indicator), `SuperAdminPocDirectory.tsx` (`GET /api/admin/project-contacts` with `offset`/`limit`), `SuperAdminReconciliationCard.tsx` (`GET /api/admin/inventory/reconciliation-status`), `EnquiryFollowUpPanel.tsx` (`ADMIN`/`SUPER_ADMIN` + `Asia/Kolkata` + `requestId`).
  - PR `#178` & `#179`: Mounted `createOperationalDashboardRouter` (`/api/admin/operational-dashboard`) in `server/runtime.ts` before `/api` 404 catch-all.
  - PR `#180`, `#184`, `#185`, `#187`, `#191`, `#192`: `SuperAdminProjectCleanup.tsx`, `server/projectCleanup.ts`, `server/projectCleanupRoute.ts`, `supabase/migrations/20261218220500_project_governance_audit.sql` (targeting `tlc_projects`). Note: `saveProjectGovernance` fails closed until the migration is applied.
  - PR `#186` & `#188`: Mounted `GET /api/public/shorts`, strict `Commercial` division filter in `operationalSourceReader`, `src/utils/rateValidation.ts` (`isSuspiciousBuiltUpRate`).
- **DEV 2 (Public Website, Flex, Services, Shorts UI, Map Discovery):**
  - PR `#181`: `FlexCoworkingScreen.tsx`, `CommercialServicesScreen.tsx`, `GeographicDiscovery.tsx`, restored GUEST mobile bottom navigation (`Home`, `Explore`, `Projects`, `Saved`, `Account`).
- **DEV 3 (Portals, CRM, Transactions, Site Visits):**
  - PR `#182` & `#189`: `server/brokerageLedgerPostgres.ts`, `server/brokerageLedgerRoute.ts`, `server/siteVisitsRoute.ts` (`/api/crm/site-visits`), `DealPipelineScreen.tsx`, `CrmWorkspaceScreen.tsx`, `MyListingsScreen.tsx` (`Request edit` link).
- **DEV 4 (AI, Market Intelligence, Calculators):**
  - PR `#183` + `59193c1`: `server/ai/*` (9 endpoints, free-tier Gemini), `CommercialCalculatorsPanel.tsx`, `TlcMarketingGeneratorPanel.tsx`, `PuneIntelligenceScreen.tsx`, `server/aiInventoryDraft.ts`, `server/projectEnquiryRouting.ts`, `src/utils/advisorInventory.ts`.

---

## 2. 22-Segment Status

- **Live & Accepted on Render (100%):** `01` Core Website & UI/UX, `02` Authentication & Security, `05` Search & Discovery, `06` Super Admin & Operations, `12` Mobile App & PWA, `14` TLC Flex Coworking, `19` Map-Based Intelligence, `20` Commercial Services Marketplace.
- **Merged on `main` @ `59193c1` (75% — ready for live staff acceptance):** `03` Property Inventory & Posting, `04` Commercial Project Management, `07` Broker Partner Network, `08` Owner Portal, `09` CRM & Lead Management, `10` Developer Portal, `11` Marketing/SEO/Gemini AI, `13` TLC Shorts & Reels (UI live; Postgres pool adapter pending), `15` Market Intelligence, `16` WhatsApp & Communication, `17` Deal & Transaction Management, `18` Commercial Calculators, `21` AI Commercial Property Advisor, `22` Data Quality & Reliability.

---

## 3. Database Migration Requirements (For ChatGPT / Supabase)

1. **`supabase/migrations/20261218220500_project_governance_audit.sql`:**
   - Adds `publication_state`, `archive_reason`, `provenance` to `tlc_projects` and creates `project_governance_audit`.
   - **Rollback:** `DROP TABLE IF EXISTS project_governance_audit; ALTER TABLE IF EXISTS tlc_projects DROP COLUMN IF EXISTS provenance, DROP COLUMN IF EXISTS archive_reason, DROP COLUMN IF EXISTS publication_state;`
   - **Note:** `saveProjectGovernance` in `server/runtime.ts` intentionally throws an unavailable error until this migration is applied and wired.

---

## 4. Remaining Development Priorities for DEV 5

1. Apply `20261218220500_project_governance_audit.sql` on Supabase and wire `saveProjectGovernance` in `server/runtime.ts` to persist to `tlc_projects` + `project_governance_audit`, then re-enable `Archive Preview` in `SuperAdminProjectCleanup.tsx`.
2. Wire `tlcShortsPostgresAdapter.mjs` to the Supabase Postgres pool for `GET /api/public/shorts` (replacing the empty-feed fallback).
3. Run live authenticated staff-session acceptance for CRM Site Visits (`/api/crm/site-visits`), Follow-ups (`/api/admin/enquiries/:id/follow-ups`), and Brokerage Ledger.
