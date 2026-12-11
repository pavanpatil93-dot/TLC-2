# TLC V2.0 — Phase 02 Secure Production Backend Integration & Deployment Audit

**Target Production Domain:** `https://theleasingcompany.in`  
**Supabase Project:** `cphnghmxnylcmpusmnvl` (`https://cphnghmxnylcmpusmnvl.supabase.co`)  
**Authorized Master Sheet ID:** `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`  
**Official TLC Desk WhatsApp:** `+91 9766880099`

---

## 1. Unified Production Architecture (Vite + Vercel Serverless APIs)

A single production web architecture serves both the Vite SPA frontend and all authenticated server-side APIs on both Vercel and local Node preview:

- **Vercel Full-Stack Deployment (`/vercel.json` + `/api/index.ts`):**
  - `vercel.json` builds the Vite frontend into `/dist`, packages `/api/index.ts` as a Vercel Node.js Serverless Function (`maxDuration: 30`), and rewrites all `/api/(.*)` traffic directly to `/api/index.ts` so `/api/*` routes are live server-side APIs (never static-only fallbacks).
  - `/server/runtime.ts` caches a shared lazy singleton (`config`, `pg.Pool`, `SupabaseAuthService`, `MasterSheetService`, Express `app`) reused across warm Vercel serverless invocations and local Node dev (`server.ts`).
- **Authentication Without Service-Role Key:**
  - Uses the existing TLC2-Staging Supabase project (`cphnghmxnylcmpusmnvl`) exclusively with the **anon / publishable key** (`NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY`).
  - `TLC_SUPABASE_SERVICE_ROLE_KEY` is **not required and not requested**.
- **Server-Side Modules (`/server/*`):**
  - `/server/config.ts` — Validates environment variables strictly on the server, rejects template placeholders, extracts and enforces the authorized Master Sheet ID (`1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`), and binds Supabase Auth to `cphnghmxnylcmpusmnvl`.
  - `/server/auth.ts` — Connects directly to Supabase Auth (`signInWithPassword`, `signUp`, `signInWithOtp`, `verifyOtp`, `resetPasswordForEmail`, `getUser`) via the anon/publishable key. Fails closed with `503 SUPABASE_AUTH_NOT_CONFIGURED` if unconfigured; zero simulated login or OTP codes.
  - `/server/roles.ts` — Authoritative server-side RBAC policy. Blocks self-registration as `Admin`/`Super Administrator`/staff and enforces `@theleasingcompany.in` domain verification for internal team access.
  - `/server/projections.ts` — Strict DTO projections stripping `ownerName`, `ownerPhone`, `brokerName`, `brokerPhone`, and `unitNumber` from all public and broker-level responses. Broker phone numbers are returned only when `verificationStatus === 'Verified'`, `accessStatus === 'Active'`, and `contactSharingEnabled === true`.
  - `/server/db.ts` — Parameterized PostgreSQL repository (`pg.Pool` on `TLC_DATABASE_URL`, serverless-tuned pool limits) with persistent `tlc_user_profiles` registration upsert and immutable `tlc_audit_logs`. Never executes DDL or migrations automatically.
  - `/server/masterSheet.ts` — Server-side Google Service Account RS256 JWT + Google Sheets API v4 client targeting strictly `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`, excluding Sold/Leased/Withdrawn rows and skipping raw CRM/contact sheets.
  - `/server/app.ts` — Strict origin-checked CORS (honoring `TLC_ALLOWED_ORIGINS`, `theleasingcompany.in`, and `tlc2-web-preview*.vercel.app`), security headers, JSON `404` for unknown `/api/*` routes, and authenticated REST endpoints (`/api/health`, `/api/auth/*`, `/api/properties/public`, `/api/properties/reverification`, `/api/properties/:idOrCode/confidential`, `/api/properties`, `/api/reverification-requests`, `/api/admin/reverification/:propertyId/approve`, `/api/projects`, `/api/brokers`, `/api/broker-requirements`, `/api/enquiries`, `/api/admin/sync/master-sheet`).

---

## 2. Required Environment Variables (Names Only — Never Commit Values)

Set these in Vercel Project Settings (Production & Preview). **`TLC_SUPABASE_SERVICE_ROLE_KEY` is NOT required.**

| Variable Name | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_TLC_SUPABASE_URL` | Server / Auth | Existing Supabase project URL (`https://cphnghmxnylcmpusmnvl.supabase.co`) |
| `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` | Server / Auth | Supabase anon / publishable key for user authentication |
| `TLC_DATABASE_URL` | Server-only | Supabase PostgreSQL connection string (use Transaction/Session Pooler URL for Vercel serverless) |
| `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL` | Server-only | Google Service Account email granted access to the authorized Master Sheet |
| `TLC_GOOGLE_PRIVATE_KEY` | Server-only | Google Service Account PEM private key (escaped `\n`) |
| `TLC_MASTER_SHEET_ID` | Server-only | Must equal `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` |
| `TLC_PUBLIC_HOSTNAME` | Server-only | Canonical origin (`https://theleasingcompany.in`) |
| `TLC_ALLOWED_ORIGINS` | Server-only (Optional) | Comma-separated additional allowed browser origins |
| `TLC_MASTER_APPROVAL_WRITES` | Server-only (Optional) | Set `true` only if approved write-back to Master Sheet is desired (defaults `false`) |
| `TLC_STAFF_SIGN_IN` | Server-only (Optional) | Enables `@theleasingcompany.in` staff login (defaults `true`) |

