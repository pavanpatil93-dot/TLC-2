# TLC-2 Master Context & Project Handoff

**Last Updated:** 2026-12-24 (IST)  
**Repository:** `https://github.com/pavanpatil93-dot/TLC-2`  
**Current Local Checkout:** `dev02/tlc-dev02-p011-20261224` @ `aa1e97d` (clean working tree)  
**Latest `origin/main`:** `29ee4d3` (`Merge pull request #296 from pavanpatil93-dot/dev06/integrate-dev02-p005-842bfef`)  
**Live Production:** `https://www.theleasingcompany.in` (Render service `tlc-pune`, currently serving `3eba86e` — behind `origin/main` `29ee4d3`)  
**Authoritative Commercial Sheet (Read-Only):** Master Sheet `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` (`HE5-0`)  
**Authorized Database:** Supabase PostgreSQL (`cphnghmxnylcmpusmnvl`, IPv4 Session Pooler port `5432`)  
**Official TLC WhatsApp:** `+91 9766880099` (`919766880099`)  
**Specification Baseline:** `TLC_MASTER_BLUEPRINT_V1.md` (V1.0, Q001–Q040) & `TLC-CONNECT-MASTER-V1.1` (48 business rules, tracked on `dev06/control-ledger`)

> **Security Note:** This document contains **no secrets, keys, tokens, or database credentials**. All sensitive configuration lives in host environment variables only (see `.env.example`, `docs/PHASE_06_LAUNCH_READINESS_AND_VERCEL_DEPLOY.md`, and `docs/ai-intelligence/ENV_VARS_RENDER.md`).

---

## 1. Tech Stack, Hosting & Deployment Setup

### Runtime & Exact Key Dependencies (`package.json`)
- **Package:** `the-leasing-company` v`1.0.0` (`"type": "module"`, `"private": true`)
- **Node Engine:** `22.x`
- **Frontend:**
  - `react` `^19.1.0`, `react-dom` `^19.1.0`
  - `vite` `^6.3.2`, `@vitejs/plugin-react` `^4.4.1`
  - `tailwindcss` `^4.1.4`, `@tailwindcss/vite` `^4.1.4`
  - `lucide-react` `^0.468.0`
  - Document/OCR readers (copied into `dist/readers/` by custom Vite plugin `tlc-document-readers` in `vite.config.ts`): `pdfjs-dist` `4.10.38`, `tesseract.js` `6.0.1`, `@tesseract.js-data/eng|hin|mar` `1.0.0`
- **Backend:**
  - `express` `^5.3.0`, `cors` `^2.8.6`
  - `pg` `^8.23.1` (`@types/pg` `^8.23.1`) — direct PostgreSQL Pool via session pooler
  - `@supabase/supabase-js` `^2.120.0` — Supabase Auth (anon/publishable key only; no service role key required)
  - `@google/genai` `2.32.0` — pinned `2.x` for `v1beta` `ai.interactions.create` (do **not** upgrade blindly to `3.x`)
  - `tsx` `^4.23.15` — TypeScript execution (`dev`, `start`, `preview`, test runner)
- **Language / Typecheck:** `typescript` `^5.8.0` (`strict: true`, `noEmit: true`, `target: ES2022`, `moduleResolution: bundler`, `allowImportingTsExtensions: true`, includes `src`, `server`, `api`, `server.ts`)
- **Build & Test Scripts:**
  - `npm run dev` → `tsx server.ts` (unified Vite middleware + Express on `http://0.0.0.0:3000`)
  - `npm run start` / `preview` → `NODE_ENV=production tsx server.ts`
  - `npm run lint` → `tsc --noEmit`
  - `npm run build` → `npm run test:auth && npm run test:projects && npm run test:ai && npm run test:dev-handoff && tsc --noEmit && vite build`

### Hosting & Deployment Configuration
1. **Render (Primary Live Production — `tlc-pune` → `https://www.theleasingcompany.in`):**
   - Runs `server.ts` serving `dist/` static assets + Express `/api/*` + server-side Open Graph/JSON-LD injection (`server/og.ts`) and 308 redirect `/projects/gera-imperium-alpha` → `/projects/prj-cp-0197`.
   - Sets `trust proxy` for rate limiting behind Render's load balancer (`GEMINI_RPM_LIMIT=12`, `GEMINI_DAILY_LIMIT=200`, `GEMINI_TIMEOUT_MS=20000`, `GEMINI_MAX_RETRIES=1`).
   - Current live bundle reported via `/api/health`: `releaseCommit: 3eba86e1ab19e9b55e5102578e071bfaa170d231` (`databaseConnected: true`, `databaseSelect1Ok: true`).
