import { NextResponse } from "next/server";
import { readApprovedPublicListings } from "../../../lib/approved-sheets";
import snapshot from "../../../lib/commercial-public-snapshot.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

export async function GET() {
  try {
    const listings = await readApprovedPublicListings();
    return reply({ listings, status: listings.length ? "APPROVED_LISTINGS" : "AWAITING_APPROVED_PUBLIC_INVENTORY" });
  } catch {
    // The approved release snapshot is limited to commercial public fields and expires.
    // Registry deployments continue to require their explicit approval records.
    const directMode = process.env.TLC_MASTER_PUBLICATION_MODE !== "registry";
    if (directMode && Date.now() < Date.parse(snapshot.expiresAt)) {
      return reply({
        listings: snapshot.listings,
        status: "VERIFIED_INVENTORY_SNAPSHOT",
        updatedAt: snapshot.asOf
      });
    }
    return reply({ listings: [], status: "TEMPORARILY_UNAVAILABLE" }, 503);
  }
}
