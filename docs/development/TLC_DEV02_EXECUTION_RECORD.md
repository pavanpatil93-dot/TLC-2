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
- **Branch:** `dev02/tlc-dev02-p002-20261223` (PR `#230`, Issue `#258`)
- **Status:** Reconciled with latest `origin/main`, fixed quick-view drawer map privacy leak, mobile tap-target/focus compliance, and Flex coworking furnishing/capacity filtering; verified locally across build, P0 consolidated recovery, and DEV02 test suites.

### Completed Work
1. **Reconciled PR `#230` with Latest `origin/main` (`5d3f7d2`):**
   - Merged `origin/main` (including PR `#229` and PR `#234`) into `dev02/tlc-dev02-p002-20261223` without force-push, resolving overlaps in `package.json`, `server/app.ts`, and `src/store/useTlcStore.ts` and picking up the `server/publicDirectory.ts` `towers` redaction fix and updated mobile dashboard browser tests.
2. **Closed Quick-View Drawer Exact-Coordinate Map Leak (`src/components/PropertyDetailDrawer.tsx`):**
   - Replaced direct `property.googleMapsUrl` forwarding for non-staff users with `publicDetailMap(property, properties, inventoryLoadError)` (~500m snapped approximate zone or micro-market search) and forwarded `mapsLabel` to `StickyEnquiryBookingRail`, matching `PropertyDetailPage.tsx` (Blueprint §4 Q025 security acceptance).
   - Upgraded `Copy Link`, `Open Full Page`, `Close quick view`, and `Explore All Units` buttons to `min-h-11` (`min-w-11` for close) with `#E96932` `focus-visible` outlines.
3. **Sticky Mobile Call/WhatsApp/Site Visit Bar & Tap-Target Compliance (`src/screens/PropertyDetailPage.tsx`):**
   - Added sticky mobile bottom action bar (`Call TLC`, `WhatsApp`, `Site Visit`) above mobile nav (`lg:hidden`) using referral phone when sharing is enabled or `+91 9766880099` otherwise, plus 3-column inline mobile contact actions (Blueprint §4 Q023).
   - Enforced `min-h-11` and `focus-visible:outline-[#E96932]` on the unavailable-listing CTA buttons, approximate map link, and `Similar properties` cards.
4. **Homepage & Explore Search, Pune Aliases & `Coworking / Flex` Discovery (`src/screens/DashboardScreen.tsx`, `src/screens/ExploreScreen.tsx`, `src/screens/FlexCoworkingScreen.tsx`, `src/utils/publicPropertySearch.ts`, `src/utils/publicSearchUrl.ts`):**
   - Upgraded homepage search in `DashboardScreen.tsx` to use `matchesPublicSearch` + `canonicalizeLocation`, and surfaced `Compare Properties`, `Commercial Calculators`, and `Market Intelligence` in marketplace shortcuts and footer links.
   - Expanded `SEARCH_ALIASES` in `src/utils/publicPropertySearch.ts` for Pune/PCMC spelling and corridor variants (`sbroad`, `fcroad`, `jmroad`, `mgroad`, `keshavnagar`, `wadgaonsheri`, `wagoli`, `karadi`, `margarpatta`, `hadpsar`, `balewadihighstreet`, `shivajinagar`, `pimplesaudagar`).
   - Added `'Coworking / Flex'` category filter pill and `publicSearchUrl.ts` round-tripping in `ExploreScreen.tsx`.
   - Included `p.furnishing` in `FlexCoworkingScreen.tsx` search haystack so `'Co-working'` furnished offices surface reliably, plus `cabins > 0` / `workstations > 0` matching for `Private Cabin` and `Dedicated Desk` filters.
