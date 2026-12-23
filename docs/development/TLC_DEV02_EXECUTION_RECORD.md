# TLC DEV02 Execution Records (Website & Mobile)

**Baseline Blueprint:** `docs/development/TLC_MASTER_BLUEPRINT_V1.md` (V1.0, Q001–Q040)  
**Packages Reference:** `docs/development/DEV1_4_EXECUTION_PACKAGES.md`  
**Assigned Scope:** Homepage, UI/UX, search, filters, property and project pages, mobile responsiveness, PWA, Shorts, coworking, maps, and services marketplace.  
**Reporting Scale (Blueprint Section 10):** `0%` not implemented · `25%` partial · `50%` implemented and locally tested · `75%` integrated · `100%` live acceptance verified.

---

## Run `TLC-DEV02-P001` — 2026-12-20 IST (Historical Reference)

- **Base `main` SHA:** `222ce99` (Merge PR `#209`)
- **Branches:** `dev02/tlc-dev02-p001-20261220` (`c61603f`, unmerged local) and `dev2/auto-cycle` (`cee8817`, open PR `#217`).
- **Integration Status:** Core UI/map/Flex/Services/Shorts changes from `dev2/auto-cycle` were cherry-picked into `main` via `TLC-BETA-005` (`47726ef`, `88bdb88`, `e4da43c`, `489bc07`, `dfb7e19`), leaving `server/app.ts` desk enquiry routing, `/flex` & `/services` direct URL routing, homepage marketplace shortcuts, expanded Pune aliases, and Shorts dark CSS from `c61603f` unmerged.

---

## Run `TLC-DEV02-P002` — 2026-12-23 IST

- **Run ID:** `TLC-DEV02-P002-20261223`
- **Base `main` SHA:** `cc36996` (`feat: streamline project governance directory`)
- **Branch:** `dev02/tlc-dev02-p002-20261223`
- **Status:** Implemented and verified against `npm run build` + PWA + accessibility + DEV02 regression suites; PR prepared for DEV5 review/merge.

### Completed Work
1. **Fixed Flex Coworking & Commercial Services `POST /api/enquiries` `404` Failure (`src/utils/deskEnquiryTargets.ts`, `server/app.ts`, `src/screens/CommercialServicesScreen.tsx`, `src/screens/FlexCoworkingScreen.tsx`):**
   - Created `resolveDeskEnquiryTarget` server-authoritative allowlist in `src/utils/deskEnquiryTargets.ts` for `flex-desk-request` (`TLC-FLEX`) and all 11 `SERVICE_TRACKS` (`TLC-SERVICE`, including Q032 tracks `Architecture & Turnkey Design`, `Security & Surveillance`, and `Signage & Branding`).
   - Wired `resolveDeskEnquiryTarget` into `POST /api/enquiries` in `server/app.ts` so custom Flex Shortlist and Commercial Service quote requests persist in TLC CRM (`201`) with server-owned `projectName` and `location`, instead of returning `404 Property unavailable for enquiries.`.
   - Deduplicated `SERVICE_TRACKS` / `SERVICE_CATEGORIES` into `src/utils/deskEnquiryTargets.ts` and enforced `isPublicDiscoveryRow` + `seatsNeeded` capacity filtering in `src/screens/FlexCoworkingScreen.tsx`.
2. **Closed Exact-Coordinate Leak on Property Detail Page (`src/utils/publicDetailDiscovery.ts`):**
   - Updated `publicDetailMap()` to return `buildApproximateMapUrl(group)` (~500m snapped grid) instead of forwarding raw exact coordinates via `group.mapUrl`.
3. **Direct URL Routing for Public DEV02 Routes (`src/store/useTlcStore.ts`):**
   - Added `/flex`, `/services`, `/compare`, and `/saved` to `parseBrowserLocationState()`, `resetRootBrowserPathIfDetail()`, and `setRoute()` with `?ref=` token preservation.
4. **Homepage Marketplace Shortcuts & Footer Navigation (`src/screens/DashboardScreen.tsx`):**
   - Added `Commercial marketplace & tools` quick-access cards (Flex & Coworking, TLC Shorts & Reels, Commercial Services, Map & Compare) below the KPI strip and expanded footer `Discover` links.