2. **Vercel (Full-Stack Serverless Deployment via `vercel.json`):**
   - Root directory: `.` (never `web/` or static `dist/` only).
   - `framework`: `vite`; `buildCommand`: `node --test tests/pwa-foundation.test.mjs && npm run build`; `outputDirectory`: `dist`.
   - Serverless Function: `api/index.ts` (`memory: 1024`, `maxDuration: 30`, `includeFiles: "{dist/index.html,public/assets/**}"`).
   - Rewrites:
     - `/api/:path*` → `/api/index.ts?__api_path=:path*`
     - `/sitemap.xml` → `/api/index.ts?__api_path=sitemap.xml`
     - `/properties`, `/projects`, `/properties/:slug`, `/projects/:slug` → `/api/index.ts?__api_path=og/page/...`
     - All other non-asset routes → `/index.html`
   - Permanent redirect: `/projects/gera-imperium-alpha` → `/projects/prj-cp-0197`.
   - Security & Cache Headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`; `/api/og/*` `max-age=300`; other `/api/*` `no-store`; `/assets/index-:hash.(js|css)` `immutable`; `/manifest.webmanifest` & `/sw.js` `no-cache`; non-public routes carry `X-Robots-Tag: noindex, nofollow`.
3. **Supabase PostgreSQL & Auth (`cphnghmxnylcmpusmnvl`):**
   - Accessed directly via `pg` using `TLC_DATABASE_POOLER_URL` / `TLC_DATABASE_URL` (IPv4 Session Pooler, port `5432`) and `NEXT_PUBLIC_TLC_SUPABASE_URL` + `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` for Auth.
   - `TLC_MASTER_APPROVAL_WRITES` defaults to `false` (Master Sheet `HE5-0` stays read-only).
   - Feature flags (server env): `TLC_STAFF_SIGN_IN`, `TLC_GEMINI_TEXT_INTAKE_ENABLED` (default `false`), `TLC_DATABASE_PROPERTY_AUTHORITY`, `TLC_DATABASE_PROJECT_AUTHORITY`, `TLC_SHORTS_PG_ENABLED`, `TLC_BROKER_FREE_LISTING_LIMIT` (default `50`), `TLC_AUTHORIZED_PERSONAL_STAFF` (comma-separated verified Gmail addresses for non-admin staff).
4. **CI/CD (`.github/workflows/`):**
   - 33 workflows including `tlc-p0-consolidated.yml`, `tlc2-web.yml`, `crm-android-build.yml`, `gia-backend-regression.yml`, `inventory-publication-regression.yml`, `public-lookup-parity.yml`, `pwa-foundation-check.yml`, `dev1-segment05-detail-acceptance.yml`, and Playwright mobile acceptance suites (`mobile-auth`, `mobile-homepage`, `mobile-explore`, `mobile-shorts`, `mobile-project-directory`, `mobile-property-detail`, `mobile-client-dashboard`, `mobile-broker-dashboard`, `mobile-owner-dashboard`, `mobile-super-admin`, `mobile-whatsapp-share`).

---

## 2. Repository Structure

### Top-Level Layout
```text
TLC-2/
├── api/index.ts              # Vercel serverless wrapper around Express runtime
├── server.ts                 # Unified Express + Vite dev/prod server entry point
├── server/                   # Backend domain logic, routers, PG repositories, AI & SEO
│   ├── ai/                   # Gemini v1beta client, config, extractors, matcher, routes
│   ├── market/               # Deterministic commercial calculators & asking benchmarks
│   ├── segment12/            # Sync contract & repository
│   └── *.ts / *.mjs          # Core app, auth, projections, RBAC, Shorts, CRM, portals
├── src/                      # Vite + React 19 SPA
│   ├── main.tsx              # Entry point (PWA install/SW registration + React root)
│   ├── App.tsx               # ErrorBoundary, TlcProvider, TlcWorkspaceRouter, modals
│   ├── store/useTlcStore.ts  # Central client state, URL routing & API orchestration
│   ├── lib/apiClient.ts      # Typed HTTP client & {ok,data} envelope unwrapping
│   ├── components/           # AppShell, AuthModal, drawers, cards, admin/CRM panels
│   ├── screens/              # 25+ route screens (public discovery, portals, CRM, admin)
│   ├── features/shorts/      # TLC Shorts feed, player, library & visit booking UI
│   ├── pwa/                  # Connectivity, install prompt & service worker lifecycle
│   ├── types/tlc.ts          # Shared TypeScript domain types
│   └── utils/                # Pricing, PSF, matching, categories, URL, map, permissions
├── supabase/migrations/      # 15 additive SQL migrations (unique timestamp prefixes)
├── db/migrations/            # Legacy SQL (project_edits.sql, visitor_analytics.sql)
├── docs/                     # Blueprints, security/deploy guides, DEV01–DEV06 records
├── public/                   # manifest.webmanifest, sw.js, robots.txt, media, PWA icons
├── scripts/                  # Audit/acceptance/regression test scripts & SQL fixtures
├── tests/                    # Unit, HTTP, PG & Playwright mobile browser tests
├── web/                      # Next.js integration reference (NOT the Vercel root)
├── vercel.json               # Full-stack Vite + Node 22.x serverless config
├── vite.config.ts            # React, Tailwind v4 & document reader asset plugin
└── tsconfig.json             # Strict TS config (noEmit)
```

### Vite / React Entry Points & Client Routes (`src/App.tsx`, `src/store/useTlcStore.ts`)
- **Entry:** `src/main.tsx` → registers `/sw.js` in production only (`cache` limited to immutable public assets; API/auth stay network-only) → mounts `<App />`.
- **Screens (`TlcWorkspaceRouter` switch on `route`):**
  - **Public / Discovery:** `dashboard` (`/`), `explore` (`/properties`), `projects` (`/projects`, `/developers`), `project-detail` (`/projects/:slug`), `property-detail` (`/properties/:slug`, **requires auth**), `flex` (`/flex`), `services` (`/services`), `shorts` (`/shorts`), `compare` (`/compare`), `saved` (`/saved`), `brokerage-calc` (`/calculators`), `pune-intel` (`/intelligence`).
  - **Role Workspaces (Authenticated):** `role-dashboard`, `upload`, `my-listings`, `tlc-connect`, `enquiries`, `reverification`, `matcher` (Broker/Staff get `ClientMatcherScreen`; others get `PublicRequirementRecommendations`).
  - **Admin / CRM / Operations:** `project-admin`, `calls`, `crm`, `pipeline`, `tenants`, `daily-ops`, `settings`.
- **Global Modals & Shell:** `AppShell`, `ErrorBoundary`, `PropertyDetailDrawer`, `AddEditPropertyModal`, `WhatsAppShareModal`, `AuthModal`.

### Express API Endpoints (`server/app.ts`)
- **Core Middleware:** CORS allowlist (`TLC_ALLOWED_ORIGINS`, never `*`; exposes/allows `X-TLC-Enforce-Duplicate-Check`, `X-TLC-Confirm-Distinct-Unit`, `X-TLC-Enforce-Completeness`), `express.json({ limit: '10mb' })`, `attachPrincipal`.
- **Health & Traffic:** `GET /api/health` (safe `releaseCommit`, DB ping, Master Sheet auth flag), `POST /api/traffic`, `GET /api/admin/traffic`.
- **Auth & Sessions:** `POST /api/auth/login`, `/register`, `/refresh`, `/logout`, `/resend-verification`, `/otp/send`, `/otp/verify`, `/reset-password`, `/reset-password/confirm`, `GET /api/auth/session`.
- **AI Intelligence:** `GET /api/ai/text-intake/status`, `POST /api/ai/text-intake`, mounted `createAiRouter` at `/api/ai/assistant/*` (`status`, `extract-property`, `extract-whatsapp`, `extract-document`, `extract-brochure`, `classify-photo`, `generate-description`, `match-lead`, etc.).
- **Public Properties, Projects & SEO:**
  - `GET /api/properties/public` (verified commercial only, redacted)
  - `GET /api/public/properties/:codeOrId` (**requires authenticated session — `401` anonymously**)
  - `GET /api/public/photos/:id/:mediaId`
  - `GET /api/projects`, `GET /api/public/projects/:idOrSlug`
  - `GET /api/og/image/property/:codeOrId`, `/api/og/image/project/:idOrSlug`, `/api/og/page`, `/api/og/page/:kind`, `/api/og/page/:kind/:slug`
  - `GET /sitemap.xml` & `GET /api/sitemap.xml`
  - `GET /api/public/shorts/status`, plus Shorts feed/library/visit routers
- **Properties & Media Mutations:** `GET /api/properties/mine`, `POST /api/properties`, `PATCH /api/properties/:id`, `GET/POST/PATCH /api/admin/central-media`, `POST /api/admin/central-media/reorder`, `DELETE /api/admin/central-media/:id`, `POST /api/projects/:id/sourcing`.
- **Admin, Governance & Diagnostics:** `GET /api/admin/schema-status` (includes `migrationAudit`), `GET /api/admin/dashboard-summary`, `GET /api/admin/operational-dashboard`, `GET /api/admin/inventory/reconciliation-status`, `GET /api/admin/listing-editor/:id`, `POST /api/admin/property-search`, `/api/admin/cards`, `GET /api/admin/users`, `GET /api/admin/project-contacts`, `POST /api/admin/projects`, `POST /api/admin/projects/:id/publication`, `PATCH /api/admin/projects/:id`, `createProjectCleanupRouter` (`/api/admin/projects`), `projectManagementRoutes` (`/api/projects`, `/api/admin/projects`), `developerRoutes` (`/api/developers`, `/api/admin/developers`), `createAdminRevenueRouter` (`/api/admin/revenue`).
- **Brokers, Developers, Enquiries, Referrals & CRM:**
  - `GET /api/referrals/my-token`, `GET /api/referrals/resolve`
  - Broker profile/claim/governance routes including `POST /api/brokers/claim-self`, `PATCH /api/admin/brokers/:id/claim`, `PATCH /api/admin/brokers/:id/governance`, `POST /api/admin/brokers/merge`, `DELETE /api/admin/brokers/:id`
  - `GET /api/enquiries/recipient`, `GET /api/enquiries`, `POST /api/enquiries`, `POST /api/enquiries/public`, `PATCH /api/enquiries/:id`
  - Mounted domain routers: `/api/beta/feedback`, `/api/intake`, `/api/developer`, `/api/crm/communications`, `/api/broker-network` (collaborations & disputes), CRM site visits & brokerage ledger (`/api/crm/deals`, `/api/crm/deals/:dealId/connector-collection`).

---

## 3. Core Business Rules & Guardrails

Sources: `docs/development/TLC_MASTER_BLUEPRINT_V1.md`, `docs/development/TLC_MASTER_COORDINATION.md`, `dev06/control-ledger`, `server/projections.ts`, `server/brokerQuota.ts`, `server/roles.ts`, `server/ai/config.ts`.

### Scope, Brand & Channels
- **Commercial-only public scope** (Pune & PCMC first). Residential exchange is strictly **private / verified-professional-only** (`noindex, nofollow, noarchive`, zero public/SEO exposure).
- **No paid services during beta** — unavailable integrations remain disabled (fail closed), never simulated or mocked as live.
- **Official TLC contact:** `+91 9766880099`. All enquiries route through TLC; `redactWhatsAppShareText` preserves `+91 9766880099` while stripping third-party phones, emails, and unit numbers.
- **No fabricated data:** Never invent statistics, testimonials, or missing property attributes. All AI drafts require human review.

### Privacy & Public Projection Guardrails
- **Allowlist-only projection (`server/projections.ts`):** `publicPropertyFields` strictly strips unknown persisted JSON fields.
- **Mandatory login for property details:** `GET /api/public/properties/:codeOrId` fails closed with `401 Unauthorized` for anonymous callers.
- **Private / On-Request pricing (`isPricePrivate`):** Exact numeric prices, `offers` JSON-LD, asking-price benchmarks, and filter side channels must never leak when `priceMode !== 'public'` (including `'on-request'` and `'private'`).
- **Approximate map privacy:** Public property detail pages and quick-view drawers snap coordinates to ~500m (`buildApproximateMapUrl` via `publicDetailMap`); exact address/unit numbers are disclosed only after approved enquiry.
- **Public project hygiene:** Non-staff `/api/projects` and `/api/public/projects/:idOrSlug` strip `towers`, `dataQualityFlagged`, and `mergedIntoProjectId`; merged/archived/draft projects are excluded publicly and from `/sitemap.xml` / OG. Placeholder developers (`Unknown Developer`, `Private Developer`, `N/A`, etc.) are scrubbed via `sanitizePublicDeveloperName`.
- **RBAC fail-closed:** Active staff endpoints require `tokenVerified === true && status === 'Active'`; `canViewConfidentialVault`, `canAccessBrokerNetworks`, `canSubmitProperty`, and `canAccessResidentialExchange` deny by default.

### Inventory, PSF, Pricing & Completeness Rules
- **Built-up PSF basis:** Distinguish carpet, built-up, and saleable areas explicitly; calculated values must be labeled estimates.
- **Verified public eligibility (`isVerifiedPublicAvailable`):** Requires `portfolio === 'Commercial'`, valid commercial tab, `archiveStatus === ACTIVE`, non-test/dummy, not closed (`LEASED`/`SOLD`/`NOT_AVAILABLE`/`WITHDRAWN`), `!sourceMissingFromMasterSheet`, `approvalStatus === 'Approved'`, `verificationStatus === VERIFIED`, confirmed live availability, area > 0, and finite positive `priceOrRent` matching `primaryAmountForProperty`.
- **12 commercial categories (Q021):** Office, Retail, Coworking/Flexible Workspace, Industrial, Warehouse/Logistics, Commercial Land, Hospitality, Food & Beverage, Healthcare/Wellness, Education/Institutional, Specialized Commercial, Commercial Buildings/Developments. Enforced on `POST`/`PATCH /api/properties` (`400 INVALID_COMMERCIAL_SUBTYPE`).
- **Intake gates:** `MAX_PROPERTY_PHOTOS = 20` (`400 MAX_PHOTOS_EXCEEDED`), **80% applicable-field completeness** (`X-TLC-Enforce-Completeness: 1` → `422 COMPLETENESS_BELOW_THRESHOLD`; Drafts & close/archive transitions bypass), explicit `Unfurnished` counts as answered, duplicate unit blocking (`409 DUPLICATE_UNIT_LISTING` unless active approval staff sends `X-TLC-Confirm-Distinct-Unit: 1`).
- **Compare limit (Q023):** Exactly **3 properties** (`COMPARISON_LIMIT = 3`); no project comparison and no saved searches.

### Brokerage, Quotas & AI Model Rules
- **Broker free active listing quota (`server/brokerQuota.ts`):** Updated in V1.1 from 10 → **`50`** (`DEFAULT_BROKER_FREE_LISTING_LIMIT = 50`, `paidSlotsEnabled: false`). Excludes `Draft`, `ARCHIVED`, and inactive availability (`SOLD`, `LEASED`, `NOT_AVAILABLE`, `WITHDRAWN`).
- **Commission models:**
  - Standard joint deal: **50:50 net split** (`calculateJointDealSplit`, integer paise, 20% external referral on TLC share, 18% GST, 7-working-day settlement after full collection & closure).
  - TLC Connector flexible model: **10%–25%** agreed TLC commission (`CONNECTOR_FLEX`), separate broker receivables, `Closed Lost` zeroes commission and locks receipts (`400`).
- **Free-tier Gemini allowlist (`server/ai/config.ts`):** Allowed: `gemini-3.5-flash-lite` (default), `gemini-4-hydrogen`. Explicitly blocked: paid-only (`gemini-4-carbon/neon/argon`, `gemini-3-pro-image`, etc.) and deprecated (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-pro`). Unverified models fail closed (`400 INVALID_MODEL`); missing key fails closed (`503 API_KEY_MISSING`).

---

## 4. Database & API Summary

### Single PostgreSQL Authority & Migrations
- **Database:** Supabase PostgreSQL (`cphnghmxnylcmpusmnvl`), accessed via `pg` Pool in `server/db.ts` and `server/*Postgres*.ts` (never PostgREST `anon`/`authenticated`).
- **Baseline core tables (`ALL_REQUIRED_TLC_TABLES`):** `tlc_user_profiles`, `tlc_properties`, `tlc_projects`, `tlc_central_media`, `tlc_broker_profiles`, `tlc_broker_requirements`, `tlc_reverification_requests`, `tlc_enquiries`, `tlc_audit_logs`.
- **Strict PG / metrics tables:** `tlc_metrics.project_contacts`, `tlc_metrics.sourcing_requests`, `tlc_metrics.project_edits`, `public.tlc_account_selections`, `public.tlc_selection_session_authority`, `auth.sessions` (read-only lookup).
- **15 additive migrations in `supabase/migrations/`** (all unique timestamp prefixes; duplicate `20261219100000_crm_brokerage_ledger.sql` removed in PR `#273`):
  1. `20261218060000_private_project_contacts.sql` → `tlc_metrics.project_contacts` (RLS + revoked)
  2. `20261218063500_sourcing_requests.sql` → `tlc_metrics.sourcing_requests` (RLS + revoked)
  3. `20261218220500_project_governance_audit.sql` → `tlc_projects` governance cols + `project_governance_audit`
  4. `20261219090000_crm_site_visits.sql` → `tlc_crm_site_visits`
  5. `20261219093000_crm_brokerage_ledger.sql` → `tlc_crm_deals`, `tlc_crm_deal_receipts`, `tlc_crm_deal_audit`
  6. `20261219100000_tlc_shorts_persistence.sql` → `tlc_shorts_p1_*`, `tlc_shorts_p3_*`, `tlc_shorts_p5_library`
  7. `20261219120000_beta_broker_intake_and_feedback.sql` → `tlc_beta_feedback`, `tlc_intake_invitations`, `tlc_sourcing_intake_submissions`
  8. `20261219120500_developer_portal_and_visit_version.sql` → `tlc_developer_project_contacts`, `tlc_developer_project_claims`
  9. `20261219121000_crm_whatsapp_communications.sql` → `tlc_crm_communications`
  10. `20261220122200_beta_private_tables_rls.sql` → RLS + `REVOKE ALL` for tables in #7–#9
  11. `20261221094500_project_directory_v1_foundation.sql` → V1 project cols, `project_field_audit`, `project_merge_preparations`
  12. `20261221113000_project_directory_v2_management.sql` → V2 data quality & developer proposal cols
  13. `20261221140000_project_directory_v3_developers_and_recovery.sql` → `tlc_developers`, V3 specs
  14. `20261223150000_broker_collaboration_and_disputes.sql` → `broker_collaborations`, `referral_disputes` (RLS + revoked)
  15. `20261223201000_residential_exchange_aggregates.sql` → `tlc_residential_exchange_aggregates` (2,137 live aggregate rows verified by DEV06; public routes remain closed)
  - *(Branch-only note)* `origin/dev03/tlc-dev03-p005-consolidated-20261224` (`ddac2c0`) registers **migration #16** in `ADDITIVE_MIGRATION_MANIFEST`.
- **Public vs. Private API Boundary:**
  - **Public (unauthenticated, allowlisted, scrubbed):** `/api/health`, `/api/properties/public`, `/api/projects`, `/api/public/projects/:idOrSlug`, `/api/public/shorts/status`, `/api/developers` (public router), `/api/og/*`, `/sitemap.xml`, `/api/referrals/resolve`, `POST /api/enquiries/public`, `POST /api/traffic`.
  - **Private (fail-closed `401`/`403`):** `/api/public/properties/:codeOrId`, `/api/properties/mine`, `POST/PATCH /api/properties*`, `/api/auth/session`, `/api/brokers/claim-self`, `/api/broker-network/*`, `/api/enquiries*`, `/api/crm/*`, `/api/developer/*`, `/api/ai/assistant/*`, `/api/admin/*`.

---

## 5. Active Multi-Agent Workstreams (DEV01–DEV06)

Source: `docs/development/TLC_DEV01..05_*.md` and `origin/dev06/control-ledger` (`TLC_CONTROL_LOCK.json`, `TLC_DEVELOPMENT_STATUS.md`).  
**Progress Metric:** Strict audit on `dev06/control-ledger` (`TLC_CONTROL_LOCK.json` @ `2026-12-24T04:16Z`) reports **72.6%** across 21 segments (`19×75 + 2×50`), **68.0%** production functional readiness, and **25.0%** residential workstream (note: earlier `TLC_DEVELOPMENT_STATUS.md` snapshot at `03:31Z` reported `85.7%` counting 9 segments live-verified on `3eba86e`).

| Stream | Completed / Merged to `main` | Active Branches / In Progress | Open / Superseded PRs |
|---|---|---|---|
| **DEV01** (DB, Inventory, Projects, Admin) | PR `#273` (`16f2f8e` — T-001 privacy, 12-cat subtypes, duplicate migration removal, authority matrix), PR `#276` via `#275` (`f59b578` — 20-photo cap, 80% gate), PR `#287` (`7620873` — P007/P008 close/archive bypass, central media RBAC, 15-mig audit), PR `#290` (`08a5d2a` — P009/P010 CORS `X-TLC-*`, PATCH/cover locks, `tokenVerified` parity). | `dev01/tlc-dev01-p009-20261224` (`bb14fbd`), earlier `p003`–`p008` branches. Manual `TLC-DEV01-P005` active: 171-item inventory reconciliation queue & DB integrity. | `#282` superseded by `#287`; `#223` (`tlc/intake-v2-compact-ui`) superseded by `#292`. `#216` superseded. |
| **DEV02** (Public UI, Search, Mobile, PWA) | PR `#230` via `#275` (`f59b578` — approximate map privacy, Flex/Services routing, direct routes), PR `#279` (`527f3ed` — P007 live `Portal Listed` project visibility & homepage `featuredProjects`), PR `#284` (`e28afcc` — P008–P010 split map, Q025 filters, compare-3, Managed Offices CRM), PR `#293` (`6493e74` — `#267` mobile dashboard baseline PASS on Pixel 7 & iPhone 13), PR `#296` (`29ee4d3` — 3-mode posting form, `PropertyMediaCard`, min/max filters). | **Current branch:** `dev02/tlc-dev02-p011-20261224` (`aa1e97d` — 12-cat `publicSearchUrl`, Corporate/Investment solutions, Project/Compare print brochures, Flex/Services/Map UX; `439/439` local tests PASS). Needs PR & merge. | `#217` (`dev2/auto-cycle`) superseded — ready to close. |
| **DEV03** (Auth/RBAC, Portals, CRM, Deals) | PR `#231` (`7dfed58` — Broker Connect + RLS, quota UI, deal outcomes, site visits, WhatsApp log), PR `#274` (`0070aaf` — `#263` developer isolation), PR `#283` (`3eba86e` — B-07 `claim-self` fix, `CONNECTOR_FLEX`, `canAccessResidentialExchange()`). | `origin/dev03/tlc-dev03-p005-consolidated-20261224` (`ff5340c` — consolidates `#285`+`#288` + Private Residential Exchange routes + migration #16), `dev03/tlc-dev03-p008-20261224` (`4d59c78` — developer >90% readiness, 30-day reconfirmation, CP offers & empanelment). | Open PRs `#285` & `#288` (consolidated in `p005-consolidated`). `#214` superseded by `#231`. `#221` (`development/tlc-auth-001`) **frozen** pending founder decision. |
| **DEV04** (AI, Market Intel, Calculators, SEO) | PR `#272` via `#275` (`f59b578` — 12-cat AI/matcher, 18 calculators, T-006 OG/JSON-LD privacy, sitemap, broker nav), PR `#281` (`e32c07a` — P006 furnishing/comma-budget, pre-leased extraction, EMI horizon, `robots.txt`). | `origin/dev04/tlc-dev04-p009-20261224` (`9cc9ee6` — extractor/matcher precision, privacy scrubbing, marketing price sync & calculator breakdowns), `origin/dev04/tlc-seo-local-p001` (`94743b7` — local commercial SEO landing pages, canonical slugs & SSR/sitemap governance). | Open PRs `#294` (SEO local) & `#291` (DEV04 P007–P009). `#286` & `#289` folded into `#291`. `#233` superseded by `#272`. |
| **DEV05** (Integration / Flex, Shorts, Services) | PR `#275` (`f59b578` — consolidated DEV1–4 integration). Now reassigned in P005 to Flex, Managed Offices, Shorts & Commercial Services. | `origin/dev05/tlc-dev05-p005-20261224` (`14768e9` — Flex/Coworking, playable Shorts vertical reels, Services marketplace & operational desk). | Included in `origin/dev06/final-release-p005` (`870ff85`). |
| **DEV06** (Control Ledger & Release Controller) | Merged PR `#277` (`a139ef4` — V1.1 50 free listings, 10–25% Connector, Unfurnished fix), `#283` (`3eba86e`), `#290`, `#292` (`2756203` — Property Form Final V2), `#293`, `#296` (`29ee4d3`). Control lock `DEV06-20261224T0410Z-P005` cleanly released (`status: idle`). | `origin/dev06/final-release-p005` (`19c6677`) — staging integration combining `dev05-p005`, `dev04-p002`, `dev03-p005-consolidated`, `dev04/tlc-seo-local-p001`, and `dev04-p009`. `origin/dev06/control-ledger` (`2236f8b`) — **NEVER MERGE** control ledger PR `#232`. | `#232` (`draft`, control ledger — DO NOT MERGE). |

---

## 6. Current Blockers, Known Bugs & Immediate Next Priorities

### Current Blockers & Open Risks
1. **Render Production Deploy Lag:** `https://www.theleasingcompany.in` is still serving **`3eba86e`** while `origin/main` has advanced to **`29ee4d3`** (ahead by PRs `#284`, `#287`, `#290`, `#292`, `#293`, `#296`). Live acceptance of those features and updated `/sitemap.xml`, `/robots.txt`, `/calculators` SEO headers awaits Render deploy/promotion.
2. **Manual Parallel Runs & Shared-File Reservations (`TLC_CONTROL_LOCK.json`):** `server/app.ts`, `package.json`, `src/lib/apiClient.ts`, `src/store/useTlcStore.ts`, `server/db.ts`, `server/projections.ts`, `server/roles.ts`, `src/types/tlc.ts`, and `supabase/migrations/*` have explicit owners; all merges must go sequentially through **DEV06**.
3. **Live Supabase Migration & Schema Confirmation:** DEV06 P003 verified live `tlc_residential_exchange_aggregates` (`2,137` rows) and `/api/public/shorts/status` (`available: true`) on `3eba86e`, but **migration #16** (on `dev03-p005-consolidated`) and full `GET /api/admin/schema-status` confirmation on `7620873+` remain pending operator verification.
4. **Inventory Verification Queue:** `171` active verification-queue properties remain held pending field verification (do not bypass `isVerifiedPublicAvailable`).
5. **Shorts Content Seed (Q033):** Infrastructure & status endpoint are live, but reaching the target 200 approved videos requires rights-cleared commercial video assets.
6. **Live Gemini / CRM Demand Feed:** `GET /api/ai/assistant/status` requires authenticated staff session; live free-tier `GEMINI_API_KEY` validation on Render and live CRM active-requirement demand feed for `PuneIntelligenceScreen` (`summarizeSupplyDemand`) are still pending.
7. **GitHub Branch Protection & `push:main` CI:** Issue `#268`/`#269` — adding `tlc-p0-consolidated` + mobile acceptance checks to `push:main` and enabling branch protection requires founder/repo-admin action.
8. **Frozen / Superseded PR Hygiene:** PR `#221` (`development/tlc-auth-001`) is frozen pending founder decision vs PR `#234`; superseded PRs (`#214`, `#216`, `#217`, `#223`, `#233`, `#282`, `#286`, `#289`) should be closed once successors are verified.
9. **Local Test Limitations (Windows Sandbox):** Playwright Python scripts (`tests/mobile-*-browser.test.py`) cannot run in the sandboxed WindowsApps Python environment, and PostgreSQL fixture tests require `TEST_DATABASE_URL` — verify both via GitHub Actions CI.

### Immediate Next Priorities (Ordered)
1. **Promote `origin/main` (`29ee4d3`) on Render** and run live smoke checks across `/api/health`, `/properties`, `/projects` (confirming `Gera Imperium Alpha` `prj-cp-0197`), `/developers`, `/flex`, `/services`, `/compare`, `/saved`, `/calculators`, `/intelligence`, `/sitemap.xml`, `/robots.txt`, and authenticated `GET /api/admin/schema-status` + `GET /api/ai/assistant/status`.
2. **Finish DEV06 Sequential Integration (`dev06/final-release-p005` @ `19c6677` + `dev02/tlc-dev02-p011-20261224` @ `aa1e97d`):** Run full GitHub Actions CI (including PostgreSQL parity & Playwright mobile acceptance), merge sequentially into `main`, and verify zero regressions across shared files (`server/app.ts`, `package.json`, `src/store/useTlcStore.ts`).
3. **Close Superseded PRs** (`#214`, `#216`, `#217`, `#223`, `#233`, `#282`, `#286`, `#289`) and resolve founder decision on frozen PR `#221`. Keep draft PR `#232` (`dev06/control-ledger`) unmerged permanently.
4. **Apply/Verify Additive Migration #16** (if introducing `dev03-p005-consolidated`) under authorized operator supervision with backup first, then continue P1 broker/developer monetization (`P1-01`–`P1-06`) and P2/P3 items (heatmap/transit layers, coworking self-serve calendar, vendor quote/order flow, rights-cleared Shorts seed).
