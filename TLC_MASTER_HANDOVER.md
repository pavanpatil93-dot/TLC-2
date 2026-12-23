# TLC Master Handover (`DEV 5` Unified Continuity)

**Repository:** `https://github.com/pavanpatil93-dot/TLC-2`  
**Live Production:** `https://www.theleasingcompany.in` (Render, auto-deployed from `main`)  
**Previous Verified Production Baseline:** `59193c1` -> `bcc5456` -> `b4295a6` -> `5d3f7d2` -> `16f2f8e`  
**Active Integration Branch:** `main` @ `7dfed58` (`PR #273` + `PR #231` merged); consolidated candidate `dev5/master-integration-20261224` (integrating `PR #274`, `DEV1-P006`, `PR #230`, `PR #272`)  
**Authorized Inventory Source:** Master Sheet `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` (`HE5-0`)  
**Authorized Database:** Supabase PostgreSQL (`cphnghmxnylcmpusmnvl`, session-pooler port `5432`)  
**Official TLC WhatsApp:** `+91 9766880099` (`919766880099`)  

---

## 1. Consolidated DEV 1–5 History & Merged Pull Requests

- **DEV 1 (Core Infrastructure, Cleanup, Operational & Governance):**
  - PR `#173`, `#175`, `#178`, `#179`, `#180`, `#184`–`#188`, `#191`, `#192`: Focus-ring alignment (`#E96932`), `ResponsiveDataList`, `PropertyDetailDrawer`, `ProjectDetailPage`, `SuperAdminPocDirectory`, `SuperAdminReconciliationCard`, `EnquiryFollowUpPanel`, `createOperationalDashboardRouter`, `SuperAdminProjectCleanup`, `server/projectCleanup.ts`, `server/projectCleanupRoute.ts`.
  - PR `#205` (`antigravity/dev1-beta-data-integration`) & PR `#211` (`b4295a6`, `TLC-DEV01-P001`): Opt-in database project directory authority + 12-category commercial subtype validation in `PropertyUploadScreen.tsx`.
- **DEV 2 (Public Website, Flex, Services, Shorts UI, Map Discovery):**
  - PR `#181`, `#149`, `#206` (`73da6a9`): `FlexCoworkingScreen.tsx`, `CommercialServicesScreen.tsx`, `GeographicDiscovery.tsx`, GUEST mobile bottom nav (`Home`, `Explore`, `Projects`, `Saved`, `Account`), narrow mobile header, recorded-coordinate discovery, Shorts session controls, `tlcShortsPostgresAdapter.mjs`, `tlcShortsPublicHost.mjs`.
- **DEV 3 (Portals, CRM, Transactions, Site Visits):**
  - PR `#182`, `#189`, `#196`, `#207` (`b08d445`), `#210` (`8432c1f`): `server/brokerageLedgerPostgres.ts`, `server/brokerageLedgerRoute.ts`, `server/siteVisitsPostgres.ts`, `server/siteVisitsRoute.ts`, `DealPipelineScreen.tsx`, `CrmWorkspaceScreen.tsx`, `MyListingsScreen.tsx`, beta broker intake, developer portal, and brokerage ledger `503` error code alignment.
  - **PR `#212` (`19db686`, `TLC-DEV03-P001`, merged Dec 19, 2026):** Added `BROKER_FREE_ACTIVE_LISTING_LIMIT` (10), `evaluateBrokerFreeListingLimit`, exact integer-paise `calculateJointDealSplit` (50:50 net split, 20% external referral on TLC share, 18% GST, 7-working-day settlement), persisted/returned receipt `side` in `tlc_crm_deal_receipts` (fixing `dev1-brokerage-postgres.test.ts` and passing `Inventory Publication Regression`!), added `redactWhatsAppShareText` (`+91 9766880099` preserved, contacts/emails/unit numbers stripped), `Split` selector in `DealPipelineScreen.tsx`, and non-blocking quota indicator in `MyListingsScreen.tsx`.
- **DEV 4 (AI, Market Intelligence, Calculators & SEO):**
  - PR `#183` + `59193c1`: `server/ai/*` (9 endpoints, free-tier Gemini), `CommercialCalculatorsPanel.tsx`, `TlcMarketingGeneratorPanel.tsx`, `PuneIntelligenceScreen.tsx`, `server/aiInventoryDraft.ts`, `server/projectEnquiryRouting.ts`.
  - **PR `#213` (`3fdcfe5`, `TLC-DEV04-P001`, merged Dec 19, 2026):** Enforced fail-closed `503 API_KEY_MISSING` and `400 INVALID_MODEL` across all `POST /api/ai/assistant/*` routes (`GET /status` stays safe), polished Lease vs Purchase & Occupancy Cost calculators with contextual inputs & breakdowns (`min-h-11` targets), updated `TlcMarketingGeneratorPanel.tsx` & `PuneIntelligenceScreen.tsx` dark-mode/focus-ring/empty states, excluded non-public/archived/pending projects from `server/og.ts` and `server/searchPages.ts`, and added `noindex` for private/unknown routes.
