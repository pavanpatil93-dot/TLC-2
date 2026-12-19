# TLC Master Handover (`DEV 5` Unified Continuity)

**Repository:** `https://github.com/pavanpatil93-dot/TLC-2`  
**Live Production:** `https://www.theleasingcompany.in` (Render, auto-deployed from `main`)  
**Previous Verified Production Baseline:** `59193c1` -> `bcc5456`  
**Active Consolidation Branch:** `dev5/cycle01-unified-release-20261219` (incorporating PR `#196` `release/dev2-3-4-handoff-20261219`)  
**Authorized Inventory Source:** Master Sheet `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` (`HE5-0`)  
**Authorized Database:** Supabase PostgreSQL (`cphnghmxnylcmpusmnvl`, session-pooler port `5432`)  
**Official TLC WhatsApp:** `+91 9766880099` (`919766880099`)  

---

## 1. Consolidated DEV 1–5 History & Merged Pull Requests

- **DEV 1 (Core Infrastructure, Cleanup, Operational & Governance):**
  - PR `#173`, `#175`, `#178`, `#179`, `#180`, `#184`–`#188`, `#191`, `#192`: Focus-ring alignment (`#E96932`), `ResponsiveDataList`, `PropertyDetailDrawer`, `ProjectDetailPage`, `SuperAdminPocDirectory`, `SuperAdminReconciliationCard`, `EnquiryFollowUpPanel`, `createOperationalDashboardRouter`, `SuperAdminProjectCleanup`, `server/projectCleanup.ts`, `server/projectCleanupRoute.ts`.
- **DEV 2 (Public Website, Flex, Services, Shorts UI, Map Discovery):**
  - PR `#181` & `#149`: `FlexCoworkingScreen.tsx`, `CommercialServicesScreen.tsx`, `GeographicDiscovery.tsx`, GUEST mobile bottom nav (`Home`, `Explore`, `Projects`, `Saved`, `Account`), `tlcShortsPostgresAdapter.mjs`, `tlcShortsPublicHost.mjs`.
- **DEV 3 (Portals, CRM, Transactions, Site Visits):**
  - PR `#182`, `#189`, `#196`: `server/brokerageLedgerPostgres.ts`, `server/brokerageLedgerRoute.ts`, `server/siteVisitsPostgres.ts`, `server/siteVisitsRoute.ts`, `DealPipelineScreen.tsx`, `CrmWorkspaceScreen.tsx`, `MyListingsScreen.tsx`.
- **DEV 4 (AI, Market Intelligence, Calculators):**
  - PR `#183` + `59193c1`: `server/ai/*` (9 endpoints, free-tier Gemini), `CommercialCalculatorsPanel.tsx`, `TlcMarketingGeneratorPanel.tsx`, `PuneIntelligenceScreen.tsx`, `server/aiInventoryDraft.ts`, `server/projectEnquiryRouting.ts`.
- **DEV 5 Cycle 1 (Unified PostgreSQL Persistence, Governance, Shorts, CRM & AI Wiring):**
  - **Priority 1 (Project Governance & Audit):** Created `server/projectCleanupPostgres.ts` (`getProjectForCleanup`, transactional `saveProjectGovernance`, `listProjectGovernanceAudit`, fail-closed `503 GOVERNANCE_MIGRATION_REQUIRED`). Updated `server/projectCleanupRoute.ts`, `server/db.ts`, `server/publicDirectory.ts`, `server/enquiryOperations.ts`, `server/app.ts`, `SuperAdminProjectCleanup.tsx`, and `ProjectDirectoryScreen.tsx` (re-enabled Archive Preview, per-row Archive/Protected/Restore/Verify actions, collapsible Audit History, and public visibility enforcement).
  - **Priority 2 (TLC Shorts PostgreSQL Pool & Persistence):** Created `supabase/migrations/20261219100000_tlc_shorts_persistence.sql`, `server/tlcShortsPostgresService.ts`, and `src/screens/ShortsScreen.tsx`. Connected `publicShorts` in `server/db.ts`, updated `server/tlcShortsPublicHost.mjs`, and mounted `/api/public/shorts/status`, `/api/public/shorts/:shortId/:action`, `/api/shorts/submissions`, `/api/admin/shorts`, and `/api/admin/shorts/moderate` in `server/app.ts`.
  - **Priority 3 & AI Wiring (CRM Site Visits, Brokerage Ledger, AI Assistant):** Wired `pgPool` from `server/runtime.ts` into `createTlcApiApp` and `crmPgPool = db.getRawPool?.() ?? deps.pgPool` in `server/app.ts` (resolving `503 LEDGER_DB_REQUIRED`). Added row-level `FOR UPDATE` locking + duplicate receipt (`23505`) & overpayment checks in `server/brokerageLedgerPostgres.ts`. Mounted `createAiRouter` at `/api/ai/assistant`.

---

## 2. Database & Migration Status (Fail-Closed Safe)

