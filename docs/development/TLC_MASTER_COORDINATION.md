# TLC Master Development Coordination — Specification v1.1

Status: proposed operating registry; not a release approval or substitute for the approved specification.
Snapshot: 2026-12-15 IST. Baseline main: `cb2d790106d38206be7ee5da260cb76a57c1779d`.
Repository: pavanpatil93-dot/TLC-2. Central release authority: DEV 1; shared frontend authority: DEV 2. Business approval remains with the founder.

## Source of truth and scope

Use GitHub PRs, exact commit SHAs, CI runs, and existing branch-local checkpoints as evidence. Do not duplicate those checkpoint files or copy private source records. The recursive main tree and existing development documentation were inspected; the complete approved Specification v1.1 (reported as 373 requirements) was not located in that tree or the available title search. Do not invent requirement IDs, mark all requirements approved/completed, or replace the specification with this registry. Locate the authoritative specification and map requirement IDs before claiming coverage. Existing approved requirements take precedence over this operational document. Historical docs including [office-use release checklist](OFFICE_USE_RELEASE_CHECKLIST.md) remain intact.

Only commercial public scope; authorized Master Sheet ID ends HE5-0; TLC2-Staging is the authorized environment. Preserve built-up PSF, private contact/record isolation, authentication, data and PWA. No paid activation, unauthorized messages, live writes or production promotion by segment leads.

## Development tracker and segment ownership

All rows below are **draft PR candidates, not released features**. Head short SHAs are observed snapshot references, not claims of current CI or readiness. Check the linked PR's exact current head and source checkpoint before each cycle. Branch-local files are linked by commit (not assumed present on main). Shared paths are subject to the coordination gates below.

