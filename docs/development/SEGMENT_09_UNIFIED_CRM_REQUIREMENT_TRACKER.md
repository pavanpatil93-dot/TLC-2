# Segment 09 Unified CRM — requirement tracker
Snapshot 2026-12-15 IST. Companion: [Unified specification](SEGMENT_09_UNIFIED_CRM_SPECIFICATION.md).
IDs below are local audit labels, not original v1.1 IDs. A = explicitly in current Segment 09 mandate; H = historical recovered requirement (exact approval/wording needs reconciliation); D = proposed architecture/acceptance design, not implementation approval; X = deferred/excluded. Status describes observed code, not production. Android baseline 74cbfff; web cb2d790; CRM candidate #108 57c3db4; exact 26/26 regression tests passed but no exact Vercel deployment. Android baseline CI failed. No end-to-end unified CRM certified.

| Local ID | Requirement / authority | Android evidence | Web evidence | Gap / acceptance | Priority |
|---|---|---|---|---|---|
| UCRM-01 | Client registration, profile, identity (A/H) | CrmFoundationScreen, CrmClientProfile local | profiles + CrmLead model | one durable client ID; verified account link; two-account tests | P0 |
| UCRM-02 | Multiple requirements (A/H) | CrmClientProfile arrays | single lead model | one client two independent requirements without overwrite | P0 |
| UCRM-03 | Capture/source/consent (A) | call/manual intake | tlc_enquiries, public/portal paths | stable source IDs, consent, retry idempotency | P0 |
| UCRM-04 | Duplicate prevention (A) | local IDs/JSON | #108 candidate engine | authorized canonical source adapter; conflict review, no auto-merge | P0 |
| UCRM-05 | Assignment/transfer/history (A/H) | assignedTo field | assignedTo field | scoped assignment and audited transfers; no spoofed employee names | P0 |
| UCRM-06 | CRM activity and timeline (A/H) | profile arrays, call logs | React state | append-only activity persisted with mutation; restart/reload | P0 |
| UCRM-07 | Requirements, range and qualification (A/H) | #70, qualificationScore | lead budget/carpet fields | area basis, min/max budget and area, location, possession, furnishing; null handling | P1 |
| UCRM-08 | Pipeline/status (A/H) | #5 historical local stages | CRM stages, #108 atomic enquiry status | distinct enquiry/requirement stages, role/transition/history tests | P0 |
| UCRM-09 | Follow-up date/time/reminders (A/H) | #70 calendar/clock, #75 task candidate | local nextFollowUp, #88 | IST/UTC, source task linkage, confirmed reminders only | P1 |
| UCRM-10 | Daily/Monday action queues (A/H) | #75 Task Center candidate | #88/#89 candidate | overdue/today/upcoming/missing next action, team-scoped totals | P1 |
| UCRM-11 | Forward matching (A) | existing suggestions, #84 open | matching.ts, #108 preleased fix | canonical eligible inventory, hard gates, rationale, shared fixtures | P1 |
| UCRM-12 | Reverse matching (A) | suggestClientsForProperty | not certified | same eligibility/range, authorized candidates only | P1 |
| UCRM-13 | Shortlists, saved property, share (A/H) | #7, share/export candidates | CRM share, #87/#98 candidates | requirement-specific order, client-safe projection, no private PII | P1 |
| UCRM-14 | Visit booking, feedback (A/H) | CrmSiteVisitsDialog local | enquiry visit fields | linked durable schedule/reschedule/outcome, history and owner confirmation draft | P1 |
| UCRM-15 | Call import/classification (H) | CrmCallsScreen, CrmCallManager and separate Room review | local calls and #89 candidate | permission fallback, dedupe, one canonical timeline, Samsung QA | P1 |
| UCRM-16 | WhatsApp drafts (A/H) | historical share components | sharing UI | number validation, explicit human approval, no auto-send | P1 |
| UCRM-17 | AI-assisted requirement/call summary (H) | historical architecture | no verified CRM integration | consent, human review, confirmed/proposed/unknown separated; no paid activation | P2 |
| UCRM-18 | Deal pipeline (A/H) | calculator, local workflow | local deal promotion fallback defect | explicit confirmed property/terms, no invented price/date | P1 |
| UCRM-19 | Brokerage/billing/payment (A/H) | calculator math | #90 candidate | persisted agreed/billed/received/outstanding reconciliation, not stage inference | P1 |
| UCRM-20 | Documents and proposals (H) | historical native PDF scope, #86 export | not certified | approved fields, private access, safe sharing, no invented terms | P2 |
| UCRM-21 | Owner/broker links and lead attribution (A/H) | call linking | referrals, ownerAccountId | verified link; no referral-as-client-ID; no unauthorized contact | P0 |
| UCRM-22 | Client dashboard/saved (A) | local saved | portal UI | authenticated owner/account isolation, cross-device reload | P1 |
| UCRM-23 | Analytics, conversion, forecast, performance (A/H) | #71 scoped metrics historical | #89/#90/#94 candidates | verified persisted denominators, separate forecast/actual receipts | P2 |
| UCRM-24 | Employee handover and permissions (H/A) | historical identification/RBAC design | roles and shared auth candidates | active principal server RBAC; immutable transfer history | P0 |
| UCRM-25 | Import/export/archive (H) | #68 legacy JSON, #77 import candidate | historical export UI | lossless dry run, reversible quarantine, audit, no destructive merges | P0 |
| UCRM-26 | Common backend and sync (H/D) | SharedPreferences, Room fragments, SheetsRepository | enquiry DB, local lead state | reviewed canonical schema, cursor/outbox/idempotency/version, secure gateway | P0 |
| UCRM-27 | Commercial inventory authority (A) | historical dual segment model | publication filters and inventory PRs | commercial-only CRM; retain historical residential data without publishing | P0 |
| UCRM-28 | Private enquiry mutation (A) | not applicable | #108 atomic repository; shared route defect | active writable role, owner-scoped SQL, 400 invalid status, redacted no-store response | P0 |
| UCRM-29 | Device/PWA and release QA (A/H) | current CI failure, device QA unresolved | #108 CI passes; preview absent | exact integration builds, authenticated runtime, Samsung and logout/cache isolation | P0 |
| UCRM-30 | Historical geo-matching and comparison (H/D) | #49 geo, #86 compare | nearby score + compare UI | verify coordinates, agree tolerance and shared fixture; no location guessing | P2 |
| UCRM-31 | Deferred features (X) | historical proposals | not approved here | no full payroll/accounting, employee commission allocation, GPS verification, auto availability, standalone backup feature, satisfaction/referral Phase 2 | Hold |

## Deduplication of development work
- UCRM-04 uses #108 duplicate engine rather than duplicating identity logic; UCRM-28 reuses atomic status and enquiry projection.
- #88/#87/#90 and #89 already included in #99/#105 web candidate; DEV 1/2 reconcile once. Do not independently rebuild those screens.
- Android #70 full client UI, #75 Task Center, #84 deterministic matcher and #86 export are reuse/reconciliation candidates; verify exact current heads and avoid merging overlapping historical PRs blindly.
- Historical Google Sheets contracts differ: current authorized HE5-0 only; older 3-tab sheet not connected. CRM storage/sync design requires explicit review before migration.
- Central v1.1 full requirements and original transcript not recovered. The 31 labels are grouped audit workstreams, not count of approved requirements or completion percentage.

## Next bounded cycle
PR #108 exact-head validation, isolated authorized source adapter (UCRM-03/04/27/28); synthetic records only; demonstrate canonical source identity, explicit commercial scope, trusted client account evidence, referral exclusion and role denial. Coordinate route reservations with DEV 1 and central #117; no migrations or production merge. Track Android failed CI separately under its owner. Preserve all active automations.
