# Segment 12 — Proposed Android/web synchronization contract

Cycle 03, 15 Dec 2026 IST. Design and integration handoff only: no new live endpoints, database schema, queue migration, credential changes or native writes. Authority: existing approved requirements, DEV1, Segment02 (auth), Segment03 (inventory), Segment09 (CRM). This complements PR118's unified CRM contract, not a replacement for it.

## Evidence and gap

TLC-1 main 74cbfff230bca06a377c06ce2c29f1c3ee5ff99e:
- PendingSyncQueue.kt retains immutable attempted operation snapshots, UUID operation IDs, per-property ordering, review states and capped retry delay. Its legacy queue entries lack a server-authenticated account binding and canonical server version.
- AppsScriptSyncProtocol.kt checks HTTP success plus action, operation ID (UPSERT), property code and permanent record acknowledgements; checks durable queue capability flags. It also recognizes legacy residential inventory tabs. This does not establish commercial-only authenticated TLC-2 synchronization.
- PendingSyncWorker and BackgroundSyncScheduler use the configured HTTPS script.google.com endpoint and WorkManager network constraints. Do not redirect legacy pending writes to TLC-2 or infer permissions from local identity. Native build failure logs unavailable (Cycle 02).
- PR118 unified CRM specification at 17f85501ed6f28520964e3d69c187556d06b59dc already proposes shared canonical IDs, scoped cursor, transactional acknowledgements, version checks, durable outbox, conflict UI, no-store and account isolation. PR108 owns CRM implementation; Segment12 must not duplicate it.

## Contract to agree before runtime integration

| Layer | Required behavior |
|---|---|
| Authority | Existing authorized TLC2-Staging backend via DEV1 server API; master inventory source retains its authority. Commercial-only records, canonical server IDs, no direct privileged DB credentials in APK or PWA. |
| Identity | Server derives account ID, active role, status and scope from verified session; no caller-provided account/role as authorization. Native auth flow and secure OS credential storage reviewed by Segment02; web retains its approved session approach. No cookie copying between devices. |
| Read | Account- and permission-scoped cursor, stable ordering, per-record version, explicit tombstones where approved; private responses no-store. Cursor is opaque and bound to scope, reject cross-account/role replay. No private PWA service-worker cache or offline private browser storage. |
| Operation | Proposed versioned envelope: protocol version, operation UUID, allowlisted entity kind/action, canonical entity ID or approved create correlation ID, expected version (required for updates), immutable normalized payload. Server computes payload digest; validates every field and authorization. Client account/device metadata is advisory only. |
| Idempotency | Unique server key (authenticated account ID, operation UUID); bind entity/action/expected version/payload digest. Same key + same content returns original committed acknowledgement only after current authorization check. Different content or target => conflict, never overwrite/reuse key. |
| Transaction | Authorization, optimistic compare-and-set, mutation, audit and durable idempotency receipt atomic in one backend transaction. Never acknowledge before commit; retry uncertain outcome with same key and immutable payload. No claim of exactly-once network delivery. |
| Acknowledgement | Match protocol, operation ID, canonical entity ID, resulting version and committed status; persisted receipt bound to account. HTTP 2xx alone, health response, HTML or legacy script success is insufficient. Never delete queue entry for mismatched or ambiguous acknowledgement. |
| Retry | Native outbox only after explicit security/storage and migration approval; bind every entry to verified account, halt on logout/account/role change, no replay under another identity. Keep unresolved items quarantined; bounded exponential backoff with jitter for retryable network/429/5xx; honor Retry-After; pause on auth, permission, validation or version conflict. No automatic PWA writes on reconnect. |
| Conflict | On stale version or payload/identity conflict return scoped review state; preserve original attempted snapshot and server history. New intentional edit gets new operation ID only after reconciliation. Never silently merge by contact, property name or referral ID. |
| Migration | Read-only dry-run legacy namespace mapping, explicit property/client/requirement IDs, quarantine unknown scope, preserve history and original data; reconcile counts, duplicates and consent. No bulk import, sheet replay or native queue migration without reviewed backup, rollback and approval. |

## Acceptance gates

DEV1: agree endpoint schema, transaction/repository adapter, receipt retention, versioning and response codes (no routes implemented here). Segment02: verify issuer, active identity, account switches, revocation, no-store and credential storage. Segment03: canonical inventory mapping, publication authority and built-up PSF, prevent stale availability/unauthorized edits. Segment09: shared identity/requirements/activity history and idempotency/deduplication semantics from PR118. Segment12: device reconnect/timeout, app restart, stale response, wrong account and version, replay same versus changed operation, network interruption after commit, revoked role, no private PWA caching; shared synthetic Kotlin/TS fixtures once API is agreed. Physical Android/iOS tests and native build recovery are prerequisites.

The Cycle 03 PWA reconnection check is anonymous GET /api/health, without cookies, authorization, cache or write retry. It checks only server identity and database health; it never asserts fresh inventory, valid session, Google Sheet connectivity, or successful synchronization. This proposed contract is not a deployed synchronization implementation or approval for private offline storage.
