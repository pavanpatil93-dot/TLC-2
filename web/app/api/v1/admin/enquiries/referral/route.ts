import { NextResponse } from "next/server";
import { hasPermission, privateNoStore, resolveVerifiedPrincipal, withSubjectTransaction } from "../../../../../../lib/server/authorization";
import { referralIdPattern } from "../../../../../../lib/server/broker-referral";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: privateNoStore });
  const admin = await resolveVerifiedPrincipal(request);
  if (!admin) return reply({ error: "AUTHENTICATION_REQUIRED" }, 401);
  if (!hasPermission(admin, "account:manage")) return reply({ error: "FORBIDDEN" }, 403);
  const body = await request.json().catch(() => null);
  const { enquiryId, brokerId, previousBrokerId } = body ?? {};
  if (typeof enquiryId !== "string" || !referralIdPattern.test(enquiryId) ||
      (brokerId !== null && (typeof brokerId !== "string" || !referralIdPattern.test(brokerId))) ||
      (previousBrokerId !== null && (typeof previousBrokerId !== "string" || !referralIdPattern.test(previousBrokerId)))) {
    return reply({ error: "INVALID_REFERRAL" }, 400);
  }
  try {
    const updated = await withSubjectTransaction(admin.subject, async db => {
      const change = await db.query(
        "UPDATE tlc.property_enquiries SET web_credited_broker=$2 WHERE id=$1 AND web_consent_at IS NOT NULL AND ($2::uuid IS NULL OR web_broker_referrals @> jsonb_build_array(jsonb_build_object('brokerId',$2::uuid::text))) AND web_credited_broker IS NOT DISTINCT FROM $3::uuid RETURNING id",
        [enquiryId, brokerId, previousBrokerId]
      );
      if (!change.rowCount) return false;
      await db.query("INSERT INTO tlc.audit_events(actor_account_id,action,entity_type,entity_id,diff) VALUES($1,'confirm_broker_referral','property_enquiry',$2,$3::jsonb)", [
        admin.accountId, enquiryId, JSON.stringify({ previousBrokerId, brokerId })
      ]);
      return true;
    }, true);
    return updated ? reply({ brokerId }) : reply({ error: "REFERRAL_NOT_FOUND_OR_CHANGED" }, 409);
  } catch { return reply({ error: "REFERRAL_REVIEW_UNAVAILABLE" }, 503); }
}
