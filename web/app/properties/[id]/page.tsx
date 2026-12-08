import Link from "next/link";
import { redirect } from "next/navigation";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import PropertyGallery from "../../../components/property-gallery";
import { sampleProperties } from "../../../components/property-card";
import { amountLabel, decodePropertyId, propertyCategory, valueLabel } from "../../../lib/property-display";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ref?: string }>;
};

export default async function PropertyDetails({ params, searchParams }: Props) {
  const { id: encodedId } = await params;
  const id = decodePropertyId(encodedId);
  const example = sampleProperties.find((property) => property.id === id);
  if (!example) {
    const { ref } = await searchParams;
    const query = typeof ref === "string" && ref.length <= 1000
      ? "?" + new URLSearchParams({ ref }).toString()
      : "";
    redirect("/property/" + encodeURIComponent(id) + query);
  }

  return (
    <>
      <SiteHeader />
      <main className="container details-container">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/properties">Properties</Link> / Design sample
        </nav>
        <div className="details-head">
          <div>
            <span className="kicker">Design sample</span>
            <h1>{example.title}</h1>
            <p>{example.location}</p>
          </div>
          <div className="details-price">
            <small>Example pricing</small>
            <strong>{amountLabel(example.priceInr, example.transaction)}</strong>
          </div>
        </div>
        <p className="demo-label">Illustrative property with example pricing and photos.</p>
        <PropertyGallery isDemo />
        <section className="details-panel">
          <h2>Example property details</h2>
          <div className="details-spec-grid">
            <div><span>Transaction</span><strong>{propertyCategory(example)}</strong></div>
            <div><span>Property type</span><strong>{example.assetType || "Commercial"}</strong></div>
            <div><span>Carpet area</span><strong>{valueLabel(example.areaSqFt)}</strong></div>
            <div><span>Built-up area</span><strong>{valueLabel(example.builtUpSqFt)}</strong></div>
          </div>
          <Link href="/properties" className="btn btn-outline">Back to properties</Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
