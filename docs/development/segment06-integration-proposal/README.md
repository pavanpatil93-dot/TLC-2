# Segment 06 consolidated integration proposal — Cycle 11

Status: review-only, not a release branch or merge authorization. Exact DEV1 base PR #105 fdacec8ffcf457fd411781e346b99ceea94f2b5d; prior Segment06 checkpoint de3792b0597a5780a5107235a9e6a5de5d2ea59c. Shared-path clearance has not been documented. No changes to the real shared files or DEV1/DEV2 branches.

## Audit and candidate scope

| Cycle | Existing module/evidence | Proposed integration / remaining gate |
|---|---|---|
| 01 | roles.ts, permissions tests | Apply exact staff write-role restriction; existing unknown-status normalization remains auth authority issue. |
| 02 | super-admin-http.test.ts | Preserve all HTTP tests, enforce existing unpublish TODO as ordinary assertion in disposable candidate. |
| 03 | superAdminPublicationPolicy.ts | Compare persisted returned identity, state and canonical eligibility before reporting generic POST/PATCH success; no rollback or transactional persistence claim. |
| 04 | superAdminSubmissionPolicy.ts | Sanitize external create/update, server-generate code/identity, preserve Draft vs Pending Review, retain canonical provenance, reactivation goes to review; untrusted code/project proposals deliberately not adopted. Review with #113 price/source and #107 ownership contracts. |
| 05 | superAdminInventoryMetrics.ts | Complete canonical commercial snapshot only, unavailable distinct from zero. Existing listProperties payload-only query does not prove canonical column/payload consistency; not used as an authoritative reader here. |
| 06 | superAdminDailyActions.ts | Independent tasks/confirmed appointments/negotiations/reconciled invoices; no fallback from CRM lead or estimated brokerage. |
| 07 | superAdminOperationalAssembler.ts | Exact active verified management scope, independent versioned reader attestation, finance restricted; actual durable readers not yet provided. |
| 08 | superAdminOperationalRoute.ts | Mount after existing auth middleware with explicitly injected optional operationalReader dependency. Without trusted reader returns unavailable; no default production data integration. |
| 09 | operationalDashboardClient.ts, OperationalDashboard.tsx | Exact-source auth session subscription and generation, verified principal only; mount dashboard in existing staff return without replacing analytics; no unsafe drilldown callback. |
| 10 | operational browser fixture and tests | Preserve actual browser test suite and accessible progressive disclosure. Prior exact head 7/7 Chromium; 121 pass, 0 fail, 1 TODO in regression. |

## Replay and validation

patch.json pins four DEV1 source blobs and exact replacement anchors. apply-candidate.mjs accepts only a clean separate checkout of the exact base, checks every blob first, applies 19 hunks, copies 20 isolated module/test files, and makes the existing unpublish test mandatory. The dedicated CI workflow creates a disposable worktree, runs all Segment06 suites including five new integration tests, runs DEV1's existing auth/project regression + TypeScript/build, then Chromium. No checkout of production for edits, no push of candidate runtime paths, no live database/Sheet reads or writes. Do not run this against main or a live service. Source anchor validation is not the same as successful test execution.

## Review gates

- DEV1/Segment02: real authoritative session identity/status/division and revocation; reconcile with #112 and PWA #100/#123 private cache bypass. The proposed client provider invalidates on transition, token mutation and accepted session replacement; no authority from UI account metadata. Browser suite uses synthetic sessions, not real Supabase.
- DEV1/Segment03/04: reconcile generic publication guard with strict eligibility, source revision, canonical price, actual CAS/transaction audit and GIA candidate #121. Generic POST/PATCH proposal does not repair all reconfirm, incomplete-import, reverification or sync paths. Legacy media/raw projection and admin-level provenance changes need joint review. Do not clear source-missing flags or run live mapping/sync based on this proposal.
- DEV1/Segment09: provide real durable, complete, scope-checked readers with current versions for inventory, task, visit, negotiation and reconciled invoices; do not infer appointments/receivables from legacy CRM. Per-source snapshots are not a transaction-wide atomic dashboard. No new schema or permission grants.
- DEV2: review placement, actual shared screen browser mount, authenticated cross-account/PWA acceptance and role/finance delegation. Current integration preserves existing dashboard cards (including legacy fallback concerns); replacement/reconciliation of those cards is a separate shared-screen change.
- Production release prohibited until all strict gates and exact-head combined CI plus runtime/auth/device checks are satisfied. Vercel quota intentionally skipped.

Current decisions are conservative proposed defaults: random server-owned external property code, untrusted project proposal not linked, existing code/identity immutable for non-admin, pending-review media and reactivation, no financial access delegation, no real reader default. These require DEV1/DEV2 review before release.
