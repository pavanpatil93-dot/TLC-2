# TLC V2.0 — Phase 01: Critical Security Remediation, Git Containment & Supabase Integration Plan

**Date:** 11 December 2026  
**Scope:** Phase 01 — Critical Security Remediation Only  
**Authoritative Repositories & Infrastructure:**
- GitHub Repositories: `pavanpatil93-dot/TLC-2` (Integration Branch: `integration/tlc-broker-production-release`, PR #15, commit `5c3f282b3e2aee3112fcd46981cfd7e693928041`) and historical `pavanpatil93-dot/Tlc-1`
- Vercel Project: `tlc2-web-preview` (`prj_paGYSQJAHqq2NGuy2Rr4b85M5IWh`)
- Supabase Project: `cphnghmxnylcmpusmnvl`
- Authorized Master Sheet ID: `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`
- Production Domain: `https://theleasingcompany.in`

---

## 1. Summary of Direct Code & Asset Remediations Executed

### 1.1 Purged Publicly Accessible CRM & Database Dumps (`/public/assets/aistudio/`)
The following confidential database exports and source archives were physically deleted from `/public/assets/aistudio/` so they are never copied into `/dist/` or served statically:
1. `/public/assets/aistudio/TLC-1_MASTER_DATABASE___CRM___COMMERCIAL___RESIDENTIAL___Schema_v1_e524d80a` (**2,844,129 bytes** — contained 6,082 live CRM leads, client mobile numbers, LinkedIn URLs, and requirement notes).
2. `/public/assets/aistudio/TLC1_GOOGLE_AI_STUDIO_UPDATE_BUNDLE_21e6fa81.zip` (**546,000 bytes** — contained `TLC-1_MASTER_DATABASE__CRM__COMMERCIAL__RESIDENTIAL__Schema_v1.xlsx`, `actual_crm.json`, `actual_inventory.csv`, and `starter_inventory_120.csv`).
3. `/public/assets/aistudio/Tlc-1-property-card-redesign_cbbebdc8.zip` (**267,565 bytes** — contained embedded CRM and inventory source files).
4. `/public/assets/aistudio/tlc1_pune_real_estate_intelligence_v2_422e5eb3.zip` (**13,205 bytes** — internal market intelligence archive).

Only verified public brand logo assets (`6958.png_aa4b4ab1.png`, `6959.png_f92cc478.png`, `tlc_commercial_logo_exact_6444624c.png`, `tlc_residential_logo_exact_a3ef4828.png`, `unnamed_247829d2.png`) remain in `/public/assets/aistudio/`.

### 1.2 Eliminated Client-Bundle Confidential Data Leakage (`/src/data/*` & `/src/utils/*`)
1. **`/src/data/seedInventory.ts`**:
   - Removed all private property owner names, owner mobile numbers (`ownerPhone`), broker phone numbers (`brokerPhone`), and confidential unit/office door numbers (`unitNo`, e.g., `427`, `1026`, `908`, `T.2-103`, `604-605`, `G-01`, `C-1904`) from the client-bundled catalog.
   - Preserved `towerName` (`Tower 1`, `Tower 2`) so centralized project & tower media inheritance continues to work without exposing private unit numbers.
   - Restricted unverified inventory rows in `parseSanitizedLeaseRows()` to `import.meta.env.DEV` only so production client bundles ship only verified public listings.
2. **`/src/data/seedCrm.ts`**:
   - Replaced all real client phone numbers and landlord names with synthetic development placeholders (`9000555101`–`9000555108`, `TLC Protected Owner`).
   - Gated `SEED_CRM_LEADS`, `SEED_DEALS`, and `SEED_CALLS` behind `import.meta.env.DEV ? DEV_* : []` so Vite tree-shakes all demonstration CRM records out of production builds.
3. **`/src/data/seedWorkspace.ts`**:
   - Stripped all hardcoded staff PINs (`1234`, `2222`, `3333`, `4444`, `5555`) and demo account passwords (`broker123`, `owner123`, `gera123`, `client123`).
   - Replaced all staff, broker, owner, tenant, and enquiry mobile numbers with synthetic `9000555xxx` dev-only numbers and stripped private unit numbers.
   - Gated `SEED_EMPLOYEES`, `SEED_USER_ACCOUNTS`, `SEED_TENANTS`, `SEED_TENANT_ISSUES`, `SEED_BROKERS_VENDORS`, `SEED_DAILY_REPORTS`, and `SEED_ENQUIRIES` behind `import.meta.env.DEV ? DEV_* : []`.
4. **`/src/data/seedPuneIntelligence.ts` & `/src/utils/brokerNetwork.ts`**:
   - Removed `builderPocPhone` from `SEED_PROJECTS`.
   - Removed hardcoded `contactPhone` from `SEED_BROKER_REQUIREMENTS` and isolated `SEED_BROKER_REQUIREMENTS` to `import.meta.env.DEV`.

### 1.3 Removed Production Authentication Bypasses & Simulated OTPs
1. **`/src/store/useTlcStore.ts`**:
   - Blocked `sendMobileOtp` and `verifyMobileOtp` from generating or accepting client-side random 6-digit OTPs when `!import.meta.env.DEV`.
   - Blocked `signInWithGoogleDemo` from minting unverified sessions when `!import.meta.env.DEV`.
   - Blocked `resetPassword` from performing unverified local password resets when `!import.meta.env.DEV`.
   - Blocked `switchAccount` in production (`!import.meta.env.DEV`).
   - Enforced non-empty credential checks in `signInWithEmail` (`!acc.passwordOrPin || !passwordOrPin.trim()`) so blank passwords/PINs are always rejected.
   - Changed default `settings.revealConfidentialPhones` to `false`.
2. **`/src/components/AuthModal.tsx` & `/src/components/BrokerNetworkModals.tsx`**:
   - Removed hardcoded `setTeamPin('1234')` from `AuthModal.tsx`.
   - Restricted simulated OTP display banners and demo Google sign-in buttons strictly to `import.meta.env.DEV`.
   - Blocked client-side simulated OTP generation in `BrokerProfileFormModal` and `ClaimBrokerProfileModal` when `!import.meta.env.DEV`.

---

## 2. Potentially Exposed Files in GitHub History & Existing Deployments + Containment Plan

### 2.1 Inventory of Historical Exposures Across `pavanpatil93-dot/TLC-2` & `pavanpatil93-dot/Tlc-1`
Based on repository audit records (`/docs/integration/AI_STUDIO_SOURCE_AUDIT_2026-11-10.md`, `/docs/integration/AI_STUDIO_LATEST_ZIP_AUDIT_2026-11-11.md`, `/docs/TLC1_FINAL_INTEGRATION_GATE.md`), the following files exist in prior Git commits, PR branches, or earlier Vercel preview deployments:

| Category | Historical File Path(s) | Exposure Risk | Status in Working Tree |
| :--- | :--- | :--- | :--- |
| **Raw CRM Database Dump** | `public/assets/aistudio/TLC-1_MASTER_DATABASE___CRM___COMMERCIAL___RESIDENTIAL___Schema_v1_e524d80a` | **CRITICAL** — 6,082 CRM leads with client names, mobile numbers, LinkedIn profiles, and deal notes | **Deleted** & added to `.gitignore` |
| **Nested ZIP Archives with XLSX/CSV/JSON** | `public/assets/aistudio/TLC1_GOOGLE_AI_STUDIO_UPDATE_BUNDLE_21e6fa81.zip`<br>`public/assets/aistudio/Tlc-1-property-card-redesign_cbbebdc8.zip`<br>`public/assets/aistudio/tlc1_pune_real_estate_intelligence_v2_422e5eb3.zip` | **CRITICAL** — Contains full Excel workbook and JSON/CSV dumps of CRM + Inventory | **Deleted** & added to `.gitignore` |
| **Android Raw Asset Dumps** (in GitHub `main` / Android tree) | `app/src/main/assets/actual_crm.json`<br>`app/src/main/assets/actual_inventory.csv`<br>`app/src/main/assets/starter_inventory_120.csv` | **CRITICAL** — Bundled directly inside APK assets in GitHub repository | Added to `.gitignore`; must be removed from GitHub Android branch before APK release |
| **Client-Bundled Owner Contacts & Unit Numbers** | `src/data/seedInventory.ts`<br>`src/data/seedCrm.ts`<br>`src/data/seedWorkspace.ts` | **HIGH** — Compiled into Vite client JS chunk (`dist/assets/index-*.js`) in earlier preview deployments | **Sanitized & Dev-Isolated** (0 matches in production bundle) |
| **Firebase Applet Config** | `firebase-applet-config.json` | **MEDIUM** — Public Web API key (`AIzaSyBSuClaqjnPHoqvVyvyWX6gAmZbCvY2GM8`) and OAuth Client ID (`93769886835-...`) committed in repo | Restrict HTTP referrers in GCP Console or rotate if unused |
| **Android Signing Config** | `app/build.gradle.kts` (`debug.keystore` fallback) | **MEDIUM** — Release build fallback to debug keystore in historical commits | Enforce `TLC_UPLOAD_STORE_FILE` CI secret outside repo |

### 2.2 Containment & Remediation Plan (Staged — No Unapproved Git History Rewrite Executed)
In compliance with Rule 7 (*"Do not rewrite Git history or modify production permissions without approval"*), no destructive `git filter-repo` or force-push has been executed. Once approved by the repository owner, execute the following containment sequence:

1. **Immediate Vercel Preview & Production Cache Invalidation:**
   - Redeploy `tlc2-web-preview` (`prj_paGYSQJAHqq2NGuy2Rr4b85M5IWh`) from the remediated commit with **Clear Build Cache** enabled so `/assets/aistudio/*MASTER_DATABASE*` and old JS chunks are no longer served from Vercel's CDN edge.
   - Disable or delete obsolete Vercel preview deployments linked to pre-remediation commits (`49ae6014`, `5c3f282b`, etc.).
2. **Git History Purge Checklist (Execute Only After Explicit Owner Approval):**
   ```bash
   # 1. Back up the bare repository before rewriting history
   git clone --mirror git@github.com:pavanpatil93-dot/TLC-2.git TLC-2-backup.git

   # 2. Remove confidential dumps from all historical commits across all branches/tags
   git filter-repo --invert-paths \
     --path public/assets/aistudio/TLC-1_MASTER_DATABASE___CRM___COMMERCIAL___RESIDENTIAL___Schema_v1_e524d80a \
     --path public/assets/aistudio/TLC1_GOOGLE_AI_STUDIO_UPDATE_BUNDLE_21e6fa81.zip \
     --path public/assets/aistudio/Tlc-1-property-card-redesign_cbbebdc8.zip \
     --path public/assets/aistudio/tlc1_pune_real_estate_intelligence_v2_422e5eb3.zip \
     --path app/src/main/assets/actual_crm.json \
     --path app/src/main/assets/actual_inventory.csv \
     --path app/src/main/assets/starter_inventory_120.csv

   # 3. Force-push cleaned history and request GitHub Support / GC cache purge for orphaned commit SHAs
   ```
3. **Credential Rotation Checklist:**
   - **Supabase Project (`cphnghmxnylcmpusmnvl`):**
     - Rotate database password used in `TLC_DATABASE_URL` and `TLC_DIRECT_URL`.
     - Rotate `SUPABASE_SERVICE_ROLE_KEY` (if ever used in local `.env` files) and verify Row-Level Security (RLS) policies on all tables so `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` can only read public verified listings.
   - **Google Cloud / Master Sheet (`1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`):**
     - Rotate the Service Account private key (`TLC_GOOGLE_PRIVATE_KEY` for `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL`) in Google Cloud Console → IAM & Admin → Service Accounts → Keys.
     - Audit Google Sheet sharing permissions on `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` to ensure link-sharing is set to **Restricted** (only authorized TLC Google accounts and the server-side Service Account email).
   - **Internal API & Signing Secrets:**
     - Rotate `TLC_API_KEY`, `TLC_REFERRAL_SIGNING_SECRET`, and `TLC_TURNSTILE_SECRET` in Vercel Environment Variables (`Production` and `Preview`).
   - **GCP / Firebase Key (`gen-lang-client-0363046519`):**
     - In Google Cloud Console → APIs & Services → Credentials, restrict `AIzaSyBSuClaqjnPHoqvVyvyWX6gAmZbCvY2GM8` by HTTP referrer (`https://theleasingcompany.in/*`) and API scope, or delete the key if Firebase is fully superseded by Supabase (`cphnghmxnylcmpusmnvl`).
   - **Staff & Broker Credentials:**
     - All previously hardcoded PINs (`1234`, `2222`, `3333`, `4444`, `5555`) and demo passwords (`broker123`, `owner123`, `gera123`, `client123`) are permanently invalidated. Issue individual Supabase Auth invitations (`@theleasingcompany.in`) with mandatory MFA for Admin accounts.

---

## 3. Unified Frontend–Backend Integration Plan (Existing Supabase Infrastructure `cphnghmxnylcmpusmnvl`)

This integration plan connects the redesigned TLC V2.0 frontend (Priorities 01–03: Role-Based Navigation, Reverification Required Inventory, Centralized Project Media, and TLC CONNECT Broker Network) to the authoritative Next.js (`web/`) backend and existing Supabase project (`cphnghmxnylcmpusmnvl`) **without creating unnecessary tables or running unapproved schema migrations**.

### 3.1 Environment Configuration (Reusing Existing `.env.example` Contract)
| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_TLC_SUPABASE_URL` | Public / Client & Server | `https://cphnghmxnylcmpusmnvl.supabase.co` |
| `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` | Public / Client & Server | RLS-restricted anonymous/authenticated JWT client |
| `TLC_DATABASE_URL` | **Server-Only (`web/`)** | Pooled Postgres connection (`pgbouncer=true`) for Next.js Route Handlers |
| `TLC_DIRECT_URL` | **Server-Only (`web/`)** | Direct Postgres connection (port 5432) |
| `TLC_MASTER_SHEET_ID` | **Server-Only (`web/`)** | Authorized Master Sheet `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` |
| `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL` | **Server-Only (`web/`)** | Server-side Google Sheets reader/writer identity |
| `TLC_GOOGLE_PRIVATE_KEY` | **Server-Only (`web/`)** | Server-side PEM key (never exposed to `NEXT_PUBLIC_*` or `VITE_*`) |

### 3.2 Strict Server-Side Data Projection Boundary (Zero Owner/Unit Leakage)
All property and broker queries from Supabase / Master Sheet sync must pass through three strict DTO projection tiers in Next.js Route Handlers (`web/src/app/api/...`):

1. **Tier 1 — Public & Client Projection (`GET /api/properties/public`)**
   - **Access:** Anonymous visitors (`GUEST`), `CLIENT`, `OWNER`, `BROKER`.
   - **Filter:** `isPublished = true AND availabilityStatus = 'Available' AND verificationStatus IN ('Verified', 'Updated Today')`. Sold, leased, withdrawn, and unverified rows are excluded at the SQL `WHERE` clause.
   - **Included Fields:** `id`, `code`, `portfolio`, `transactionType`, `propertyType`, `projectName`, `towerName`, `location`, `carpetAreaSqFt`, `builtUpAreaSqFt`, `furnishing`, `askingRent`, `askingPrice`, `pricePerSqFt`, `verificationStatus`, `lastVerifiedDate`, and resolved public media (`propertyPhotos` + inherited `projectPhotos`).
   - **Explicitly Excluded at Server Boundary:** `unitNo`, `ownerName`, `ownerPhone`, `brokerName`, `brokerPhone`, `sourceNotes`, `googleSheetRowId`.

2. **Tier 2 — Registered Broker & Admin Reverification Projection (`GET /api/properties/reverification`)**
   - **Access:** Authenticated `BROKER` (verified status) and `ADMIN` / `EXEC_TEAM` (validated via Supabase JWT session cookie).
   - **Filter:** `availabilityStatus = 'Available' AND verificationStatus IN ('Unverified', 'Expired')`.
   - **Included Fields:** Public specifications + `lastVerifiedDate` + mandatory `availabilityRequiresReconfirmation: true` flag.
   - **Explicitly Excluded for Brokers:** `unitNo`, `ownerName`, `ownerPhone`, `brokerPhone`. Brokers trigger `POST /api/reverification-requests` which logs the request in Supabase and generates the TLC Desk (`+91 9766880099`) notification.

3. **Tier 3 — Admin Confidential Vault Projection (`GET /api/admin/properties/[code]/confidential`)**
   - **Access:** Strictly `ADMIN` and authorized `EXEC_TEAM` (`@theleasingcompany.in` verified Supabase session + server-side role claim check).
   - **Included Fields:** `unitNo`, `ownerName`, `ownerPhone`, `brokerName`, `brokerPhone`, `masterSheetTab`, `masterSheetRow`. Every read is logged to the server audit trail.

### 3.3 Authentication & Session Unification (Replacing Local Simulated Auth)
1. **Supabase Auth Providers (`cphnghmxnylcmpusmnvl`):**
   - **Email + Password & Magic Link:** Used for Clients, Owners, Brokers, and `@theleasingcompany.in` Staff/Admin accounts.
   - **Phone OTP (Twilio / MessageBird via Supabase Auth):** Replaces the disabled client-side `sendMobileOtp` / `verifyMobileOtp` functions with `supabase.auth.signInWithOtp({ phone })` and `supabase.auth.verifyOtp({ phone, token, type: 'sms' })`.
   - **Google OAuth:** Replaces `signInWithGoogleDemo` with `supabase.auth.signInWithOAuth({ provider: 'google' })`.
2. **Role Resolution (`user_metadata.role` & Server Verification):**
   - Self-registered `BROKER` and `OWNER` accounts default to `status = 'Pending Approval'` until TLC Admin verifies their RERA/ownership in the Admin Console.
   - `ADMIN` role assignment is blocked on public sign-up endpoints and can only be granted server-side to verified `@theleasingcompany.in` accounts.

### 3.4 TLC CONNECT Broker Directory & Master Sheet Sync Architecture
1. **Server-Side Master Sheet Sync (`/api/admin/sync/master-sheet`):**
   - Reads `Commercial Brokers`, `Residential Brokers`, and inventory tabs from `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` on the server using `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL`.
   - Upserts sanitized broker directory records (`name`, `company`, `segments`, `workingLocations`, `specializations`, `associatedProjects`) into the existing Supabase broker directory state.
   - **Privacy Gate:** `phone` and `whatsappPhone` are only returned by `GET /api/brokers` when `verificationStatus = 'Verified' AND contactSharingEnabled = true` and the caller has an active verified `BROKER` or `ADMIN` Supabase session. Otherwise, phone fields are stripped from the JSON response and introductions route through TLC Desk (`+91 9766880099`).
