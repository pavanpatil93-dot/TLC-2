import { NextResponse } from "next/server";
import { privateNoStore, resolveVerifiedPrincipal, withSubjectTransaction } from "../../../../lib/server/authorization";
import { issueBrokerReferral, unitCodePattern } from "../../../../lib/server/broker-referral";
import { readApprovedPublicListings } from "../../../../lib/approved-sheets";
import { adminSiteUrl } from "../../../../lib/server/admin-email";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: privateNoStore });
  const account = await resolveVerifiedPrincipal(request);
  if (!account) return reply({ error: "Sign in with your verified broker account." }, 401);
  if (account.accountKind !== "broker") return reply({ error: "Broker branding requires a broker profile." }, 403);
  const body = await request.json().catch(() => null);
  const code = body?.unitCode;
  if (typeof code !== "string" || !unitCodePattern.test(code)) return reply({ error: "Invalid property code." }, 422);
  let listings;
  try { listings = await readApprovedPublicListings(); }
  catch { return reply({ error: "Live inventory could not be checked." }, 503); }
  const matches = listings.filter(item => (item.unitId || item.id.split(":").at(-1))?.toLowerCase() === code.toLowerCase());
  if (matches.length > 1) return reply({ error: "Property reference is ambiguous. Contact TLC before sharing." }, 409);
  const listing = matches[0];
  if (!listing) return reply({ error: "This property is no longer available for sharing." }, 404);
  const brokerName = account.displayName.trim().slice(0, 120);
  if (!brokerName) return reply({ error: "Add a display name to your broker profile." }, 422);
  // Only read the signed-in broker's own registered contact, never the listing source.
  let phone: string | null = null;
  try {
    phone = await withSubjectTransaction(account.subject, async db => {
      const result = await db.query<{phone_e164: string | null}>(
        "SELECT phone_e164 FROM tlc.accounts WHERE id=$1 AND auth_subject=$2 AND account_kind='broker' AND approval_state='active'",
        [account.accountId, account.subject]
      );
      return result.rows[0]?.phone_e164 ?? null;
    });
  } catch { return reply({ error: "Broker contact could not be checked." }, 503); }
  if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone)) return reply({ error: "Add a valid registered contact number to your broker profile." }, 422);
  const token = await issueBrokerReferral({ brokerId: account.accountId, brokerName, sharedProperty: code });
  if (!token) return reply({ error: "Broker referral links have not been activated." }, 503);
  const shareUrl = adminSiteUrl() + "/property/" + encodeURIComponent(code) + "?ref=" + encodeURIComponent(token);
  const message = [
    listing.projectName || listing.title.split(" · ")[0], listing.location,
    listing.assetType || "", listing.transaction === "lease" ? "For lease" : "For sale",
    listing.furnishing && !listing.furnishingIsStandard ? listing.furnishing : "",
    listing.areaSqFt ? `${listing.areaSqFt.toLocaleString("en-IN")} sq.ft. ${listing.carpetEstimated ? "estimated " : ""}carpet` : "",
    listing.priceInr ? `₹${listing.priceInr.toLocaleString("en-IN")}${listing.transaction === "lease" ? " per month" : ""}` : "",
    "", "View listing and similar properties:", shareUrl, "", "For details and site visits: " + brokerName, "Contact: " + phone
  ].filter(Boolean).join("\n");
  return reply({ shareUrl, whatsappUrl: "https://wa.me/?text=" + encodeURIComponent(message) });
}