5. **Regression Coverage (`tests/dev02-p002.test.ts`, `tests/dev02-p003.test.ts`, `package.json`):**
   - Extended `tests/dev02-p002.test.ts` for `PropertyDetailDrawer` map privacy, `PropertyDetailPage` tap targets/focus rings, and `FlexCoworkingScreen` furnishing matching.
   - Added `tests/dev02-p003.test.ts` covering expanded Pune/PCMC aliases, `Coworking / Flex` URL/Explore filter support, homepage `matchesPublicSearch` + tool shortcuts, and `PropertyDetailPage` sticky mobile Call/WhatsApp/Site Visit actions; wired into `npm run test:dev-handoff`.

### Local Verification Results (Post-Final Edit)
- `npm.cmd run build` (`test:auth` 34/34, `test:projects` 63/63, `test:ai` 25/25, `test:dev-handoff` 18/18, `tsc --noEmit`, `vite build`): **140/140 passed**, `0` failures.
- `tests/dev02-p002.test.ts` + `tests/dev02-p003.test.ts`: **9/9 passed**, `0` failures.
- `TLC P0 consolidated recovery` (`tests/p0-recovery.test.mjs`, `tests/tlc-shorts-runtime.test.ts`, `tests/release-http-gate.test.mjs`, `tests/project-cleanup-backend.test.ts`, `tests/super-admin-project-cleanup.test.ts`, `tests/personal-staff-access.test.ts`): **51/51 passed**, `0` failures (reconciles the prior `PR #230` `p0` CI failure).
- DEV02 PWA/Search/Accessibility/Shorts/P002 suite (`tests/pwa-foundation.test.mjs`, `tests/home-search-cascade.test.ts`, `tests/dev2-cycle4.test.ts`, `tests/dev2-beta-recovery.test.ts`, `tests/segment01-form-accessibility.test.mjs`, `tests/dev2-shorts-brand.test.mjs`, `tests/dev02-p002.test.ts`): **91/91 passed**, `0` failures.
- Playwright Python browser tests (`tests/mobile-*-browser.test.py`): blocked locally (`python.exe` inaccessible in WindowsApps sandbox); delegated to GitHub Actions CI on PR `#230`.

### Segment-Wise Status (`TLC-DEV02-P003`)
| Segment / Area | Baseline | Post-Cycle | Gained | Notes & Remaining Gate |
|---|---|---|---|---|
| 01 Core UI/UX & Homepage | 75% | 75% | +0% tier (routing & UX preserved on `main`) | Marketplace shortcuts, footer links, `/flex`/`/services`/`/compare`/`/saved` URL routing merged with `5d3f7d2`; awaiting PR `#230` merge & live smoke |
| 05 Search, Filters & Discovery | 75% | 75% | +0% tier (aliases & filters preserved) | Pune aliases, nearby belts toggle, query/furnishing/nearby pills verified locally; awaiting PR `#230` merge & live smoke |
| 03/04 Property & Project Pages (UI) | 75% | 75% | +0% tier (drawer privacy & tap targets fixed) | Fixed `PropertyDetailDrawer` map privacy leak + `min-h-11` / `#E96932` focus rings on `PropertyDetailPage`; awaiting PR `#230` merge & live acceptance |
| 12 Mobile Responsiveness & PWA | 75% | 75% | +0% tier (PWA & tap targets verified) | PWA suite + P0 gate pass locally; awaiting GitHub Actions Playwright mobile matrix on PR `#230` + physical-device PWA install verification |
| 13 Shorts & Reels | 50% | 50% | +0% tier (runtime gate green 51/51) | Fail-closed `/api/public/shorts/status` + dark CSS ready; blocked on live Supabase migration `20261219100000_tlc_shorts_persistence.sql` + rights-cleared video seed |
| 14 Flex Coworking | 50% | 50% | +0% tier (furnishing & cabin/desk match fixed) | Fixed `404` `/api/enquiries` + `Co-working` furnishing/cabin/desk filtering; awaiting PR `#230` merge & live acceptance (`50% -> 75% -> 100%`) |
| 19 Map Intelligence / Geo Discovery | 50% | 50% | +0% tier (drawer coordinate leak closed) | Approximate-pin privacy now enforced in `PropertyDetailDrawer`, `PropertyDetailPage`, and `GeographicDiscovery`; P3 heatmap/transit layers pending |
| 20 Services Marketplace | 50% | 50% | +0% tier (reconciled on `main`) | `404` `/api/enquiries` fix + 11 Q032 tracks reconciled with `5d3f7d2`; awaiting PR `#230` merge & live acceptance (`50% -> 75% -> 100%`) |

