# TLC Database Authority & Migration Matrix (DEV01 Audit)

**Run ID:** `TLC-DEV01-P011-20261224` (Updated from `TLC-DEV01-P007-20261224`)  
**Audit Mode:** Read-only code & schema inspection (zero live DDL or production mutations executed).  
**Authoritative Store Architecture:** Single PostgreSQL database configured via `TLC_DATABASE_URL` / `TLC_DATABASE_POOLER_URL` (Supabase PostgreSQL project `cphnghmxnylcmpusmnvl`, session-pooler port `5432`, accessed directly via `pg` Pool in `server/db.ts` and `server/*Postgres*.ts` — never via PostgREST `anon`/`authenticated` roles).  
**Authoritative Commercial Sheet (Read-Only Reconciliation):** Master Sheet `1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0` (`HE5-0`).

---

## 1. Migration Inventory (`supabase/migrations/`)

Duplicate migration reconciliation performed in `TLC-DEV01-P003-20261223`:
- **Removed:** `supabase/migrations/20261219100000_crm_brokerage_ledger.sql` (collided on timestamp prefix `20261219100000` with `20261219100000_tlc_shorts_persistence.sql` and duplicated `20261219093000_crm_brokerage_ledger.sql`).
- **Retained:** `supabase/migrations/20261219093000_crm_brokerage_ledger.sql` (superset DDL including `idx_tlc_crm_deal_audit_deal` and rollback notes).

All 17 additive migrations now have unique timestamp prefixes and are audited read-only by `evaluateAdditiveMigrationAudit` in `GET /api/admin/schema-status`:

