import { NextResponse } from "next/server";
import { privateNoStore, resolveVerifiedPrincipal } from "../../../../lib/server/authorization";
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
  const listing = listings.find(item => item.id.split(":").at(-1) === code);
  if (!listing) return reply({ error: "This property is no longer available for sharing." }, 404);
  const brokerName = account.displayName.trim().slice(0, 120);
  if (!brokerName) return reply({ error: "Add a display name to your broker profile." }, 422);
  const token = await issueBrokerReferral({ brokerId: account.accountId, brokerName, sharedProperty: code });
  if (!token) return reply({ error: "Broker referral links have not been activated." }, 503);
  const shareUrl = adminSiteUrl() + "/property/" + encodeURIComponent(code) + "?ref=" + encodeURIComponent(token);
  const message = [
    listing.projectName || listing.title, listing.location,
    listing.areaSqFt ? `${listing.areaSqFt.toLocaleString("en-IN")} sq.ft. carpet` : "",
    listing.priceInr ? `₹${listing.priceInr.toLocaleString("en-IN")}${listing.transaction === "lease" ? " per month" : ""}` : "",
    "", "View listing and similar properties:", shareUrl, "", "Shared by " + brokerName + " · The Leasing Company"
  ].filter(Boolean).join("\n");
  return reply({ shareUrl, whatsappUrl: "https://wa.me/?text=" + encodeURIComponent(message) });
}