### Pending Work, Blockers & Next Action
1. **Verify PR `#230` GitHub Actions CI & Merge (DEV06/DEV5):** Confirm all checks (including `TLC P0 consolidated recovery` and `TLC mobile * acceptance`) pass on the new head of `dev02/tlc-dev02-p002-20261223`, close superseded PR `#217` (`dev2/auto-cycle`), and merge PR `#230` without force-pushing.
2. **Render Production Smoke (`www.theleasingcompany.in`):** After merge/deploy, verify live homepage, `/properties`, `/projects`, `/flex`, `/services`, `/compare`, `/saved`, and PWA installability to promote `75% -> 100%`.
3. **Shorts Activation Blocker (`Segment 13`):** Blocked on founder-approved live Supabase migration `20261219100000_tlc_shorts_persistence.sql` and rights-cleared commercial video seed.
4. **Post-P0 Enhancements (`Q025`, `Q031`, `Q032`):** Evidence-based transit/heatmap map layers, coworking operator self-serve availability calendar, and vendor quotation/order workflow.

---

## Run `TLC-DEV02-P003` — 2026-12-23 IST

- **Run ID:** `TLC-DEV02-P003-20261223`
- **Base `main` SHA:** `5d3f7d2` (merged `#229` `b269a01` + `#234` `5d3f7d2` into `dev02/tlc-dev02-p002-20261223` via `3bb38bb`, zero conflicts)
- **Branch:** `dev02/tlc-dev02-p002-20261223` (updating PR `#230` per Issue `#258`)
- **Status:** Reconciled with latest `main` (`#229` + `#234`), implemented Homepage search alias parity, Coworking/Flex Explore filter + URL support, Homepage Compare/Calculators/Intelligence links, and sticky mobile Call/WhatsApp/Site Visit bar on Property Detail; verified with `npm run build` + PWA + DEV02/auth regression suites.

### Completed Work
1. **Reconciled PR `#230` (`dev02/tlc-dev02-p002-20261223`) with Latest `main` (`5d3f7d2`, Issue `#258`):**
   - Merged `origin/main` (`b269a01` + `5d3f7d2`) into `dev02/tlc-dev02-p002-20261223` cleanly (`3bb38bb`) without force-push, resolving the prior `useTlcStore.ts` `{ok, data}` envelope/auth overlap and bringing in the `towers` public projection P0 fix.
2. **Homepage Search Alias Parity & Marketplace Completeness (`src/screens/DashboardScreen.tsx`, `src/utils/publicPropertySearch.ts`):**
   - Switched Homepage `quickSearch` filtering from raw substring matching to `matchesPublicSearch` + `canonicalizeLocation` so Pune/PCMC spelling and corridor aliases (`koregoan`, `hinjawadi`, `pcmc`, `keshavnagar`, `wadgaonsheri`, `sbroad`, etc.) match identically on Homepage and Explore.
   - Added curated Pune/PCMC aliases (`keshavnagar`, `wadgaonsheri`, `wagoli`, `karadi`, `margarpatta`, `hadpsar`, `sbroad`, `fcroad`, `jmroad`, `mgroad`, `balewadihighstreet`, `shivajinagar`, `pimplesaudagar`) in `src/utils/publicPropertySearch.ts`.
   - Updated Homepage `Commercial marketplace & tools` so `Compare Properties` opens `/compare` directly and added `Commercial Calculators` (`brokerage-calc`) and `Market Intelligence` (`pune-intel`) cards + footer `Discover` links.
