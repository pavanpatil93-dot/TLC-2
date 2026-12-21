# TLC Project Directory V1 & V2 Recovery & Release Runbook (`TLC-PROJECT-RECOVERY-P001`)

**Repository:** `pavanpatil93-dot/TLC-2`  
**Target Branch:** `main`  
**Production URL:** `https://www.theleasingcompany.in`  
**Render Service:** `tlc-pune`  
**Database:** TLC Supabase / PostgreSQL

---

## 1. Pre-Flight Environment Note

The AI Studio build workspace contains the complete, verified V1 + V2 + V3 codebase, tests, and additive SQL migrations, but does not hold local `.git` metadata or live credentials (`GITHUB_TOKEN`, `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RENDER_API_KEY`). Execute the steps below from an authorized developer workstation or CI runner with access to `pavanpatil93-dot/TLC-2`, Supabase, and Render.

---

## 2. Reconcile GitHub `main` and Open PRs (#219, #222, #223, #225)

```bash
git fetch origin --prune
git checkout main
git pull --ff-only origin main

# Inspect open recovery PRs before merging anything blindly
gh pr view 219 --json number,title,headRefName,files,state,mergeable
gh pr view 222 --json number,title,headRefName,files,state,mergeable
gh pr view 223 --json number,title,headRefName,files,state,mergeable
gh pr view 225 --json number,title,headRefName,files,state,mergeable
```

**Reconciliation Checklist:**
- Preserve all V1 (`20261221094500`), V2 (`20261221113000`), and V3 (`20261221140000`) migrations without altering historical SQL files.
- Keep `/projects` purely public (`ProjectDirectoryScreen` + `ProjectDetailPage`), while staff open `AdminProjectManagementWorkspace` via CRM Workspace and dedicated `/project-admin` route.
- Confirm `server/developerRoute.ts`, `server/developerDirectory.ts`, `POST /api/admin/projects/bulk-lifecycle`, and expanded V2 structured project fields are present after merging this recovery snapshot into `main`.

---

## 3. Run Local Full Validation Suite Before Pushing

```bash
npm ci
npm run build
```

`npm run build` executes:
1. `npm run test:auth`
2. `npm run test:projects` (including `tests/project-recovery-p001.test.ts`, Cycles 1–3, commercial sales Option C, draft/contact/publication tests)
3. `npm run test:ai`
4. `npm run test:dev-handoff`
5. `tsc --noEmit`
6. `vite build`

---

## 4. Backup & Migrate Production Supabase PostgreSQL (Non-Destructive)

1. Run **Step 1** of `docs/release/PROJECT_RECOVERY_SUPABASE_RUNBOOK.sql` against production PostgreSQL to snapshot `tlc_projects`, `tlc_properties`, and `project_field_audit` into private schema `tlc_recovery_backup`.
2. Apply additive migrations in chronological order:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221094500_project_directory_v1_foundation.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221113000_project_directory_v2_management.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221140000_project_directory_v3_developers_and_recovery.sql
```

3. Run **Step 3** of `docs/release/PROJECT_RECOVERY_SUPABASE_RUNBOOK.sql` and confirm:
   - `post_tlc_projects` count === `pre_tlc_projects` count
   - `post_tlc_properties` count === `pre_tlc_properties` count
   - `public.tlc_developers` has RLS enabled (`rowsecurity = true`) and `PUBLIC`/`anon`/`authenticated` privileges revoked.

---

## 5. Deploy to Render (`tlc-pune`) and Smoke-Test Production

```bash
git push origin main
```

Wait for Render service `tlc-pune` to finish building from `main`, then verify live endpoints:

```bash
# Public Projects & Developers APIs (must return 200 and zero PII)
curl -fsS https://www.theleasingcompany.in/api/projects/public | head -c 400
curl -fsS https://www.theleasingcompany.in/api/developers | head -c 400

# Admin endpoints must enforce 401 when unauthenticated
curl -i -s https://www.theleasingcompany.in/api/admin/developers | head -n 5
curl -i -s -X POST https://www.theleasingcompany.in/api/admin/projects/bulk-lifecycle | head -n 5
```

### Live UI Acceptance Checks (`https://www.theleasingcompany.in`)
- **Public `/projects` (Guest):** Shows warm-white TLC Commercial Projects directory (`Available Projects`, `All Commercial Buildings`, `Developers`), zero edit/admin buttons, zero internal POC phones.
- **Public `/projects/:slug`:** Shows live verified Lease/Sale/Pre-Leased tabs, structured specifications, compliance summary, and TLC WhatsApp/enquiry routing.
- **Staff `/project-admin` (Super Admin / Admin / Manager):** Shows 12 live governance counters, sticky table header, Lease/Sale unit columns, sorting, 25/50/100 pagination, multi-select Bulk Lifecycle bar, 5-Step Add/Edit Project modal with V2 compliance/commercial/location fields, and Developer Directory CRUD + Duplicate Review.
- **Responsive Viewports:** Verify zero horizontal overflow at `360px`, `390px`, `768px`, and `1440px`.