5. **Search, Filters, Property Actions & Shorts Polish (`src/utils/publicPropertySearch.ts`, `src/screens/ExploreScreen.tsx`, `src/screens/PropertyDetailPage.tsx`, `src/screens/ShortsScreen.tsx`, `src/features/shorts/shortsFeed.css`):**
   - Added Pune spelling/corridor aliases (`koregaonpark`, `koregoan`, `mg`, `banerroad`, `phursungi`) without breaking bidirectional `pcmc` matching.
   - Added search text, furnishing, and `Nearby belts` removal pills + `Include nearby location belts` checkbox in `ExploreScreen.tsx` `More filters`.
   - Added `Shortlist`, `Compare`, and `Explore Commercial Services` actions on `PropertyDetailPage.tsx`.
   - Added `<datalist>` commercial project/property quick-pickers in `ShortsScreen.tsx` and `.dark .tlc-shorts` dark-mode styles in `src/features/shorts/shortsFeed.css`.
6. **Regression Coverage (`tests/dev02-p002.test.ts`, `package.json`):**
   - Added `tests/dev02-p002.test.ts` covering `resolveDeskEnquiryTarget`, `POST /api/enquiries` HTTP integration (`401`/`400`/`404`/`201`), `publicDetailMap` approximate-pin snapping, search aliases, and UI/store contracts; wired it into `npm run test:dev-handoff`.

### Segment-Wise Status (`TLC-DEV02-P002`)
| Segment / Area | Baseline | Post-Cycle | Gained | Notes & Remaining Gate |
|---|---|---|---|---|
| 01 Core UI/UX & Homepage | 75% | 75% | +0% (marketplace & routing) | Marketplace shortcuts, footer links, `/flex`/`/services`/`/compare`/`/saved` URL routing; awaiting PR merge & live smoke |
| 05 Search, Filters & Discovery | 75% | 75% | +0% (aliases & filter UX) | Expanded Pune aliases, nearby belts toggle, query/furnishing/nearby pills; awaiting PR merge & live smoke |
| 03/04 Property & Project Pages (UI) | 75% | 75% | +0% (actions & map privacy) | Shortlist/Compare/Services actions & approximate-pin `publicDetailMap`; awaiting PR merge & live acceptance |
| 12 Mobile Responsiveness & PWA | 75% | 75% | +0% (PWA tests 72/72 pass) | PWA manifest/SW/offline suite passes; Playwright browser tests blocked in sandbox (`python` unavailable) & physical device install pending |
| 13 Shorts & Reels | 50% | 50% | +0% (dark CSS + quick-pickers) | Seed-ready UX & dark theme ready; blocked on live Supabase migration `#4` (`20261219100000_tlc_shorts_persistence.sql`) + rights-cleared video seed |
| 14 Flex Coworking | 50% | 50% | +0% (reconciled on `main`) | Fixed `404` `/api/enquiries` regression on `main`, `isPublicDiscoveryRow` + seat filtering; awaiting PR merge & live acceptance (`75%` -> `100%`) |
| 19 Map Intelligence / Geo Discovery | 50% | 50% | +0% (detail map privacy fix) | Approximate-pin privacy enforced on `PropertyDetailPage` + `GeographicDiscovery`; P3 heatmap/transit layers pending |
| 20 Services Marketplace | 50% | 50% | +0% (reconciled on `main`) | Fixed `404` `/api/enquiries` regression on `main`, Q032 11 tracks deduplicated; awaiting PR merge & live acceptance (`75%` -> `100%`) |

### Pending Work & Blockers for Next Run (`TLC-DEV02-P003`)
1. Merge PR for `dev02/tlc-dev02-p002-20261223` (and close superseded open PR `#217` on `dev2/auto-cycle`) via DEV5 coordination, then deploy to Render (`tlc-pune`) for live acceptance (`75% -> 100%`).
2. Shorts (`Segment 13`) live activation remains blocked on applying `supabase/migrations/20261219100000_tlc_shorts_persistence.sql` to live Supabase (`TLC_DATABASE_POOLER_URL` absent in local env) and seeding rights-cleared videos.
3. Run Playwright mobile viewport checks (`tests/mobile-*-browser.test.py` at 320/360/390/768/1440px) in an environment with Python + Playwright available, plus physical-device PWA install/logout acceptance (`Segment 12`).
4. Post-P0 P2/P3 items: evidence-based heatmap/transit layers (`Q025`), coworking operator self-serve availability calendar (`Q031`), and vendor quotation/order tracking (`Q032`).
