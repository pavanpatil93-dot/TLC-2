# TLC V2.0 — Phase 06 Final Broker Launch Readiness & Vercel Deployment Guide

## 1. Architecture Summary (Full-Stack Vite + Vercel Serverless API)
- **Frontend:** React + TypeScript + Vite (`dist/`)
- **Backend API:** Express app mounted via `server.ts` (local/Node) and `api/index.ts` (Vercel Node.js Serverless Function, Node `22.x`)
- **Database & Auth:** Existing `TLC2-Staging` Supabase project (`cphnghmxnylcmpusmnvl`) using `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` for Auth and IPv4 Session Pooler (`TLC_DATABASE_POOLER_URL`, port `5432`) for PostgreSQL persistence — does **not** require `TLC_SUPABASE_SERVICE_ROLE_KEY`
- **Master Sheet:** Authorized TLC Master Sheet ending in `HE5-0` (`read-only` unless `TLC_MASTER_APPROVAL_WRITES=true`)

## 2. Required Vercel Environment Variables (Production & Preview)
Configure the following variable names in **Vercel → Project Settings → Environment Variables** (never commit values to Git):

| Variable Name | Scope | Notes |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_TLC_SUPABASE_URL` | Public / Server | `https://cphnghmxnylcmpusmnvl.supabase.co` |
| `NEXT_PUBLIC_TLC_SUPABASE_ANON_KEY` | Public / Server | Supabase anon / publishable key |
| `TLC_DATABASE_POOLER_URL` | Server Only | IPv4 Session Pooler URI (`:5432`, user scoped `.cphnghmxnylcmpusmnvl`) |
| `TLC_DATABASE_URL` | Server Only | Same IPv4 Session Pooler URI (fallback) |
| `TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL` | Server Only | Authorized Google Service Account email |
| `TLC_GOOGLE_PRIVATE_KEY` | Server Only | Service Account PEM private key |
| `TLC_MASTER_SHEET_ID` | Server Only | Authorized Master Sheet ID ending in `HE5-0` |
| `TLC_PUBLIC_HOSTNAME` | Server Only | `https://theleasingcompany.in` (or `https://www.theleasingcompany.in`) |
| `TLC_ALLOWED_ORIGINS` | Server Only | Comma-separated exact origins (e.g. `https://theleasingcompany.in,https://www.theleasingcompany.in,https://tlc2-web-preview.vercel.app`) — **never `*`** |
| `TLC_REFERRAL_SECRET` | Server Only | Dedicated random 32+ byte secret for HMAC broker referral signing |
| `TLC_STAFF_SIGN_IN` | Server Only | `true` |
| `TLC_MASTER_APPROVAL_WRITES` | Server Only | `false` (enable only when Master Sheet write-back is approved) |

## 3. Vercel Project Settings
- **Root Directory:** `.` (repository root — **not** `web/` and **not** static `dist` only)
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Node.js Version:** `22.x`
- **Routing (`vercel.json`):**
  - `/api/:path*` → `/api/index.ts?__api_path=:path*` (preserves exact Express subpath & query params)
  - `/properties/:slug` → `/api/index.ts?__og_path=/properties/:slug` (server-side Open Graph injection)
  - `/projects/:slug` → `/api/index.ts?__og_path=/projects/:slug` (server-side Open Graph injection)
  - SPA fallback → `/index.html`
  - Function runtime: `memory: 1024`, `maxDuration: 30`, `includeFiles: "{dist/index.html,public/assets/**}"`

## 4. Pre-Release Operator Checklist
1. Deploy to Vercel Preview (`tlc2-web-preview`) with **Clear Build Cache** enabled.
2. Verify `GET /api/health`, `GET /api/projects`, `GET /api/properties/public`, and `/properties/CLI-0021`.
3. Sign in as Super Administrator (`pawan@theleasingcompany.in`) and run **Sync Master Sheet** once to move `RUC-0001` into `Admin Review` (`145` live verified properties) and retire the 6 Master Sheet test rows in `tlc_properties`.
4. Run one interactive staging walkthrough with real Broker, Owner, and Client accounts (registration, claim approval, Central Media photo upload, site visit submission, and admin coordination).
5. Complete Phase 01 GitHub history cleanup on `pavanpatil93-dot/TLC-2` and restrict/delete the retired GCP/Firebase API key in Google Cloud Console before production DNS cutover.
