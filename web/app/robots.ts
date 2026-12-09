import type { MetadataRoute } from "next";
import { productionIndexing, sitemapUrl } from "../lib/site-seo";

export default function robots(): MetadataRoute.Robots {
  return productionIndexing
    ? { rules: { userAgent: "*", allow: "/" }, sitemap: sitemapUrl }
    : { rules: { userAgent: "*", disallow: "/" } };
}
