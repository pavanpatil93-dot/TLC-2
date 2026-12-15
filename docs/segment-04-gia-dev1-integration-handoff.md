# Segment 04 — DEV1 controlled integration handoff (Cycle 11)

## Scope and release authority
Candidate branch `segment-04/gia-strict-candidate-20261215`, head `dc62ad9c98ca67e8373b4cbef3ba203e55537353`, based on PR121 `c4121cd`. PR114 is the independent regression/checkpoint branch. Do not merge or deploy from this handoff. DEV1 owns actual startup, source credentials, shared repository, migration and release integration. Segment03 owns normal inventory sync and source correction. No live credential activation, database writes or automation changes.

## Integration contract
- Compose createGiaGoogleReadTransport (explicit server-only credentials) with createGiaMasterSheetEvidenceProvider and inject as giaSourceEvidence in the reconciled Express app. Use only HE5-0; read-only Sheets and Drive metadata scopes. No source evidence from browser or property payload.
- Provider keeps process-local monotonic Drive version and modification-time floors even after cache invalidation. BigInt comparison, no rounding. Floors reset on process restart; a durable trusted high-water ledger across instances remains a design/release requirement. A higher version with lower modifiedTime fails closed conservatively. Explicit invalidation aborts current generation, prevents late cache writes, and preserves floors.
- OAuth refresh is single-flight per transport instance, with independent bounded exchange. A cancelled waiter cannot cancel others. Existing refresh completes within timeout even when all waiters cancel; no live verification. Response validation checks MIME, bounded bytes, UTF-8/JSON object and error envelope. Revoke only the matching token on a failed upstream read.
- Repository wrapper bounds acquisition to 5s and per-request snapshot age to 10s by default; refuses incomplete/future/stale authoritative snapshots, checks evidence age on access and isolates mutable returned objects. Legacy listProperties fallback timestamps the start of a fresh call, not an independently proven DB snapshot. Wire readSnapshot into actual repository only after DEV1 review; use trusted database transaction/read timestamp, complete population, cancellation and bounded result size. Do not reuse cross-request cache for publication decisions.
- Confirm actual shared route integration including anonymous detail, OG, photos, sitemap, inventory, project aliases and both enquiry paths. Preserve unrelated commercial behavior, role permissions and Segment03 primary-amount provenance. No new parallel enquiry endpoint.
- Reconcile normal sync with CAS mapping preservation. A dedicated mapping transaction (not generic full-payload upsert) needs native microsecond version checks, uniqueness across all identities, canonical project lock, audit in same transaction and rollback. Google version checks cannot be atomic with PostgreSQL.

## Read-only reconciliation readiness
Only after explicit authorization and verified live read-only configuration:
1. Confirm exact branch/head and authenticated HE5-0 identity. Capture Drive version/modifiedTime before and after all full commercial grids; reject any drift, incomplete grid or duplicate canonical project.
2. Acquire complete TLC2-Staging repository population with authoritative snapshot time and native row versions. No production DB access, no writes.
3. Run existing project mapping audit, GIA reconciliation and dry-run mapping proposal on the same evidence window. Match exact source ref AND exact property code; no fuzzy mapping; preserve existing IDs. Recheck source version before report.
4. Output aggregate counts and blocker categories only. Previous 80 source / 70 exact / 10 incomplete are historical, not a current availability claim. Keep missing area/price or ambiguous records quarantined. No actual repair or publication until separately approved.
5. Confirm project media independent permission evidence; metadata labels alone do not grant rights. Brand fallback remains required where unproven.

## Verification
Run exact-head PR114 scoped CI including strict Express and PostgreSQL jobs; retain baseline characterization separately from strict acceptance. Vercel quota remains blocked; do not retry/upgrade. Candidate is not live-release ready until DEV1 approves wiring, reconciles Segment03 changes, verifies actual credentials/read-only runtime, performance, cache semantics, and independent permission evidence.
