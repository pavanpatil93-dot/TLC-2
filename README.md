# The Leasing Company (TLC) — Real Estate & Commercial Operations Platform

A React + TypeScript + Vite web application for commercial and residential real estate brokerage operations across Pune micro-markets.

## Core Modules

- **Operations Overview**: Executive KPIs, verification status breakdown, live-to-market coverage, and quick workspace navigation.
- **Inventory Explorer**: Multi-category property database (`Off Lease`, `Off Out`, `Shop Lease`, `Shop Out`, `Pre-Leased`, `Resi Rent`, `Resi Resale`, `Und Const`) with smart filters, area/budget search, CSV export, and CRUD editor.
- **Verification & Compliance Gate**: Enforces mandatory minimum fields before marking listings Verified & Live, tracks 60-day re-verification age, and enforces role-based phone masking.
- **Compare Matrix**: Side-by-side comparison for up to 3 shortlisted properties with carpet/built-up rate normalization, loading %, gross yield, and net ROI math.
- **Client Requirement Matcher**: Natural-language requirement parser + Pune micro-market adjacency engine (`PuneLocationAdjacency`) with scored exact/adjacent property matching.
- **Project Directory & Pune Intelligence**: Master directory of Pune commercial/residential developments, developers, micro-market benchmarks, and metro station proximity intelligence.
- **CRM & Pipeline**: Lead stages (`New` -> `Contacted` -> `Shortlisted` -> `Visit Scheduled` -> `Negotiation` -> `Closed Won/Lost`), activity timelines, deal pipeline tracker, and call triage queue.
- **Tenants, Leases & Brokers**: Active tenant ledger, compliance checklists, issue tracker, and broker/vendor directory.
- **Brokerage & Yield Calculator**: Commercial/residential brokerage fee splits, GST math, escalation projections, and ROI modeling.
- **Daily Operations (POA/EOD) & Settings**: Daily field reports, role/employee switcher, light/dark theme toggle, and JSON workspace backup/restore.

## Local Development

```bash
npm install
npm run dev
```

Runs the unified Vite + Express server (`server.ts`) on `http://0.0.0.0:3000`.

```bash
npm run lint
npm run build
```

## Production Deployment (Vercel Full-Stack)

- Deploy from the repository root (`.`) using `vercel.json` so both the Vite SPA (`dist/`) and the Node.js `22.x` Serverless API (`api/index.ts` handling `/api/*`, `/properties/:slug`, and `/projects/:slug`) deploy together. Do **not** deploy `dist/` as a static-only site.
- Configure all required environment variables listed in `.env.example` and `docs/PHASE_06_LAUNCH_READINESS_AND_VERCEL_DEPLOY.md`.