3. **Explore Coworking / Flex Filter & Shareable URL Support (`src/screens/ExploreScreen.tsx`, `src/utils/publicSearchUrl.ts`):**
   - Added `Coworking / Flex` to Explore property type pills (public & staff) and `TYPES` in `src/utils/publicSearchUrl.ts` so coworking/managed workspace listings can be filtered and shared directly via filter links.
4. **Sticky Mobile Call / WhatsApp / Site Visit Bar on Property Detail (`src/screens/PropertyDetailPage.tsx`, Blueprint Q023):**
   - Added `Call` (`tel:+919766880099` or verified active referral phone), `WhatsApp`, and `Site Visit` mobile actions both inline above the gallery and as a fixed sticky bottom bar (`bottom-16 lg:hidden`) with `min-h-11` tap targets and `pb-24` clearance above mobile bottom navigation.
5. **Regression Coverage (`tests/dev02-p003.test.ts`, `package.json`):**
   - Added `tests/dev02-p003.test.ts` and wired it into `npm run test:dev-handoff`.

### Segment-Wise Status (`TLC-DEV02-P003`)
| Segment / Area | Baseline | Post-Cycle | Gained | Notes & Remaining Gate |
|---|---|---|---|---|
| 01 Core UI/UX & Homepage | 75% | 75% | +0% (search parity & tools nav) | Homepage alias search parity, direct Compare/Calculators/Intelligence cards & footer links; awaiting PR `#230` merge & live smoke |
| 05 Search, Filters & Discovery | 75% | 75% | +0% (Coworking filter & aliases) | Expanded Pune/PCMC aliases, `Coworking / Flex` filter + URL round-trip; awaiting PR `#230` merge & live smoke |
| 03/04 Property & Project Pages (UI) | 75% | 75% | +0% (sticky mobile Call/WA/Visit) | Sticky mobile Call, WhatsApp & Site Visit CTA bar added (`Q023`); awaiting PR `#230` merge & live acceptance |
| 12 Mobile Responsiveness & PWA | 75% | 75% | +0% (PWA 72/72 pass) | `pwa-foundation.test.mjs` passes; Python/Playwright runtime unavailable in local Windows sandbox (verify via GitHub Actions on PR `#230`) |
| 13 Shorts & Reels | 50% | 50% | +0% | Seed-ready UX ready; blocked on live Supabase migration `20261219100000_tlc_shorts_persistence.sql` + rights-cleared videos |
| 14 Flex Coworking | 50% | 50% | +0% (reconciled on `main`) | `POST /api/enquiries` `TLC-FLEX` routing + `Coworking / Flex` Explore filter; awaiting PR `#230` merge (`75%`) & live acceptance (`100%`) |
| 19 Map Intelligence / Geo Discovery | 50% | 50% | +0% | Approximate-pin privacy on `PropertyDetailPage` + `GeographicDiscovery`; P3 heatmap/transit layers pending |
| 20 Services Marketplace | 50% | 50% | +0% (reconciled on `main`) | `POST /api/enquiries` `TLC-SERVICE` routing; awaiting PR `#230` merge (`75%`) & live acceptance (`100%`) |

### Pending Work & Blockers for Next Run (`TLC-DEV02-P004`)
1. Merge PR `#230` (`dev02/tlc-dev02-p002-20261223`) via DEV5/DEV06 gate after GitHub Actions CI passes on the updated head, close superseded PR `#217`, and verify on Render live (`75% -> 100%`).
2. Verify Playwright mobile browser workflows (`mobile-homepage`, `mobile-explore`, `mobile-property-detail`, `mobile-client-dashboard`, `mobile-broker-dashboard`, `mobile-owner-dashboard`) on GitHub Actions CI and physical-device PWA install/logout acceptance.
3. Shorts (`Segment 13`) live activation remains blocked on applying `supabase/migrations/20261219100000_tlc_shorts_persistence.sql` to live Supabase and seeding rights-cleared videos.
4. Post-P0 P2/P3 items: evidence-based heatmap/transit layers (`Q025`), coworking operator self-serve availability calendar (`Q031`), and vendor quotation/order tracking (`Q032`).