| Order | Migration File | Target Objects | RLS & Privileges | Notes |
|---|---|---|---|---|
| 0 | `docs/SUPABASE_SCHEMA_REFERENCE.sql` (baseline reference) | `tlc_user_profiles`, `tlc_properties`, `tlc_projects`, `tlc_central_media`, `tlc_broker_profiles`, `tlc_broker_requirements`, `tlc_reverification_requests`, `tlc_enquiries`, `tlc_audit_logs` | RLS enabled; `anon`/`authenticated` denied | Core runtime tables required by `ALL_REQUIRED_TLC_TABLES` in `server/db.ts` |
| 1 | `20261218060000_private_project_contacts.sql` | `tlc_metrics.project_contacts` | RLS enabled; `PUBLIC, anon, authenticated, service_role` revoked | Private Super Admin POC directory |
| 2 | `20261218063500_sourcing_requests.sql` | `tlc_metrics.sourcing_requests` | RLS enabled; `PUBLIC, anon, authenticated, service_role` revoked | Developer/Admin sourcing manager applications |
| 3 | `20261218220500_project_governance_audit.sql` | `public.tlc_projects` (`publication_state`, `archive_reason`, `provenance`), `public.project_governance_audit` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Pending live Supabase execution (Handover §2 #3) |
| 4 | `20261219090000_crm_site_visits.sql` | `public.tlc_crm_site_visits` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Pending live Supabase execution (Handover §2 #4) |
| 5 | `20261219093000_crm_brokerage_ledger.sql` | `public.tlc_crm_deals`, `public.tlc_crm_deal_receipts`, `public.tlc_crm_deal_audit` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Reconciled canonical brokerage ledger migration |
| 6 | `20261219100000_tlc_shorts_persistence.sql` | `public.tlc_shorts_p1_video`, `tlc_shorts_p1_evidence`, `tlc_shorts_p1_audit`, `tlc_shorts_p3_visit`, `tlc_shorts_p3_visit_audit`, `tlc_shorts_p5_library` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Pending live Supabase execution (Handover §2 #7) |
| 7 | `20261219120000_beta_broker_intake_and_feedback.sql` | `tlc_beta_feedback`, `tlc_intake_invitations`, `tlc_sourcing_intake_submissions` | RLS applied in migration #10 | Beta feedback & sourcing intake |
| 8 | `20261219120500_developer_portal_and_visit_version.sql` | `tlc_developer_project_contacts`, `tlc_developer_project_claims` | RLS applied in migration #10 | Developer portal POCs & claims |
| 9 | `20261219121000_crm_whatsapp_communications.sql` | `tlc_crm_communications` | RLS applied in migration #10 | WhatsApp share activity log |
| 10 | `20261220122200_beta_private_tables_rls.sql` | RLS + `REVOKE ALL` for the 6 tables in #7–#9 | RLS enabled; `PUBLIC, anon, authenticated` revoked | Hardens beta/portal/comm tables |
| 11 | `20261221094500_project_directory_v1_foundation.sql` | `public.tlc_projects` (V1 cols), `public.project_field_audit`, `public.project_merge_preparations` | RLS enabled on new tables; widens `project_governance_audit` constraint | Project Directory V1 foundation |
| 12 | `20261221113000_project_directory_v2_management.sql` | `public.tlc_projects` (V2 cols), updates `project_field_audit` check constraint | Inherits V1 RLS | Data quality flags & developer proposals |
| 13 | `20261221140000_project_directory_v3_developers_and_recovery.sql` | `public.tlc_developers`, `public.tlc_projects` (V3 structured specs/compliance cols) | RLS enabled on `tlc_developers`; `PUBLIC, anon, authenticated` revoked | Developer registry & V3 specs |
| 14 | `20261223150000_broker_collaboration_and_disputes.sql` | `public.broker_collaborations`, `public.referral_disputes` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Broker Connect collaboration & referral disputes (PR #231) |
| 15 | `20261223201000_residential_exchange_aggregates.sql` | `public.tlc_residential_exchange_aggregates` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Residential Rental/Resale aggregate exchange (PR #278; unapplied) |
| 16 | `20261224010000_developer_partner_hub.sql` | `public.tlc_developer_reconfirmations`, `public.tlc_developer_cp_offers`, `public.tlc_developer_cp_empanelments`, `public.tlc_developer_registration_terms` | RLS enabled; `PUBLIC, anon, authenticated` revoked | Developer 30-day reconfirmations, CP offers, empanelments & client registration terms (PR #295) |
| 17 | `20261224130000_project_claim_requests_workflow.sql` | `public.tlc_developer_project_claims` (extended metadata, verification docs, admin review notes & audit history) | Inherits RLS & `REVOKE ALL` from migration #10 | Super Admin Project Claim & Developer Association review workflow (PR #310) |
| 18 | `20261226120000_whatsapp_intake_queue.sql` | `public.whatsapp_intake_queue` | RLS enabled; internal-only queue (service role only) | WhatsApp Business Cloud API background intake queue (idempotent `wa_message_id`, SHA-256 dedupe, vault separation) |
| 19 | `20261228130000_whatsapp_intake_sessions.sql` | `public.tlc_whatsapp_intake_sessions` | RLS enabled; `anon, authenticated` revoked (service role only) | Stateful session store for interactive WhatsApp property intake chatbot (+91 9766080099) |
| 20 | `20261228140000_pune_news_articles.sql` | `public.tlc_news_articles` | RLS enabled; public `SELECT` only for `status = 'published'`; writes service role only | Automated Pune & Maharashtra real estate & infrastructure news briefs with Nano Banana cover images |
| 21 | `20261228153000_project_unit_master.sql` | `public.tlc_project_unit_master` | RLS enabled; `PUBLIC, anon, authenticated` revoked (service role only; sanitized API reads) | Unit-wise commercial inventory master inside each project with vault-private unit number & owner contacts |
| 22 | `20261229140000_client_shortlists.sql` | `public.client_shortlists` | RLS enabled; Express API serves vault-safe projection only (no owner/unit PII) | Shareable executive client shortlist links (`/shortlist/:slug`) with view tracking, selections & site-visit capture |
| 23 | `20261229150000_commercial_requirements.sql` | `public.commercial_requirements`, `public.requirement_pitches` | RLS enabled; public reads strictly strip client/company/phone/email PII | Anonymous Reverse Requirement live board (`/requirements`) and private owner/broker pitch submissions |

---

## 2. Domain Table Authority & Server Reader/Writer Map

| Domain | Table(s) | Authoritative Store & Feature Flag | Primary Server Readers / Writers |
|---|---|---|---|
| **Identity & Sessions** | `public.tlc_user_profiles`, `auth.sessions` (read-only lookup), `public.tlc_audit_logs` | Supabase PostgreSQL (`TLC_DATABASE_URL`) | `server/db.ts`, `server/authSessionRepository.ts`, `server/adminRevenue.ts` |
| **Commercial Property Inventory** | `public.tlc_properties`, `public.tlc_reverification_requests` | PostgreSQL (`TLC_DATABASE_PROPERTY_AUTHORITY=1` for DB-authoritative publication; Master Sheet `HE5-0` read-only for confirmation/reconciliation) | `server/db.ts`, `server/app.ts`, `server/superAdminPublicationPostgres.ts`, `server/accountSelectionPostgres.ts` |
| **Project Directory & Governance** | `public.tlc_projects`, `public.project_governance_audit`, `public.project_field_audit`, `public.project_merge_preparations`, `public.tlc_developers` | PostgreSQL (`TLC_DATABASE_PROJECT_AUTHORITY=1` opt-in; Master Sheet `HE5-0` read-only fallback when unset) | `server/db.ts`, `server/app.ts`, `server/projectCleanupPostgres.ts`, `server/projectManagementRoute.ts`, `server/developerRoute.ts` |
| **Central Media** | `public.tlc_central_media` | PostgreSQL | `server/db.ts`, `server/app.ts` |
| **Enquiries & Broker Network** | `public.tlc_enquiries`, `public.tlc_broker_profiles`, `public.tlc_broker_requirements` | PostgreSQL | `server/db.ts`, `server/app.ts` |
| **Private Project Contacts & Sourcing** | `tlc_metrics.project_contacts`, `tlc_metrics.sourcing_requests` | PostgreSQL (`tlc_metrics` schema) | `server/db.ts` |
| **CRM Site Visits** | `public.tlc_crm_site_visits` | PostgreSQL | `server/siteVisitsPostgres.ts` |
| **CRM Brokerage Ledger** | `public.tlc_crm_deals`, `public.tlc_crm_deal_receipts`, `public.tlc_crm_deal_audit` | PostgreSQL | `server/brokerageLedgerPostgres.ts` |
| **CRM Communications** | `public.tlc_crm_communications` | PostgreSQL | `server/whatsappCommPostgres.ts` |
| **TLC Shorts** | `public.tlc_shorts_p1_video`, `tlc_shorts_p1_evidence`, `tlc_shorts_p1_audit`, `tlc_shorts_p3_visit`, `tlc_shorts_p3_visit_audit`, `tlc_shorts_p5_library` | PostgreSQL (`TLC_SHORTS_PG_ENABLED`) | `server/tlcShortsPostgresService.ts`, `server/tlcShortsPostgresAdapter.mjs` |
| **Beta Feedback, Sourcing Intake & Developer Portal** | `tlc_beta_feedback`, `tlc_intake_invitations`, `tlc_sourcing_intake_submissions`, `tlc_developer_project_contacts`, `tlc_developer_project_claims` | PostgreSQL | `server/betaFeedbackPostgres.ts`, `server/sourcingIntakePostgres.ts`, `server/developerPortalPostgres.ts` |
| **Developer Partner Hub** | `public.tlc_developer_reconfirmations`, `public.tlc_developer_cp_offers`, `public.tlc_developer_cp_empanelments`, `public.tlc_developer_registration_terms` | PostgreSQL | `server/developerPartnerHub.ts`, `server/developerRoute.ts` |
| **Account Selections (Strict PG)** | `public.tlc_account_selections`, `public.tlc_selection_session_authority` | PostgreSQL (strict schema attestation) | `server/accountSelectionPostgres.ts`, `server/accountSelectionSchemaAttestation.ts` |

---

## 3. Operator Pre-Migration Checklist (Live Supabase `cphnghmxnylcmpusmnvl`)
1. Confirm `GET /api/admin/schema-status` with active Super Admin session to inspect `existingPublicTables` and `missingRequiredTables` on live `cphnghmxnylcmpusmnvl`.
2. Back up database snapshot before executing any additive migration (`#3`–`#16`).
3. Execute unapplied additive migrations in exact timestamp order (`20261218220500` -> `20261224010000`) under authorized operator supervision — zero `DELETE`/`TRUNCATE`/destructive DDL.
4. Keep Master Sheet `HE5-0` strictly read-only for confirmation and reconciliation (`POST /api/admin/sync/master-sheet` remains fail-closed `503` until full-population transactional reconciliation is approved).
