import "server-only";
import { unstable_cache } from "next/cache";
import { readApprovedPublicListings } from "./approved-sheets";
import snapshot from "./commercial-public-snapshot.json";
import type { PublicListing } from "./public-inventory";

export const readSearchInventory = unstable_cache(readApprovedPublicListings, ["tlc-approved-search-inventory"], { revalidate: 120 });

export async function readLandingInventory(): Promise<{ listings: PublicListing[]; status: "live" | "snapshot" | "unavailable" }> {
  try {
    return { listings: await readSearchInventory(), status: "live" };
  } catch {
    if (process.env.TLC_MASTER_PUBLICATION_MODE !== "registry" && Date.now() < Date.parse(snapshot.expiresAt)) {
      return { listings: snapshot.listings as PublicListing[], status: "snapshot" };
    }
    return { listings: [], status: "unavailable" };
  }
}
