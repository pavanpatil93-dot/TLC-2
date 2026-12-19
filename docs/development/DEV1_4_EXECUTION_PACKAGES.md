# DEV 1–4 Parallel Execution Packages (Baseline `main` @ `49eda97`)

**Master Blueprint:** `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (Q001–Q040)  
**Master Continuity:** `TLC_MASTER_HANDOVER.md`  
**Coordinator:** DEV 5 (owns `server/app.ts`, `server/runtime.ts`, `package.json`, `TLC_MASTER_HANDOVER.md`, PR merges, Render deployments)

---

## Zero-Overlap File Ownership Matrix

- **DEV 1 (Database, Inventory & Governance):** `server/db.ts`, `server/projectCleanup*.ts`, `server/projections.ts`, `src/components/SuperAdmin*.tsx`, `src/screens/PropertyUploadScreen.tsx`, `supabase/migrations/*`
- **DEV 2 (Public UI, Search, Flex, Shorts, Maps, PWA):** `src/screens/ExploreScreen.tsx`, `src/screens/FlexCoworkingScreen.tsx`, `src/screens/CommercialServicesScreen.tsx`, `src/screens/ShortsScreen.tsx`, `src/components/GeographicDiscovery.tsx`, `src/utils/publicPropertySearch.ts`
- **DEV 3 (Auth, Broker/Owner Portals, CRM, Deals, WhatsApp):** `server/siteVisits*.ts`, `server/brokerageLedger*.ts`, `server/developerPortal*.ts`, `server/sourcingIntake*.ts`, `src/screens/CrmWorkspaceScreen.tsx`, `src/screens/DealPipelineScreen.tsx`, `src/screens/MyListingsScreen.tsx`, `src/components/WhatsAppShareModal.tsx`
- **DEV 4 (AI, Intelligence, Calculators, Marketing, SEO):** `server/ai/*`, `src/screens/PuneIntelligenceScreen.tsx`, `src/components/CommercialCalculatorsPanel.tsx`, `src/components/TlcMarketingGeneratorPanel.tsx`

---

## Ready-to-Execute Prompts

### DEV 1 (`TLC-DEV01-P001`) — Inventory, Governance & Data Quality
Branch from `main`. Audit Segments 03, 04, 06, 22 against `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (Q021–Q024). Do not rebuild working upload/cleanup code. Complete:
1. 12-category commercial subtype validation in `src/screens/PropertyUploadScreen.tsx`.
2. Run `npm run build`, `tests/inventory-publication.test.ts`, and `tests/project-cleanup-backend.test.ts`.
Report with `TLC-DEV01-P001`.

### DEV 2 (`TLC-DEV02-P001`) — Public Discovery, Mobile/PWA, Shorts & Maps
Branch from `main`. Audit Segments 01, 05, 12, 13, 14, 19, 20 against `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (Q023, Q025, Q031–Q033). Complete:
1. Responsive verification at 360/390/768/1440px.
2. Approximate-pin map enforcement in `src/components/GeographicDiscovery.tsx` + `src/utils/geoMap.ts`.
3. Flex/Services enquiry routing to `/api/enquiries`.
4. Seed-ready Shorts feed UI polish in `src/screens/ShortsScreen.tsx`.
Run `npm run build` + `tests/dev2-cycle5.test.ts`. Report with `TLC-DEV02-P001`.

### DEV 3 (`TLC-DEV03-P001`) — Broker Beta, Owner Portal, CRM & Brokerage Ledger
Branch from `main`. Audit Segments 02, 07, 08, 09, 10, 16, 17 against `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (Q017–Q020, Q026–Q030, Q036–Q038). Complete:
1. Verify 10-free-listing broker limit & 50:50 joint-deal split arithmetic in `server/brokerageLedgerPostgres.ts`.
2. Verify WhatsApp share redaction (`+91 9766880099`) in `src/components/WhatsAppShareModal.tsx`.
Run `npm run build` + `tests/dev3-server-brokerage-ledger.test.ts` + `tests/dev3-sprint24-site-visits.test.ts`. Report with `TLC-DEV03-P001`.

### DEV 4 (`TLC-DEV04-P001`) — AI Advisor, Market Intelligence, Calculators & SEO
Branch from `main`. Audit Segments 11, 15, 18, 21 against `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (Q034–Q035, Q039). Complete:
1. Verify free-tier Gemini `/api/ai/assistant` fail-closed behavior when `GEMINI_API_KEY` is absent.
2. Add lease-vs-buy & occupancy-cost calculator polish in `src/components/CommercialCalculatorsPanel.tsx`.
3. Verify technical SEO meta/noindex rules for private vs public pages.
Run `npm run build` + `tests/gia-backend.test.ts`. Report with `TLC-DEV04-P001`.
