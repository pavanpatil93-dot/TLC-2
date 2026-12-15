# Segment 05 — consolidated DEV1 release handoff (Cycle 20)
Decision: **isolated development candidate ready for integration review; production release NOT approved**. Exact evidence baseline c28e635: 704 counted assertions, 9 public Chromium and 3 pinned DEV1 patched scenarios, 6/6 workflows. Cycle20 adds restricted-role workload and controlled deployment tests; confirm exact successor CI in PR115 before relying on results. Earlier counts are assertions, not requirement completion percentages.
## Candidate alignment
- main 7130b68780f8886866903f8086465f451c39bbfd; #121 0b22b8cb9f5e5e6779790cced8eafd7bd187f024 stacked on #105 fdacec8; #112 2e17664; #113 0f638c4; #125 fb58973; #108 de42597. No new Segment05 shared-file clearance found. DEV2 #125 reservation accepts nullable map link interface only, not full detail geography/auth/store. Reconcile exact current heads rather than copying reserved files or merging stacked PRs twice.
## Required DEV1 decisions and acceptance
| Owner | Decision / action | Acceptance evidence |
|---|---|---|
| DEV1/DEV2 | Authorize one combined non-production candidate; reconcile current main, DEV1/DEV2 rail and public detail/matcher patch | exact candidate CI, actual mounted browser tests, no stale source blobs |
| DEV1/02 | Authoritative verified session identity, issuance/revocation/rotation, owner-scoped store lifecycle, raw-body mount and mutation policy | actual auth fixture/staging tests incl account switch, refresh, logout, suspension, CSRF, stale dispatch |
| DEV1/03/04 | Approve schema, all-writer protocol, code identity stability, publication/pricing and map evidence | authorized catalog + aggregate preflight, exact approved manifest, DB privileges, RLS, real import contention, canonical data |
| DEV1/DBA | Dedicated credential, cooperative deployment fence, controlled schema change/rollback plan | reviewed lock domain, approved offline manifest, drain/disable route, no privileged bypass, independent review |
| DEV1/09 | Combined enquiry and consent persistence | real authorized transaction and booking semantics; selections not consent |
| DEV2/12 | Account selection transport and native consumer, PWA no-store/cache exclusions | actual device and authenticated account-switch/refresh tests |
| DEV1/11 | Search URL/SEO and publication review | exact candidate canonical URLs/indexability and public privacy, authorized preview |
## Artifacts
- docs/development/segment05-integration-patch/manifest.json: exact pinned #121 source; three actual mounted browser scenarios, not final integrated branch.
- SEGMENT05_ACCOUNT_SELECTION_SYNC.md: wire protocol, controller, captured-credential transport.
- SEGMENT05_POSTGRES_SELECTION_MOUNT.md: transaction and canonical inventory writer protocol.
- SEGMENT05_SELECTION_SCHEMA_REVIEW.md: explicit approved schema manifest, restricted role, RLS and cooperative deployment fence.
- SEGMENT05_RELEASE_READINESS.md: outstanding release gates.
## Stop condition
No production promotion, new DDL or live writes authorized. Vercel rate limit skipped. Current fixture success does not establish real session authority, live schema, final integrated runtime, Android device sync or public inventory count. Escalate the named approvals; avoid further isolated feature cycles without new accepted scope. No auto-enrollment or automatic retry of ambiguous commits. Preserve production and current user data.