- **DEV 5 Cycles 1–3 (Unified Consolidation, Blueprint V1.0, CI Verification & Handover):**
  - PR `#208` (`49eda97`): Consolidated PR `#196`, PG persistence for governance/shorts/CRM, `createAiRouter` mounted at `/api/ai/assistant`.
  - PR `#209` (`222ce99`): Integrated PR `#207`, saved `docs/development/TLC_MASTER_BLUEPRINT_V1.md` and `docs/development/DEV1_4_EXECUTION_PACKAGES.md`.
  - **Cycle 3 (Dec 19, 2026 — scheduled Master Integrator run):** Merged verified PR `#212` (`19db686`) and PR `#213` (`3fdcfe5`) cleanly (zero file overlap). Caught & fixed `/shorts` omission from `isIndexablePublicShell` in `server/og.ts` (with regression assertion in `tests/gia-backend.test.ts`). **Held PR `#214` (`dev03/tlc-dev03-p002-20261220`) open** (subsequently superseded by `#231`).
  - **Cycle 4–5 (Dec 23–24, 2026 — `TLC-DEV05-INT-20261223T1652Z` & `TLC-DEV05-INT-20261223T1930Z`):** `PR #229` (`b269a01`), `PR #234` (`5d3f7d2`), `PR #273` (`16f2f8e` — `T-001` project privacy, 12-cat backend gates, RBAC hardening, duplicate migration cleanup), and `PR #231` (`7dfed58` — Broker Connect + RLS, 10-listing quota UI, Deal outcomes, Site visits, WhatsApp comm-log) merged to `main`. Integrated `PR #274` (`aa743ce` — `#263` developer isolation, 11/11 CI green & `MERGEABLE`), `DEV1-P006` (`6226930`), `PR #230` (`b5f1a89`), and `PR #272` (`8094b43`) onto `dev5/master-integration-20261224` (`435/435` local tests PASS).

---

## 2. Database & Migration Status (Fail-Closed Safe)

All additive SQL migrations in `supabase/migrations/` remain **unexecuted against live Supabase `cphnghmxnylcmpusmnvl`** by this automation (preserving production data; no destructive DDL run). Duplicate `20261219100000_crm_brokerage_ledger.sql` was removed in `PR #273` (`16f2f8e`); all 14 migrations now have unique timestamp prefixes:

1. `20261218060000_private_project_contacts.sql`
2. `20261218063500_sourcing_requests.sql`
3. `20261218220500_project_governance_audit.sql`
4. `20261219090000_crm_site_visits.sql`
5. `20261219093000_crm_brokerage_ledger.sql`
6. `20261219100000_tlc_shorts_persistence.sql`
7. `20261219120000_beta_broker_intake_and_feedback.sql`
8. `20261219120500_developer_portal_and_visit_version.sql`
9. `20261219121000_crm_whatsapp_communications.sql`
10. `20261220122200_beta_private_tables_rls.sql`
11. `20261221094500_project_directory_v1_foundation.sql`
12. `20261221113000_project_directory_v2_management.sql`
13. `20261221140000_project_directory_v3_developers_and_recovery.sql`
14. `20261223150000_broker_collaboration_and_disputes.sql` (RLS + `REVOKE ALL` verified; merged in `PR #231`)

---

## 3. All 22 Development Segments Status

