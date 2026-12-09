import type { MetadataRoute } from "next";
import { readApprovedPublicListings } from "../lib/approved-sheets";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.VERCEL_ENV !== "production") return [];
  const base = "https://www.theleasingcompany.in";
  const listings = await readApprovedPublicListings().catch(() => []);
  const paths = new Set(["/", "/properties", "/projects"]);
  for (const listing of listings) {
    const code = listing.unitId || listing.id.split(":").at(-1);
    if (code && /^[a-z0-9_-]{1,64}$/i.test(code)) paths.add("/property/" + encodeURIComponent(code));
  }
  return [...paths].map(path => ({ url: base + path }));
}
