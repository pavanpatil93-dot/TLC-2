# Super Admin centralized POC directory

Existing tables and routes are reused. No new migration, duplicate contact table, public phone exposure, or Master Sheet writes.

- GET /api/admin/project-contacts?offset=0&limit=50 (limit 1–100; default 50)
- Existing verified, active Super Admin authorization is required. Responses are private/no-store.
- Response: { ok: true, items: [{ phone, associations: [{projectId, projectName, locality, developerName, stockStatus, name, role, revision}] }], total, offset, limit }
- Phone is a normalized contact grouping key, not a verified personal identity; names and roles are association-specific. No global contact edits: edit each project using existing GET/POST /api/admin/projects/:id/contacts with its current revision.
- Do not put contact phone/email/name in URL query parameters, telemetry, provider prompts, or public page props. If client-side filtering is added, keep results in session-scoped state and clear them on session/account changes.
- Sold-out projects omit sourcing-manager associations (leasing/sales/other remain available to authorized admins); public enquiries route to TLC using developerStockStatus. Construction status is unchanged.
- Stale source identities, duplicate project IDs, residential records, and malformed contacts are discarded. Missing/unauthorized directory or repository errors return 503; no stale private data is exposed.
- Existing POST /api/projects/:id/sourcing remains the approval/revocation workflow. It is not a contact directory write endpoint.
- This read-only aggregation does not automatically link developer account identities, merge people, modify inventory, or approve sourcing access.