| Segment / domain owner | Candidate / observed head | Existing checkpoint | Next gate / independent priority |
|---|---|---|---|
| 01 DEV 2 core UI, design tokens, accessibility | [#111](https://github.com/pavanpatil93-dot/TLC-2/pull/111) e7878ee | [Frontend](https://github.com/pavanpatil93-dot/TLC-2/blob/e7878ee63851816331831c8f1601af6faf993c3b/docs/development/SEGMENT_01_DEV2_FRONTEND_CHECKPOINT.md) | Exact-head CI; integrated keyboard/mobile accessibility; central #99/#105 coordination |
| 02 Auth/security, permissions and sessions (DEV 1 coordination) | [#112](https://github.com/pavanpatil93-dot/TLC-2/pull/112) f907754 | [Security](https://github.com/pavanpatil93-dot/TLC-2/blob/f90775443ab33538e4636c03cce2821dae3e7031/docs/segment-02-security-checkpoint.md) | Single auth integration with #84/#105; authorized issuer/redirect and session tests |
| 03 Inventory, source sync, eligibility and PSF | [#113](https://github.com/pavanpatil93-dot/TLC-2/pull/113) 7013a2a | [Inventory](https://github.com/pavanpatil93-dot/TLC-2/blob/7013a2aaad538949b25611b4eb14ec999a116e80/docs/segment03-inventory-checkpoint.md) | Exact-head CI; persisted publication and redaction; reconcile WhatsApp exception |
| 04 Commercial projects, canonical mapping and media | [#114](https://github.com/pavanpatil93-dot/TLC-2/pull/114) 011b824 | [Project mapping](https://github.com/pavanpatil93-dot/TLC-2/blob/011b8249a6f0e627b0475549a522f703ab832964/docs/segment-04-commercial-projects-checkpoint.md) | Verify mapping audit; GIA approved media and available inventory; no speculative writes |
| 05 Search, filters, public discovery | [#115](https://github.com/pavanpatil93-dot/TLC-2/pull/115) 3697abf | [Search](https://github.com/pavanpatil93-dot/TLC-2/blob/3697abf3a98bcfcde46eb461f7ea4b8f4278ace9/docs/checkpoints/segment-05-search-discovery.md) | Exact-head test and canonical navigation; eligible search state |
| 06 Super Admin, operational authorization and publishing controls | [#116](https://github.com/pavanpatil93-dot/TLC-2/pull/116) cbc0adc (PR listing); 8627661 (later branch listing) | [Observed PR-head checkpoint](https://github.com/pavanpatil93-dot/TLC-2/blob/cbc0adcd6f7570b92f13994249c057197fab7676/docs/checkpoints/segment-06-super-admin-operations.md) | Reconcile moving head before tests; synthetic HTTP denial/persistence, coordinate #112/#113/#105 |
| 07 Broker profiles, specialization, matching, onboarding | [#103](https://github.com/pavanpatil93-dot/TLC-2/pull/103) de7f874 | PR discussion/diff and broker matching regression suite; no separate checkpoint file in inspected PR changes | Secure claiming requires auth coordination; isolated readiness tests, no live outreach |
| 08 Owner portal, account-scoped listing management | [#107](https://github.com/pavanpatil93-dot/TLC-2/pull/107) 5de1147 | [Owner](https://github.com/pavanpatil93-dot/TLC-2/blob/5de114783f929c2a26bf3582b9836dcc6ddeb202/docs/development/SEGMENT_08_OWNER_PORTAL_CHECKPOINT.md) | Secure selector is not wired into shared dashboard; coordinated no-store endpoint and two-account isolation |
| 09 CRM, requirement matching and lead history | [#108](https://github.com/pavanpatil93-dot/TLC-2/pull/108) 40a28df | [CRM](https://github.com/pavanpatil93-dot/TLC-2/blob/40a28dfb073f90c9e60d4c7625b95b17e2b468ee/docs/segment-09-crm-checkpoint.md) | Exact-head CI; inspect durable deduplication and correct fabricated fallback amounts/dates via DEV 1 |
| 10 Developer sales, verified lead/referral evidence | [#109](https://github.com/pavanpatil93-dot/TLC-2/pull/109) 4cffe39 | [Developer sales](https://github.com/pavanpatil93-dot/TLC-2/blob/4cffe397ffe489fe869bf5df499f08396d284ae3/docs/development/SEGMENT_10_DEVELOPER_SALES_CHECKPOINT.md) | Verify counting scope and ownership; no auto-charging, no inferred brokerage |
| 11 SEO, marketing attribution and approved AI | [#110](https://github.com/pavanpatil93-dot/TLC-2/pull/110) 23dce21 | [SEO](https://github.com/pavanpatil93-dot/TLC-2/blob/23dce21de96b4edae8ebddafc514af5e6bc94c58/docs/segment-11-marketing-seo-ai-checkpoint.md) | Exact-head CI; private route indexing and preview isolation; coordinate routing |
| 12 PWA, installation, caching and mobile integration | [#100](https://github.com/pavanpatil93-dot/TLC-2/pull/100) dc2aad1 (base #99 branch) | [PWA gates](https://github.com/pavanpatil93-dot/TLC-2/blob/dc2aad171a621382a94f720d46a02d89d0456c4e/docs/pwa-release-checklist.md) | Rebase/reconcile integrated candidate with auth; manifest/worker headers and real device install/logout |

## Active-work registry and shared-path reservations

This is a snapshot of known open changes, **not proof that a chat/run is currently executing**. PR file lists were inspected for #99, #100, #103, #105 and #107–116. Check the current changed paths for every relevant PR, including older open work, before acquiring a reservation. A full all-open-PR path inspection was not completed in this cycle.

| Shared resource | Observed overlapping or dependent candidates | Coordination rule |
|---|---|---|
| server/app.ts | #105, #113; #107 needs integration | DEV 1 integrates route changes; inventory owns eligibility contract, owner portal supplies scoped selector |
| src/lib/apiClient.ts, src/store/useTlcStore.ts, package.json, tests/auth-session.test.ts | #105, #112, historical #84 | One reconciled auth implementation; no blind parallel merge |
| src/components/AppShell.tsx | #99, #100, #105 | DEV 2 coordinates shell; DEV 1 reconciles PWA and auth |
| RoleDashboardScreen, MyListingsScreen, RoleEnquiriesScreen and shared dashboard UI | #99, #105; #107, #109 require integration | DEV 2 UI and DEV 1 backend jointly coordinate; segments supply isolated domain functions/tests |
| server/roles.ts and mutation policies | #116, #112/#113/#105 dependencies | DEV 1 reconciles server permissions; deny by default and prove persisted state |
| project and property detail screens, ProjectCard, WhatsApp sharing | #99, #105; GIA #101/#104/#106 and SEO #110 dependencies | Preserve canonical routes, verified media and redaction; check exact patches |
| PWA routing and deployment configuration | #100; SEO #110 and historical #29 dependencies | Coordinate noindex/private routes, caching and approved redirects |
| Isolated scoped modules/tests | #103, #107–111, #114–116 (some dependency gates above) | Independent work only after fresh path overlap check; do not duplicate existing tests |

**Reservation protocol (proposed):** Before edits, use the active segment PR description or a dated PR comment to record cycle ID, owner segment, exact base/head, expected paths, requirement references, dependencies, status and intended validation. Inspect fresh open PRs, branch heads and recent reservation comments. If paths overlap, defer or obtain a documented DEV 1/DEV 2 integration decision. Recheck branch head immediately before writing; no force push. End with changed paths, actual SHA, test commands/results, CI links, remaining blockers and next action; release the reservation explicitly. If work becomes stale, reconcile the current head and confirm ownership rather than assuming the path is free. Use individual checkpoints for detailed status and this index for links/gates; only central coordination should edit this file to minimize conflicts. This protocol is advisory and does not implement an atomic lock; a concurrent change can still happen. GitHub branch protections and integration checks remain necessary.

## Blocker register

| ID | Evidence / status | Owner and next action |
|---|---|---|
| B01 | Full v1.1 requirement document not located in inspected sources; exact traceability unverified | Master control: locate authoritative document and map requirements without inventing IDs |
| B02 | #02/#04/#06 checkpoints report unverified runtime credentials/configuration or Google service-account failures; connector sheet access is not app access | DEV 1: verify authorized issuer, DB and Google integration, no secret disclosure; run synthetic runtime checks |
| B03 | #06 branch head differs from earlier open-PR list | Segment 06 + DEV 1: refresh PR/head, validate exact SHA and any new file overlap |
| B04 | #03/#05/#06 identify unresolved WhatsApp publication/availability eligibility semantics | DEV 1 + 03/05/06: reconcile approved policy, add persisted publication/negative tests |
| B05 | #08 owner selector not integrated; name-based owner lookup reported | DEV 1 + 08: account-ID scoped no-store route, two-account tests; do not infer ownership |
| B06 | #07 self-service claiming and #10 lead scope/attribution not fully verified | 02/07/10: secure claims and reconciled unique evidence; no charging |
| B07 | #12 preview and real-device authenticated PWA gates unresolved | DEV 1 + 02/12: integrate and test exact candidate; distinguish simulated vs physical |
| B08 | #06 checkpoint reports Vercel free deployment quota on #113; current quota not checked | DEV 1: defer preview if quota persists; no paid upgrade/bypass |
| B09 | #11 private route fallback/noindex and preview indexing concerns | DEV 1 + 11/12: verify actual responses, server auth remains privacy control |

## Release queue — DEV 1 exclusively

Order is proposed dependency order, not authorization to merge. Existing automation priority for the GIA mandate remains intact.

1. **P0 current integration:** #105 combines #84/#99/#102 according to its PR title and changed paths. Compare actual commits/patches and exact-head CI; reconcile #112 and #113/#116. #99 already consolidates #72–74 and #87–98; do not merge these independently without checking duplication. #30 is superseded by #84 per security checkpoint; do not blindly merge it.
2. **P0 GIA mandate:** #101 canonical alias, #104 metadata, #106 regression (stacked on #104), and #102 directory/media fallback (in #105). Confirm dependency ordering and avoid duplicate patches. Approved leasing mandate only; exact canonical inventory, public privacy and approved media; no unsupported exclusive sale claim.
3. **P0 PWA/auth integration:** #100 is stacked on #99 branch; reconcile with chosen combined candidate, #112 and #29/#110 routing. Device and session gates required.
4. **P0 inventory/admin safety:** #113 and #116 must be coordinated with shared route/permission changes; prove persisted publication, authorization and public redaction.
5. **P1 independent segment candidates:** #111, #114, #115, #103, #107, #108, #109, #110; review their exact-head CI and dependencies individually. Isolated module tests do not certify runtime wiring.
6. Older open branches/PRs (including #12, #13, #14, #15, #16, #24, #29, #5, #6, #1–3) require reconciliation and scope/duplicate audit; no blind merge or automatic closure.

**Release gates:** Refresh main, PR head/base and file overlaps; reconcile approved requirements; pass relevant regression, TypeScript/build and Android CI where applicable on exact integration SHA; verify preview runtime, canonical public routes, verified inventory, privacy, RBAC and authenticated flows with synthetic data; ensure migration/backout plan and rollback readiness as applicable; central DEV 1 alone approves merge/promotion; verify production smoke tests after release. Record exact links, timestamps and blockers; a green build/READY preview alone is not release certification.

## Operating cadence and status reporting

Manual discussions and cycles may proceed in dedicated chats. Existing five active tasks remain unchanged: central website development, broker development, owner portal, commercial project enrichment, and new project accuracy audit. Research automation is not a code-release agent. Do not create, pause or reconfigure schedules from this registry. Use the next-action button to launch a single bounded cycle using current evidence, not this static snapshot alone. No automatic execution, cross-chat synchronization, lock or production promotion is implemented by this document.

Per-cycle record: segment; approved scope; base/head SHA; changed paths; overlaps/dependencies; implementation and tests; exact CI/preview evidence or blocker; release state (draft / tested / integration pending / released with proof); next independent task. Unknown or pending is not passed.

## Approved change control — TLC-SHORTS-001

Founder approved 15 Dec 2026 IST. [Detailed approved scope and phased requirements](TLC_SHORTS_001_SPECIFICATION.md). Segment 11 is primary owner; DEV 1 release authority and DEV 2 shared frontend authority remain unchanged. This addendum is not a replacement for Specification v1.1 or evidence of implementation. Approved: YouTube Shorts, Instagram Reels, Facebook Reels, canonical property/project associations, broker/developer profiles, vertical feed, admin approval, WhatsApp/site visit CTAs, saves/personalized discovery, conversion analytics and AI-assisted captions. No paid services or new automation.

**Active work:** documentation-only feature specification on branch segment11/tlc-shorts-spec-20261215, based on coordination PR #117; no shared runtime path reserved. Next independent candidate: Segment 11 URL identity/normalization and synthetic regression tests, after checking #110 and all related PRs. Do not modify server/app.ts, AppShell, media admin, shared store, project detail, analytics or PWA routing until relevant owners coordinate. Existing photo/gallery/media approval and legacy PropertyItem.videoUrl must be inspected/reused, not replaced blindly. Segment responsibilities and release gates are in the linked specification. No live writes, external media downloads or production promotion. Existing P0 production/GIA queue remains ahead of feature release.

**Feature blockers:** provider-specific embedding and availability must be tested; legacy video associations, canonical identity and rights evidence must be audited; persistence/schema choice requires DEV 1; shared media/navigation/auth/CRM changes depend on existing PRs; full v1.1 requirement mapping remains outstanding. A safe original-link fallback is required when embedding is not available. Approved scope does not certify provider access or feature readiness.
