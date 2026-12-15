# Segment 05 release-readiness checklist — Cycle 14
Baseline e4c2336 (Cycle 13): exact 511/511 regression, 8/8 real Chromium built-app scenarios, web/TypeScript and Android build green; Vercel deployment dpl_4rifzmrRkXQrTEgJfd8kz45jcASL READY, target preview, exact Git SHA. Direct HTTP runtime attempt failed DNS in execution environment; authenticated fetch tool can create a temporary share link, not used under read-only scope. No live preview interaction or live inventory counts certified.
## Evidence inventory (cycles 01–13)
| Cycle | Implemented scope | Evidence / outstanding |
|---|---|---|
| 01 | public search | regression + built-app search |
| 02 | privacy/eligibility | projected UI gate; authoritative server policy still shared |
| 03 | relevance/autocomplete | regression; no multilingual quality guarantee |
| 04 | safe search URLs | browser restoration/referral |
| 05 | comparison | browser across pages; Cycle14 collision fix |
| 06 | shortlist/combined validation | browser shortlist; combined write not mounted |
| 07 | geography | browser project groups; recorded not independently verified coordinates |
| 08 | requirement recommendation | browser matcher; legacy public matcher route still shared |
| 09 | bounded pagination | browser 320/390/768/1280 and 10k synthetic processing; full dataset still loaded |
| 10 | browser integration | 8/8 latest baseline |
| 11 | detail safety helper | isolated tests; shared detail mount pending |
| 12 | account ownership controller | isolated tests; shared store still unowned |
| 13 | selection HTTP/CAS | localhost synthetic transactions; no durable repo/auth adapter/Android consumer |
## Required release gates
- [ ] DEV1 reconcile #105/#121 with #115, #112 auth, #113 inventory/types/pricing, #108 matching/projections, #111 frontend and #114 project evidence. Eight related PR path lists had zero direct overlap at inspection; dependency changes still require combined CI.
- [ ] Public detail guard, related selection, map link and legacy public matcher route fixed in actual shared runtime; authoritative server eligibility/price provenance verified.
- [ ] Account selections actual authenticated raw HTTP mount and durable transactional repository, account lifecycle/shared store/legacy preference cleanup; no cross-account replay during token renewal. See SEGMENT05_ACCOUNT_SELECTION_SYNC.md.
- [ ] Combined enquiry/site visit persistence and consent with CRM and GIA mandate authority; no false booking state.
- [ ] Server-side pagination/index and payload/latency benchmark with approved data, or explicit DEV1 acceptance of current client-load limits.
- [ ] Exact merged-candidate CI, built-app/browser + real authorized preview, verified public counts/privacy and referral behavior; responsive real device, PWA/Android auth/cache/sync.
- [ ] Segment11 SEO canonical/indexability and project metadata regression on exact candidate.
- [ ] Full Specification v1.1 traceability reviewed; release authority DEV1; no promotion without approval.
Cycle14 changes are isolated comparison safety and test improvements; checklist is a release gate, not certification.

## Cycle 15 exact-source review
3aa7c79 all 516 assertions and nine Chromium scenarios confirmed. Main independently advanced to 7130b68. Exact review patch targets DEV1 PR121 0b22b8c, not current main or DEV2 #125 b22a55d. Apply only in disposable clean checkout; all edited source blobs and anchors verified. Candidate CI tests patched real detail/matcher components, but does not mount durable account API or modify shared auth/store. AccountSelectionTransport uses captured session and no auto renewal/replay; proposed apiClient capture patch requires DEV1/02 acceptance. Reconcile DEV2 StickyEnquiryBookingRail changes before accepting map patch. Actual integrated release gates remain unchecked.

Cycle16: disposable PostgreSQL account selection adapter and fixture workflow added; verified prior all 5 workflows and 538 assertions + 9/3 browser cases. Production DB schema/RLS, verified session authority and actual store/API registration still require DEV1/02 clearance. Conservative table-lock strategy requires throughput review. No release certified.

Cycle17: Cycle16 580 assertions and all six CI verified. Scoped locking prototype replaces broad SHARE lock, but proposed writer trigger/index/domain schema exists only in disposable fixture. DEV1/03 approval of all-writer protocol, no privileged bypass, identity domain remediation and production contention benchmarking required; DEV1/02 authoritative session adapter remains pending.

Cycle18: predecessor all six CI and 600 assertions confirmed. Disposable large-inventory and concurrent load fixture plus bounded resource handling added. Production approval still requires authorized schema/roles/session authority, real workload distributions and contention benchmark, exact candidate mounting and device validation. No runtime release certified.

Cycle19: production schema review proposal and isolated attestation implementation committed. Require approved independently captured manifest, exact writer/constraint/index/RLS definitions, nonprivileged dedicated service role, full identity preflight and real session authority; attested path benchmark and actual runtime integration pending. No production schema verified or installed.

Cycle20: prior 704 assertions, 9+3 browser and six exact CI verified. Added attested-path performance and controlled deployment fence/rollback tests. Final handoff consolidated under SEGMENT05_FINAL_HANDOFF.md. No additional scope expansion requested until DEV1 accepts schema, auth, runtime and candidate integration dependencies.