| # | Segment | Completion | Status & Notes |
|---|---------|-----------|----------------|
| 1 | Core Platform, Auth & RBAC | 95% | Mandatory login, active-staff RBAC, fail-closed `401`/`403` verified. |
| 2 | Master Sheet `HE5-0` Sync & Reconciliation | 95% | Read-only `HE5-0` sync (`414` projects), reconciliation status card live. |
| 3 | Public Commercial Property Discovery | 95% | `138` verified properties live on `/api/properties/public`, confidential redaction active. |
| 4 | Public Project Directory & Detail Pages | 95% | `414` projects live, governance overlay + sold-out TLC routing wired; non-public excluded from sitemap/OG (PR `#213`). |
| 5 | Project Governance, Cleanup & Audit | 90% | Backend + UI + audit history complete; pending live Supabase migration #3. |
| 6 | Broker & Owner Registration & Portals | 92% | `MyListingsScreen` non-blocking 10-free-listing indicator (PR `#212`); server-side active-only quota enforcement pending PR `#214` rebase. |
| 7 | Property Posting & Photo Uploads | 92% | `PropertyUploadScreen` 12-category commercial subtype validation (PR `#211`), media approval active. |
| 8 | Mandatory Login & Privacy Projection | 100% | `/api/public/properties/:code` enforces `401`; private prices/contacts redacted. |
| 9 | WhatsApp Sharing (`+91 9766880099`) | 96% | `WhatsAppShareModal` redaction preserving `+91 9766880099` (PR `#212`); share comm-log wiring pending PR `#214` rebase. |
| 10 | Flex & Coworking Discovery | 90% | `FlexCoworkingScreen` live. |
| 11 | Commercial Services | 90% | `CommercialServicesScreen` live. |
| 12 | Geographic & Map Discovery | 85% | `GeographicDiscovery` locality aliases & safe empty-coordinate handling. |
| 13 | TLC Shorts (Backend & PG Persistence) | 85% | `tlcShortsPostgresService.ts` + `ShortsScreen.tsx` wired; `/shorts` SEO shell restored (DEV 5 Cycle 3); pending live migration #7. |
| 14 | CRM Enquiries & Follow-ups | 90% | `EnquiryFollowUpPanel` (`Asia/Kolkata` + `requestId`), privacy filters active. |
| 15 | CRM Site Visits | 90% | `siteVisitsPostgres.ts` + `CrmWorkspaceScreen.tsx` wired; pending live migration #4. |
| 16 | CRM Brokerage Ledger & Deals | 92% | Receipt `side` persistence fixed & 50:50 joint-deal split arithmetic added (PR `#212`); `Inventory Publication Regression` passes. |
| 17 | Operational Dashboard & POC Directory | 95% | `/api/admin/operational-dashboard` & `/api/admin/project-contacts` live. |
| 18 | AI Assistant & Intake (Free-Tier Gemini) | 90% | Fail-closed `503 API_KEY_MISSING` & `400 INVALID_MODEL` enforced on all POST routes (PR `#213`). |
| 19 | Pune Market Intelligence & Calculators | 92% | Lease vs Buy & Occupancy calculators polished with breakdowns + empty states (PR `#213`). |
| 20 | Marketing Generator | 88% | Dark-mode, `#E96932` focus rings & `min-h-11` targets updated (PR `#213`). |
| 21 | Mobile-First UX & Navigation | 95% | Bottom nav, `90dvh` drawers, focus rings (`#E96932`) verified. |
| 22 | CI/CD, Render Deployment & Regression | 95% | `validate-web`, `GIA Backend Regression`, `Public lookup PG parity`, `DEV1 detail`, `CRM Android`, `Vercel` passing on PR `#212` & `#213`. |

---

## 4. Exact Next Priorities, Held PRs & Blockers

- **Merge-Ready PR (CI 11/11 PASS, `MERGEABLE` onto `main` `7dfed58`):**
  - **PR `#274` (`dev03/tlc-dev03-p004-developer-isolation-20261223` @ `aa743ce`):** Server-side developer project-access isolation (`#263`); ready for immediate merge by an authorized operator.
- **Held / Conflicting Open PRs (Reconciled on `dev5/master-integration-20261224`):**
  - **PR `#230` (`dev02/tlc-dev02-p002-20261223` @ `b5f1a89`):** `CONFLICTING` (`package.json` post-`#231`) and failing `TLC mobile project directory acceptance` (`tests/mobile-project-directory-browser.test.py:75`).
  - **PR `#272` (`dev04/tlc-dev04-p003-20261223` @ `8094b43`):** `CONFLICTING` (post-`#231`) and failing `TLC mobile WhatsApp share acceptance` (`tests/mobile-whatsapp-share-browser.test.py:61` stale `AuthModal` v1 selector, fixed on `dev5/master-integration-20261224`).
  - **DEV1-P006 (`dev01/tlc-dev01-p006-p0-intake-gates-20261223` @ `6226930`):** Branch only (no PR yet); integrated on `dev5/master-integration-20261224`.
- **Superseded / Frozen / Stale PRs (`#214`, `#216`, `#217`, `#219`, `#221`, `#223`, `#232`, `#233`, `#5–#136`):** Close `#214`, `#216`, `#217`, `#233` once successors land; `#232` is DEV06 control ledger (`DO NOT MERGE`); `#221` frozen pending Cycle 002; `#223` queued after `DEV1-P006`.
- **Database Migration Execution:** Apply approved additive migrations (`#3`–`#14`) to live Supabase (`cphnghmxnylcmpusmnvl`) under authorized operator supervision (`TLC_DATABASE_POOLER_URL`; zero DDL executed by this automation).
- **Mobile Continuity Instructions:**
  - Operate through **DEV 5** pointing to `pavanpatil93-dot/TLC-2` (`main`).
  - Run live endpoint checks on `https://www.theleasingcompany.in/api/health`, `/api/properties/public`, `/api/projects`, and `/sitemap.xml` once Render auto-deploys `main`.
