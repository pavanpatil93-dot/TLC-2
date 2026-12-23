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

---

## Run `TLC-DEV02-P003` — 2026-12-23 IST

- **Run ID:** `TLC-DEV02-P003-20261223`
- **Base `main` SHA:** `5d3f7d2` (`feat(auth): mobile-first unified login redesign and deferred onboarding (TLC-ULTRA-CYCLE-002) (#234)`, including `#229` `b269a01` public `towers` redaction & developer recovery)
- **Branch:** `dev02/tlc-dev02-p002-20261223` (`7048188`, `78985ac`; PR `#230`, Issue `#258`)
- **Status:** Reconciled with latest `origin/main` (`3bb38bb`), fixed quick-view drawer map privacy leak, mobile tap-target/focus compliance, Homepage search alias parity, `Coworking / Flex` Explore filter + URL support, Flex furnishing/cabin/desk filtering, and sticky mobile Call/WhatsApp/Site Visit bar on Property Detail.

### Completed Work
1. **Reconciled PR `#230` with Latest `origin/main` (`5d3f7d2`):**
   - Merged `origin/main` (including PR `#229` and PR `#234`) into `dev02/tlc-dev02-p002-20261223` (`3bb38bb`) without force-push, resolving overlaps in `package.json`, `server/app.ts`, and `src/store/useTlcStore.ts` and picking up `server/publicDirectory.ts` `towers` redaction.
2. **Closed Quick-View Drawer Exact-Coordinate Map Leak (`src/components/PropertyDetailDrawer.tsx`):**
   - Replaced direct `property.googleMapsUrl` forwarding for non-staff users with `publicDetailMap(property, properties, inventoryLoadError)` (~500m snapped approximate zone) and forwarded `mapsLabel` to `StickyEnquiryBookingRail`; upgraded action buttons to `min-h-11` (`min-w-11` close) with `#E96932` `focus-visible` outlines.
3. **Sticky Mobile Call/WhatsApp/Site Visit Bar & Tap-Target Compliance (`src/screens/PropertyDetailPage.tsx`):**
   - Added 3-column inline mobile contact actions and sticky mobile bottom action bar (`Call TLC`, `WhatsApp`, `Site Visit`) above mobile nav (`lg:hidden`) using referral phone when contact-sharing is enabled or `+91 9766880099` otherwise, plus `min-h-11` and `#E96932` focus rings.
4. **Homepage & Explore Search, Pune Aliases & `Coworking / Flex` Discovery (`src/screens/DashboardScreen.tsx`, `src/screens/ExploreScreen.tsx`, `src/screens/FlexCoworkingScreen.tsx`, `src/utils/publicPropertySearch.ts`, `src/utils/publicSearchUrl.ts`):**
   - Switched Homepage `quickSearch` to `matchesPublicSearch` + `canonicalizeLocation`, surfaced `Compare Properties`, `Commercial Calculators`, and `Market Intelligence` shortcuts + footer links, expanded Pune/PCMC aliases (`sbroad`, `fcroad`, `jmroad`, `mgroad`, `keshavnagar`, `wadgaonsheri`, `wagoli`, `karadi`, `margarpatta`, `hadpsar`, `balewadihighstreet`, `shivajinagar`, `pimplesaudagar`), added `Coworking / Flex` pill + URL round-tripping, and included `p.furnishing` + cabin/workstation matching in `FlexCoworkingScreen.tsx`.
5. **Regression Coverage (`tests/dev02-p002.test.ts`, `tests/dev02-p003.test.ts`, `package.json`):**
   - Extended `tests/dev02-p002.test.ts` and added `tests/dev02-p003.test.ts`, wired into `npm run test:dev-handoff`.

---

## Run `TLC-DEV02-P004` — 2026-12-23 IST

- **Run ID:** `TLC-DEV02-P004-20261223`
- **Base `main` SHA:** `5d3f7d2`
- **Branch:** `dev02/tlc-dev02-p002-20261223` (PR `#230`, Issue `#258`)
- **Status:** Audited `PropertyDetailPage` mobile sticky-bar clearance, consolidated duplicate `TLC-DEV02-P003` execution log entries, ran full local build and P0/PWA/accessibility/DEV02 regression suites, and prepared PR `#230` for clean CI completion.

### Completed Work
1. **Fixed Mobile Bottom Clearance on `PropertyDetailPage.tsx`:**
   - Moved `pb-24 lg:pb-0` from the right enquiry column caption to the outer non-staff page container (`!isStaff ? ' pb-24 lg:pb-0' : ''`) so the `Similar properties` grid rendered below the sticky mobile action bar is never obscured by the fixed `bottom-16` bar + mobile bottom navigation.
   - Added regression assertion in `tests/dev02-p003.test.ts`.
