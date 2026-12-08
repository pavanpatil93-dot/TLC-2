import { NextResponse } from "next/server";
import { hasPermission, privateNoStore, resolveVerifiedPrincipal, withSubjectTransaction } from "../../../../../../lib/server/authorization";
import { makeStaffListing, PublicationError, publishStaffListing, staffSheetPublishingEnabled } from "../../../../../../lib/server/staff-sheet-publication";
import { residentialAssets, submissionDraft } from "../../../../../../lib/server/validation";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: privateNoStore });
  const principal = await resolveVerifiedPrincipal(request);
  if (!principal) return reply({ error: "Sign in to the TLC staff workspace." }, 401);
  if (principal.accountKind !== "employee" || !hasPermission(principal, "property:publish")) return reply({ error: "You need TLC publishing access." }, 403);
  if (!staffSheetPublishingEnabled()) return reply({ error: "Publishing to the Master Sheet is awaiting setup." }, 503);

  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return reply({ error: "Open a valid submission." }, 400);
  const input = await request.json().catch(() => null);
  const evidence = typeof input?.evidenceReference === "string" ? input.evidenceReference.trim() : "";
  if (input?.verified !== true || evidence.length < 3 || evidence.length > 500) {
    return reply({ error: "Confirm the verification checks and enter a private reference for the owner’s permission." }, 422);
  }

  try {
    const approved = await withSubjectTransaction(principal.subject, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [id]);
      const { rows: [submission] } = await db.query<{ state: string; proposed_values: unknown }>(
        "SELECT state, proposed_values FROM tlc.property_submissions WHERE id = $1", [id]
      );
      if (!submission || !["submitted", "under_review", "returned", "approved"].includes(submission.state)) {
        throw new PublicationError("This submission is no longer available to publish.");
      }
      const { value: draft } = submissionDraft(submission.proposed_values);
      if (!draft) throw new PublicationError("This submission needs corrected details before publishing.");
      if (residentialAssets.includes(String(draft.assetType)) && !hasPermission(principal, "account:manage")) {
        throw new PublicationError("Ask a TLC administrator to publish this residential property.");
      }
      const listing = makeStaffListing(id, draft);
      const { rows: [existing] } = await db.query<{ metadata_id: number; published_at: string | null }>(
        "SELECT metadata_id, published_at FROM tlc.submission_publications WHERE submission_id = $1", [id]
      );
      if (existing) return { listing, ...existing };

      if (submission.state !== "approved") {
        const result = await db.query(
          `UPDATE tlc.property_submissions SET state = 'approved', reviewed_by = $2, reviewed_at = now(), review_reason = 'Verified for publication'
           WHERE id = $1 AND state IN ('submitted','under_review','returned')`, [id, principal.accountId]
        );
        if (!result.rowCount) throw new PublicationError("This submission changed. Refresh the review and try again.");
      }

      const { rows: [publication] } = await db.query<{ metadata_id: number; published_at: string | null }>(
        `INSERT INTO tlc.submission_publications (submission_id, approved_by, evidence_reference, public_key)
         VALUES ($1, $2, $3, $4) RETURNING metadata_id, published_at`, [id, principal.accountId, evidence, listing.key]
      );
      await db.query(
        `INSERT INTO tlc.audit_events (actor_account_id, action, entity_type, entity_id)
         VALUES ($1, 'approve_publication', 'property_submission', $2)`, [principal.accountId, id]
      );
      return { listing, ...publication };
    }, true);

    if (!approved.published_at) {
      await publishStaffListing(approved.listing, approved.metadata_id);
      await withSubjectTransaction(principal.subject, async (db) => {
        const result = await db.query(
          "UPDATE tlc.submission_publications SET published_at = now() WHERE submission_id = $1 AND published_at IS NULL", [id]
        );
        if (result.rowCount) await db.query(
          `INSERT INTO tlc.audit_events (actor_account_id, action, entity_type, entity_id)
           VALUES ($1, 'publish', 'property_submission', $2)`, [principal.accountId, id]
        );
      }, true);
    }

    return reply({ propertyCode: approved.listing.code, publicUrl: `/property/${encodeURIComponent(approved.listing.code)}` });
  } catch (error) {
    if (error instanceof PublicationError) return reply({ error: error.message }, 409);
    return reply({ error: "Publishing could not be confirmed. Open the submission and try again." }, 503);
  }
}
