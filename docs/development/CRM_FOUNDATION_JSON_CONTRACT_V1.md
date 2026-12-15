# CRM foundation JSON contract — draft v1
2026-12-15, UCRM-01/02/03/05/06/26, PR #118 specification. Domain contract only: no HTTP endpoint, migration or live database approved. Server owns identity, authorization, evidence, version and UTC timestamps. Android and web use the same field names and semantics; do not send trustedAccountId, actorId, clientId, segment, version or source consent as create-command authority. Future HTTP decoder must reject unknown fields, malformed JSON, missing fields and non-object bodies; typed service is not an HTTP validator.

## Create command (synthetic)
```json
{"operationId":"op-device-001","sourceId":"enq-synthetic-001","transaction":"Lease","description":"Office requirement","assignedToId":null}
```
Create requires exact canonical persisted enquiry reference, explicit commercial scope and consent evidence, and optional server-validated active commercial staff assignee. One requirement per canonical enquiry in this contract; separate enquiry IDs may share a verified client account but never collapse separate requirements. Unconfirmed source creates an unlinked client; no phone/name-based automatic merge. Existing legacy/manual lead and requirement import will require a separate namespaced source contract and approved reconciliation. No real account evidence inferred from Android contactVerified.

## Update command (synthetic)
```json
{"operationId":"op-device-002","requirementId":"2d4304e7-01b7-4be0-9b37-a4233b0f0002","expectedVersion":1,"description":"Larger office requirement","assignedToId":"staff-synthetic-001"}
```
Full replacement of editable fields only, not a patch. Source, client, commercial segment, transaction and identifiers immutable in current contract. No reassignment by display name. Explicit null clears assignment; blank text invalid. Expected version positive safe integer. Stale edits conflict; refresh then deliberately resubmit with new operation ID. Do not auto-overwrite or discard offline work.

## Receipt (synthetic)
```json
{"requirementId":"2d4304e7-01b7-4be0-9b37-a4233b0f0002","clientId":"2d4304e7-01b7-4be0-9b37-a4233b0f0001","version":1}
```
Receipt only after committed transaction. Operation key scoped by authenticated actor, exact normalized command SHA-256 fingerprint; replay returns original receipt even if record has since advanced. Different payload with same key conflicts. Different key for same source conflicts. Keep immutable receipt, do not confuse returned version with latest state. Actor/key/fingerprint are server-internal; retain operation keys in Android durable outbox until acknowledged; never issue new key on uncertain delivery. Proposed database uniqueness on verified account ID when non-null, source ID, actor+operation ID, activity ID and requirement+version. Future implementation must handle serialization/unique conflicts via retry/re-read, not treat all unique violations as replay.

## Read response (synthetic)
```json
{"requirement":{"id":"2d4304e7-01b7-4be0-9b37-a4233b0f0002","clientId":"2d4304e7-01b7-4be0-9b37-a4233b0f0001","sourceId":"enq-synthetic-001","segment":"Commercial","transaction":"Lease","description":"Office requirement","assignedToId":null,"version":1,"updatedAt":"2026-12-15T10:00:00.000Z"},"activities":[{"id":"2d4304e7-01b7-4be0-9b37-a4233b0f0003","requirementId":"2d4304e7-01b7-4be0-9b37-a4233b0f0002","actorId":"admin-synthetic-001","kind":"Created","version":1,"occurredAt":"2026-12-15T10:00:00.000Z","previousAssigneeId":null,"assignedToId":null}]}
```
Current event records actor, time, version, type and assignment history, not full before/after description snapshot. Preserve historical source and activity IDs; richer immutable change evidence requires review. Future adapter must order activities by version and validate requirement ID scope; read only for authorized commercial management in this cycle. No public portal response. Server no-store and no private service worker caching; logout/account-switch clears client state. Android maps UUID strings and version to Long, UTC ISO-8601 strings; preserve unknown legacy fields separately during migration. Web renders server version and confirmed receipt, not optimistic final success.

## Error contract (proposed HTTP mapping; not implemented)
FORBIDDEN 403; INVALID_INPUT 400; UNVERIFIED_SOURCE 409; SOURCE_EXISTS 409; OPERATION_CONFLICT 409; STALE_VERSION 409; NOT_FOUND 404; INVALID_ASSIGNEE 400. Unauthenticated HTTP request should be rejected at auth middleware with 401. No stack, contact or raw evidence in response. Transaction failure is unavailable/retryable only where server can safely distinguish; client retains operation key. Source evidence and assignee eligibility must be read within transaction; enforce DB foreign keys/unique indexes and CAS, append activity and receipt in same transaction. Synthetic fixture serializes transactions and clones state; does not establish restart persistence, actual PostgreSQL behavior or Android sync. Those are next implementation gates.

## Cycle 09 policy refinement (synthetic implementation; DEV 1 review required)
Every service operation, including reads and exact receipt replay, revalidates persisted active actor role/division against the authenticated principal in its transaction; a role change requires fresh authorized principal. Current canonical source/consent/identity must still be valid and match the stored client linkage before ordinary reads, edits and replay. Revoked source or identity returns UNVERIFIED_SOURCE without exposing or deleting original receipt/history. Authorized exact replay returns original receipt even if version advanced or previous assignee later became ineligible; no new write or reassignment occurs. New writes validate selected assignee. Locks serialize revocation versus operations; a revocation committed first must deny a waiting operation after retry, not retroactively undo committed operations. These rules supersede earlier pending actor/replay descriptions for the test adapter only. Separate compliance/retention access and re-consent/reconciliation policy need review; no production activation.