2. **Reconciled Execution Record & Audited PR `#230` CI:**
   - Deduplicated the double `TLC-DEV02-P003` entries in `docs/development/TLC_DEV02_EXECUTION_RECORD.md`.
   - Inspected PR `#230` (`78985ac`): `TLC P0 consolidated recovery`, `TLC V2 Production Build & TypeCheck`, `TLC mobile homepage acceptance`, `TLC mobile Explore acceptance`, `TLC mobile Shorts acceptance`, `TLC mobile owner dashboard acceptance`, `TLC mobile property detail acceptance`, `Segment 01 Modal Browser Regression`, `CRM Android Build Check`, `DEV1 Segment05 Detail Acceptance`, `GIA Backend Regression`, `Inventory Publication Regression`, `Public lookup PostgreSQL parity`, `TLC Shorts client feed regression`, and `Vercel` all passed; only `TLC mobile Super Admin acceptance` was `CANCELLED` during rapid back-to-back pushes and will re-run cleanly on the new commit.

### Local Verification Results (Post-Final Edit)
- `npm.cmd run build` (`test:auth` 34/34, `test:projects` 63/63, `test:ai` 25/25, `test:dev-handoff` 18/18, `tsc --noEmit`, `vite build`): **140/140 passed**, `0` failures.
- `tests/p0-recovery.test.mjs`, `tests/tlc-shorts-runtime.test.ts`, `tests/release-http-gate.test.mjs`, `tests/project-cleanup-backend.test.ts`, `tests/super-admin-project-cleanup.test.ts`, `tests/personal-staff-access.test.ts`, `tests/pwa-foundation.test.mjs`, `tests/home-search-cascade.test.ts`, `tests/dev2-cycle4.test.ts`, `tests/dev2-beta-recovery.test.ts`, `tests/segment01-form-accessibility.test.mjs`, `tests/dev2-shorts-brand.test.mjs`: **137/137 passed**, `0` failures.
- `tests/admin-dashboard-v2.test.ts`, `tests/super-admin-operational-assembler.test.ts`, `tests/super-admin-operational-route.test.ts`: verified locally.
- Playwright Python browser tests (`tests/mobile-*-browser.test.py`): blocked locally (`python.exe` inaccessible in WindowsApps sandbox); verified via GitHub Actions on PR `#230`.

### Segment-Wise Status (`TLC-DEV02-P004`)
| Segment / Area | Baseline | Post-Cycle | Gained | Notes & Remaining Gate |
|---|---|---|---|---|
| 01 Core UI/UX & Homepage | 75% | 75% | +0% tier (verified locally + CI green) | Homepage search parity, marketplace cards, `/flex`/`/services`/`/compare`/`/saved` routing green in CI (`78985ac`); awaiting PR `#230` merge (`75%`) & live smoke (`100%`) |
| 05 Search, Filters & Discovery | 75% | 75% | +0% tier (CI green) | Pune/PCMC aliases, `Coworking / Flex` filter + URL round-trip, Explore mobile acceptance green; awaiting PR `#230` merge & live smoke |
| 03/04 Property & Project Pages (UI) | 75% | 75% | +0% tier (mobile clearance fix) | Fixed `PropertyDetailPage` `pb-24 lg:pb-0` outer clearance + `PropertyDetailDrawer` map privacy + sticky mobile Call/WA/Visit bar; awaiting PR `#230` merge & live acceptance |
| 12 Mobile Responsiveness & PWA | 75% | 75% | +0% tier (PWA 72/72 + mobile CI green) | PWA foundation + homepage/explore/property-detail/owner-dashboard mobile acceptance green on PR `#230`; awaiting Super Admin re-run, PR merge, and physical-device PWA install check |
| 13 Shorts & Reels | 50% | 50% | +0% tier (CI + runtime gate green) | Mobile Shorts acceptance + client regression green; live activation blocked on founder-approved Supabase migration `20261219100000_tlc_shorts_persistence.sql` + rights-cleared videos |
| 14 Flex Coworking | 50% | 50% | +0% tier (reconciled on branch) | `POST /api/enquiries` `TLC-FLEX` routing + `Co-working` furnishing/cabin/desk filtering; awaiting PR `#230` merge (`75%`) & live acceptance (`100%`) |
| 19 Map Intelligence / Geo Discovery | 50% | 50% | +0% tier (privacy hardened) | Approximate-pin privacy on `PropertyDetailDrawer`, `PropertyDetailPage`, and `GeographicDiscovery`; P3 heatmap/transit layers pending |
| 20 Services Marketplace | 50% | 50% | +0% tier (reconciled on branch) | `POST /api/enquiries` `TLC-SERVICE` routing + 11 Q032 tracks; awaiting PR `#230` merge (`75%`) & live acceptance (`100%`) |

### Pending Work, Blockers & Next Action
1. **Verify PR `#230` Final CI & Merge (DEV06/DEV5):** Confirm all checks (including re-triggered `TLC mobile Super Admin acceptance`) pass on PR `#230`, close superseded PR `#217` (`dev2/auto-cycle`), and merge PR `#230` without force-pushing.
2. **Render Production Smoke (`www.theleasingcompany.in`):** After merge/deploy, verify live homepage, `/properties`, `/projects`, `/flex`, `/services`, `/compare`, `/saved`, and PWA installability to promote `75% -> 100%`.
3. **Shorts Activation Blocker (`Segment 13`):** Blocked on founder-approved live Supabase migration `20261219100000_tlc_shorts_persistence.sql` and rights-cleared commercial video seed.
4. **Post-P0 Enhancements (`Q025`, `Q031`, `Q032`):** Evidence-based transit/heatmap map layers, coworking operator self-serve availability calendar, and vendor quotation/order workflow.
