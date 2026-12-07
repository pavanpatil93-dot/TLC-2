import { NextResponse } from "next/server";
import { readApprovedPublicCatalog } from "../../../lib/approved-sheets";
import snapshot from "../../../lib/commercial-public-snapshot.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body: unknown, status = 200, cacheable = true) {
  return NextResponse.json(body, {
    status,
    headers: {
      // Cache for 60s on Vercel Edge CDN and serve stale for 5m while revalidating
      // so 31,000+ concurrent brokers and users browse instantaneously.
      "Cache-Control": cacheable
        ? "public, s-maxage=60, stale-while-revalidate=300"
        : "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function GET() {
  try {
    const { listings, projects } = await readApprovedPublicCatalog();
    return reply({
      listings,
      projects,
      status: listings.length ? "APPROVED_LISTINGS" : "AWAITING_APPROVED_PUBLIC_INVENTORY",
      updatedAt: new Date().toISOString()
    });
  } catch {
    const directMode = process.env.TLC_MASTER_PUBLICATION_MODE !== "registry";
    if (directMode && Date.now() < Date.parse(snapshot.expiresAt)) {
      return reply({
        listings: snapshot.listings,
        projects: [],
        status: "VERIFIED_INVENTORY_SNAPSHOT",
        updatedAt: snapshot.asOf
      });
    }
    return reply({ listings: [], projects: [], status: "TEMPORARILY_UNAVAILABLE" }, 503, false);
  }
}