All 4 additive SQL migrations are **RLS-hardened** (`ENABLE ROW LEVEL SECURITY` + `REVOKE ALL` from `PUBLIC, anon, authenticated`) and **validated on disposable PostgreSQL 16** (`postgres:16-alpine`). All new server endpoints **fail closed (`503`)** without automatic DDL until applied to live Supabase `cphnghmxnylcmpusmnvl`:

1. `supabase/migrations/20261218220500_project_governance_audit.sql` — `tlc_projects` governance columns + `project_governance_audit` table.
2. `supabase/migrations/20261219090000_crm_site_visits.sql` — `tlc_crm_site_visits` + `tlc_crm_site_visit_audit`.
3. `supabase/migrations/20261219093000_crm_brokerage_ledger.sql` — `tlc_crm_deals`, `tlc_crm_deal_receipts`, `tlc_crm_deal_audit`.
4. `supabase/migrations/20261219100000_tlc_shorts_persistence.sql` — `tlc_shorts_p1_video`, `tlc_shorts_p1_evidence`, `tlc_shorts_p1_audit`, `tlc_shorts_p3_visit`, `tlc_shorts_p3_visit_audit`, `tlc_shorts_p5_library`.

---

## 3. All 22 Development Segments Status

| # | Segment | Completion | Status & Notes |
|---|---------|-----------|----------------|
| 1 | Core Platform, Auth & RBAC | 95% | Mandatory login, active-staff RBAC, fail-closed `401`/`403` verified. |
| 2 | Master Sheet `HE5-0` Sync & Reconciliation | 95% | Read-only `HE5-0` sync (`414` projects), reconciliation status card live. |
| 3 | Public Commercial Property Discovery | 95% | `138` verified properties live on `/api/properties/public`, confidential redaction active. |
| 4 | Public Project Directory & Detail Pages | 95% | `414` projects live, governance overlay + sold-out TLC routing wired. |
| 5 | Project Governance, Cleanup & Audit | 90% | Backend + UI + audit history complete; pending live Supabase migration #1. |
| 6 | Broker & Owner Registration & Portals | 90% | `MyListingsScreen`, private summaries, edit requests, mandatory login active. |
| 7 | Property Posting & Photo Uploads | 90% | `PropertyUploadScreen`, central media approval, photo-property binding active. |
| 8 | Mandatory Login & Privacy Projection | 100% | `/api/public/properties/:code` enforces `401`; private prices/contacts redacted. |
| 9 | WhatsApp Sharing (`+91 9766880099`) | 95% | `WhatsAppShareModal`, OG metadata, private-price redaction verified. |
| 10 | Flex & Coworking Discovery | 90% | `FlexCoworkingScreen` live. |
| 11 | Commercial Services | 90% | `CommercialServicesScreen` live. |
| 12 | Geographic & Map Discovery | 85% | `GeographicDiscovery` locality aliases & safe empty-coordinate handling. |
| 13 | TLC Shorts (Backend & PG Persistence) | 85% | `tlcShortsPostgresService.ts` + `ShortsScreen.tsx` wired; pending live migration #4. |
| 14 | CRM Enquiries & Follow-ups | 90% | `EnquiryFollowUpPanel` (`Asia/Kolkata` + `requestId`), privacy filters active. |
| 15 | CRM Site Visits | 90% | `siteVisitsPostgres.ts` + `CrmWorkspaceScreen.tsx` wired; pending live migration #2. |
| 16 | CRM Brokerage Ledger & Deals | 90% | `brokerageLedgerPostgres.ts` + `DealPipelineScreen.tsx` wired; pending live migration #3. |
| 17 | Operational Dashboard & POC Directory | 95% | `/api/admin/operational-dashboard` & `/api/admin/project-contacts` live. |
| 18 | AI Assistant & Intake (Free-Tier Gemini) | 85% | `/api/ai/assistant` mounted behind staff RBAC; free-tier only. |
| 19 | Pune Market Intelligence & Calculators | 90% | `PuneIntelligenceScreen` & `CommercialCalculatorsPanel` live. |
| 20 | Marketing Generator | 85% | `TlcMarketingGeneratorPanel` live. |
| 21 | Mobile-First UX & Navigation | 95% | Bottom nav, `90dvh` drawers, focus rings (`#E96932`) verified. |
| 22 | CI/CD, Render Deployment & Regression | 95% | `npm run build`, `tsc --noEmit`, PG16 Shorts & E2E suites automated. |

---

## 4. Exact Next Priorities & Blockers

- **Remaining Blockers:**
  1. Apply the 4 validated SQL migrations to live Supabase (`cphnghmxnylcmpusmnvl`) using `TLC_DATABASE_POOLER_URL` (not present in VM env).
  2. Run authenticated staff acceptance on live `https://www.theleasingcompany.in` once migrations are applied.
- **Mobile Continuity Instructions:**
  - Operate through **DEV 5** in this conversation or a new Antigravity session pointing to `pavanpatil93-dot/TLC-2` (`main`).
  - Provide `TLC_DATABASE_POOLER_URL` via the secure credential prompt when ready for DEV 5 to apply the 4 migrations and run live DB acceptance.