---

## 3. Audit of Previous Deployments for Exposed Confidential Assets

### A. Cleaned in This Workspace (`/public/assets/aistudio/`)
Deleted 6 unreferenced legacy mockup/screenshot files (~5.4 MB) that were previously served publicly under `/assets/aistudio/`:
- `image_3134c812.png` — **Deleted**
- `screenshot_1_a70bb2da.png` — **Deleted**
- `Screenshot_20261113_012521_Ascend___Aurea_7c1a4d81.jpg` — **Deleted**
- `Screenshot_20261113_012526_Ascend___Aurea_a3fa75f4.jpg` — **Deleted**
- `Screenshot_20261113_012531_Ascend___Aurea_ebceceae.jpg` — **Deleted**
- `TLC_1_Property_Card_Visualisation_484a5a65.png` — **Deleted**

Retained ONLY the 2 official brand logo assets referenced by `TlcLogo.tsx` and `index.html`:
- `/public/assets/aistudio/6958.png_aa4b4ab1.png`
- `/public/assets/aistudio/6959.png_f92cc478.png`

### B. External Deployments & Repositories Requiring Operator Verification / Purge
Because this build container does not hold GitHub or Vercel admin credentials, the following external artifacts MUST be audited and purged directly by an authorized TLC administrator:

1. **Vercel Project `tlc2-web-preview` (`prj_paGYSQJAHqq2NGuy2Rr4b85M5IWh`):**
   - Inspect all historical preview and production deployments (`https://theleasingcompany.in` and `*.vercel.app` preview URLs).
   - Delete or expire any prior deployment that bundled static inventory/broker CSVs, JSON snapshots, or legacy `seedInventory.ts` / `seedWorkspace.ts` / `seedCrm.ts` records.
   - Verify no `NEXT_PUBLIC_*` variable contains a Service Role key, DB URL, or Google private key.
2. **GitHub Repositories (`pavanpatil93-dot/TLC-2` & historical `pavanpatil93-dot/Tlc-1`):**
   - Check branches (`main`, `integration/tlc-broker-production-release`, PR `#15`) and Android `app/src/main/assets/` for previously committed CSV/ZIP CRM exports, owner phone spreadsheets, or hardcoded staff PINs.
   - Confirm repository visibility is **Private** during remediation.
3. **Production CDN / Edge Caches:**
   - Purge Vercel / Cloudflare / DNS edge caches immediately after deploying the sanitized Phase 02 build so cached JS chunks from earlier builds cannot be retrieved.

---

## 4. Credential Rotation & Historical Git Exposure Remediation Checklist

> **EXECUTION POLICY:** Do **NOT** rewrite Git history or rotate live credentials without explicit written approval from the TLC repository & infrastructure owner. Execute these steps in order once approved:

### Step 1 — Containment (Before Rotation)
- [ ] Confirm `pavanpatil93-dot/TLC-2` and `pavanpatil93-dot/Tlc-1` are set to **Private** (or archive legacy repos after export).
- [ ] Export a full forensic inventory of commits touching `src/data/*`, `public/*`, `app/src/main/assets/*`, `.env*`, or `*.csv` / `*.zip` files.
- [ ] Restrict Vercel Preview URLs behind Vercel Authentication so historical previews are not publicly enumerable.

### Step 2 — Credential Rotation (After Explicit Approval)
- [ ] **Supabase (`cphnghmxnylcmpusmnvl`):** Rotate `TLC_SUPABASE_SERVICE_ROLE_KEY`, database password (`TLC_DATABASE_URL`), and JWT secret if any secret or `.env` was ever committed or shared.
- [ ] **Google Service Account:** Generate a brand-new key pair for `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL`, update `TLC_GOOGLE_PRIVATE_KEY` in the deployment secret store, verify Master Sheet sync works, then **delete the old key ID** in Google Cloud IAM.
- [ ] **Google Sheet Sharing Audit:** Audit sharing permissions on `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0`; ensure link-sharing is OFF ("Restricted") and only authorized TLC staff + the dedicated Service Account have access.
- [ ] **Staff & Admin Passwords:** Enforce real Supabase Auth passwords with MFA for all `@theleasingcompany.in` accounts (all legacy hardcoded PINs are permanently removed).

### Step 3 — Historical Git Scrubbing (Only Upon Explicit Approval)
- [ ] Take a full offline mirror backup (`git clone --mirror`).
- [ ] Coordinate a freeze window with all active contributors (including ChatGPT/backend branch owners).
- [ ] Use `git filter-repo` to purge any historical confidential CSV/ZIP/CRM snapshots and exposed secrets across all refs.
- [ ] Force-push cleaned refs, prune reflogs, and request GitHub Support cache purge for cached PR/commit views.
- [ ] Enable GitHub Secret Scanning + Push Protection on `pavanpatil93-dot/TLC-2`.

### Step 4 — Database Schema Activation (Upon Explicit Approval)
- [ ] Review `/docs/SUPABASE_SCHEMA_REFERENCE.sql`.
- [ ] Execute it in the Supabase SQL Editor on `cphnghmxnylcmpusmnvl`.
- [ ] Seed initial `@theleasingcompany.in` Super Admin / Admin rows in `public.tlc_user_profiles` linked to their real `auth.users` UUIDs.
- [ ] Trigger initial authenticated `POST /api/admin/sync/master-sheet` from an Admin session to hydrate live confirmed inventory, Reverification Required inventory, projects, and TLC CONNECT broker directories.
