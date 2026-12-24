# TLC Development Backlog and Agent Ownership (TLC-CONNECT-MASTER-V1.1)

Maintained by DEV06 (`TLC-DEV06-AUTO`). Last updated: run `DEV06-20261223T1920Z-CONNECT-P002` (2026-12-23 IST).
Evidence base: `origin/main` = `7dfed58` (PR #273 + PR #231 merged this cycle); live Render production `https://www.theleasingcompany.in` verified HTTP 200.

Ownership per **TLC-CONNECT-MASTER-V1.1 §14**:
- **DEV 1** — Data, Inventory, Projects, Broker Master DB imports, Residential observation persistence & Super Admin
- **DEV 2** — Public commercial website, Mobile UX, Search/Maps, Broker/Developer & Private Residential UI, PWA
- **DEV 3** — Auth, Verification, RBAC, Broker Connect, Developer Connect, Connector, Memberships, CRM, Ledger, Residential RBAC
- **DEV 4** — Unified AI extraction, Broker classification, Commercial/Residential matching, Market Pulse, SEO, Marketing, Calculators
- **DEV 5** — TLC Flex, Coworking, Managed Offices, TLC Shorts, Commercial Services
- **DEV 6** — Sole Integration, QA, Security & Release Controller

## P0 — Immediate commercial launch & data acquisition

| ID | Priority item | Owner | Status | Branch / PR | Next action |
|---|---|---|---|---|---|
| P0-01 | Server-side developer project-access isolation (Rules 19, 32) | DEV3 | in-review | PR #274 (`dev03/tlc-dev03-p004-developer-isolation-20261223`) | Verify CI on exact head after main `7dfed58`, merge via DEV6 when all checks green |
| P0-02 | Property intake P0 gates (20-photo cap, 80% completeness, media token) | DEV1 | branch-pushed | `dev01/tlc-dev01-p006-p0-intake-gates-20261223` (`6226930`) | Open PR against `main` (`7dfed58`), pass CI |
| P0-03 | Rebase PR #230 on `7dfed58` (picks up mobile broker test fix from #231) | DEV2 | rebase-needed | PR #230 (`dev02/tlc-dev02-p002-20261223`) | Merge `origin/main`, confirm all mobile checks green |
| P0-04 | Rebase PR #272 on `7dfed58` (AI extraction, SEO leak hardening, calculators; supersedes #233) | DEV4 | rebase-needed | PR #272 (`dev04/tlc-dev04-p003-20261223`) | Merge `origin/main`, confirm mobile check green, close #233 once #272 merges |
| P0-05 | Property Intake V2 recovery (Quick/AI/Detailed 3-mode parity, photo footer) | DEV1 | conflicting-draft | PR #223 (`tlc/intake-v2-compact-ui`) | Rebase/merge from `main`, resolve conflicts, keep non-breaking |
| P0-06 | Update Free broker active listing limit from 10 → 50 (Rule 6) | DEV3 | assigned | new branch after #274 | Update `BROKER_FREE_ACTIVE_LISTING_LIMIT` to 50 + tests |
| P0-07 | Broker professional verification workflow & admin approval (Rule 11) | DEV3 + DEV1 | assigned | new branch | Evidence upload (RERA/visiting card/GST/empanelment) + TLC approval gate |
| P0-08 | Broker Master Database import pipeline (CSV/Excel/VCF/WhatsApp, dedup, opt-out, §08, Rule 41) | DEV1 | assigned | new branch | Additive tables + RLS + import parser + sharing-permission flags |
| P0-09 | Execute pending additive Supabase migrations on live `cphnghmxnylcmpusmnvl` (#3–#14) | Founder / Ops | blocked-founder | `supabase/migrations/` | Verify `GET /api/admin/schema-status`, backup, apply unapplied additive SQL |
| P0-10 | Add `tlc-p0-consolidated` + mobile acceptance to `push:main` + enable branch protection | DEV6 + Founder | blocked-founder | Issue #268, #269 | Founder enables branch protection; DEV6 adds push:main triggers |

## P0-R — Private Residential Connect (parallel after shared infrastructure; non-blocking for commercial launch)

| ID | Item | Owner | Status |
|---|---|---|---|
| R-01 | Residential RBAC middleware & route isolation (verified professionals only; zero public/SEO exposure; Rules 35–37) | DEV3 | pending |
| R-02 | Residential observation schema & project-wise aggregation (carpet area optional; original timestamp; deduplication; Rules 44–45, 47) | DEV1 | pending |
| R-03 | Separate verified-only Residential navigation & UI (Primary Projects, Rental Exchange, Resale Exchange, Quick Post, AI Smart Post) | DEV2 | pending |
| R-04 | Unified AI multi-observation extractor (EN/MR/HI/Hinglish, zero fabrication) & Admin WhatsApp bulk ingestion (§11.H–J, §12) | DEV4 + DEV1 | pending |
| R-05 | Residential Requirements & automatic project/broker matching (Rule 46) | DEV4 + DEV3 | pending |
| R-06 | Automated daily Residential Market Pulse dashboard (Rule 48) | DEV4 + DEV2 | pending |

## P1 — Revenue & professional engagement

- **P1-01 (DEV3):** Broker memberships (Free 50 listings; Basic ₹999/mo 20 credits; Pro ₹2,499/mo 60 credits) + approve-only contact-credit ledger (Rules 5–6).
- **P1-02 (DEV3):** TLC Connector 10%–25% flexible commission workflow, separate broker receivables, 7-working-day payment deadline tracker (Rules 3–4, 14–16).
- **P1-03 (DEV3 + DEV1):** Developer progressive contact-access engine (>90% profile + project completeness → unlimited eligible discovery, Rules 19–20) + 30-day inventory reconfirmation (Rule 22).
- **P1-04 (DEV3):** Developer CP brokerage offers (verified brokers only, Rule 24), CP empanelment (Rule 25), project-specific client registration terms (Rule 29), sourcing manager discovery (Rule 31).
- **P1-05 (DEV1 + DEV3):** Broker own-only property export (Rule 40) + paid authorized developer broker-database export infrastructure (disabled pricing until approved, Rule 28).
- **P1-06 (DEV4 + DEV2):** Tier-based commercial marketing branding (Free TLC / Basic co-brand / Pro broker + mandatory "Powered by TLC", Rule 7) + unique referral links (Rule 8).
- **P1-07 (DEV5):** TLC Shorts mobile acceptance fix (#264) & Managed Offices enquiry flow (#265).

## P2 — Expansion & optimization (keep disabled until approved)

- Referral rewards (Rule 17), inventory contribution rewards (Rule 39), sponsored promotions (Rule 18), future residential monetization (Rule 43), advanced commercial intelligence/calculators, payment gateway integration (§19).

## Do-not-duplicate register (merged to `main`)

- **#231 (`7dfed58`)** — DEV3-P003: Broker Collaboration Hub, referral disputes (RLS), broker quota UI, deal closure, CRM site-visits/WhatsApp log, mobile broker test fix.
- **#273 (`16f2f8e`)** — DEV1-P005: T-001 public project privacy (`dataQualityFlagged`/`mergedIntoProjectId` removed), `overlayStoredProjectGovernance`, admin RBAC hardening, 12-category enforcement, duplicate brokerage migration removed, `TLC_DATABASE_AUTHORITY_MATRIX.md`.
- **#234 (`5d3f7d2`)** — TLC-ULTRA-CYCLE-002: Mobile-first unified login redesign & deferred onboarding.
- **#229 (`b269a01`)** — TLC-ULTRA-CYCLE-001: Developer login crash fix, `apiDataRequest` `{ok,data}` unwrap, React `ErrorBoundary`.
- Earlier merged: #228, #227, #226, #225, #224, #222, #220, #218, #215, #213, #212, #211, #210, #209, #208.
