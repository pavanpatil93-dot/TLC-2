import type { MetadataRoute } from "next";
import { canonicalOrigin, productionIndexing } from "../lib/site-seo";
import { publicPropertyPath, puneLandings } from "../lib/pune-landing-pages";
import { readSearchInventory } from "../lib/pune-landing-inventory";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!productionIndexing) return [];

  const paths = new Set(["/", "/properties", "/projects", ...puneLandings.map(page => "/" + page.slug)]);
  for (const listing of await readSearchInventory().catch(() => [])) {
    const path = publicPropertyPath(listing);
    if (path) paths.add(path);
  }

  return [...paths].map(path => ({ url: canonicalOrigin + path }));
}
