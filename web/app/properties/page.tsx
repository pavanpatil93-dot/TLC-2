import type { Metadata } from "next";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import PropertyFinder from "./property-finder";
import { productionIndexing } from "../../lib/site-seo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Commercial Properties for Lease and Sale in Pune | The Leasing Company",
  description: "Browse verified offices, retail shops, showrooms and pre-leased commercial properties in Pune. Filter by locality, carpet area and budget.",
  alternates: { canonical: "/properties" }
};

export default function PropertiesPage() {
  return <>
    <SiteHeader />
    <main>
      <section className="directory-intro"><div className="container">
        <h1 className="page-title">Explore commercial properties in Pune</h1>
        <p className="section-lede">Search and shortlist offices, retail spaces and commercial investments.</p>
      </div></section>
      <div className="container"><PropertyFinder allowDemo={!productionIndexing} /></div>
    </main>
    <SiteFooter />
  </>;
}
