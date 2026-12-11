import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import BrokerShare from "../../../components/broker-share";
import { PropertyEnquiryButton } from "../../../components/property-enquiry";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import { amountLabel, propertyCategory, valueLabel } from "../../../lib/property-display";
import { slugifyProjectName } from "../../../lib/public-inventory";
import { readLandingInventory } from "../../../lib/pune-landing-inventory";
import { readBrokerReferral } from "../../../lib/server/broker-referral";
import { canonicalOrigin } from "../../../lib/site-seo";
import styles from "./property-detail.module.css";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ ref?: string }>;
};

const readProperty = cache(async (unitId: string) => {
  const { listings, status } = await readLandingInventory();
  if (status === "unavailable") throw new Error("Public inventory is temporarily unavailable");
  const code = unitId.toLowerCase();
  const matches = listings.filter(item => (item.unitId || item.id.split(":").at(-1))?.toLowerCase() === code);
  if (matches.length !== 1) notFound();
  const unit = matches[0];

  const reference = unit.unitId || unit.id.split(":").at(-1) || unitId;
  const name = unit.projectName || unit.title.split(" · ")[0];
  const projectSlug = unit.projectSlug || slugifyProjectName(name);
  // Use only listing media supplied by the approved public inventory reader.
  // Do not substitute project imagery in the share preview without separate approval.
  const photo = status === "live" && unit.photoUrl && /^https:\/\//i.test(unit.photoUrl) ? unit.photoUrl : undefined;
  return {
    unit, reference, name, photo, projectSlug, status,
    path: "/property/" + encodeURIComponent(reference),
    photoLabel: "Listing photograph"
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { unit, name, path, photo } = await readProperty((await params).unitId);
  const title = [name, unit.assetType, propertyCategory(unit), unit.location].filter(Boolean).join(" · ") + " | The Leasing Company Pune";
  const description = [
    propertyCategory(unit),
    amountLabel(unit.priceInr, unit.transaction),
    unit.areaSqFt ? valueLabel(unit.areaSqFt) + (unit.carpetEstimated ? " estimated carpet" : " carpet") : "",
    unit.furnishingIsStandard ? "" : unit.furnishing
  ].filter(Boolean).join(" · ") + ". Request details or arrange a visit with TLC.";

  return {
    title, description,
    alternates: { canonical: path },
    openGraph: {
      title, description, type: "website", url: canonicalOrigin + path,
      images: photo ? [{ url: photo, alt: name }] : [{ url: canonicalOrigin + "/property-share-cover", width: 1200, height: 630, alt: "The Leasing Company Pune" }]
    },
    twitter: { card: "summary_large_image", title, description, images: [photo || canonicalOrigin + "/property-share-cover"] }
  };
}

export default async function PropertyDetail({ params, searchParams }: Props) {
  const { unit, reference, name, photo, photoLabel, projectSlug, path, status } = await readProperty((await params).unitId);
  const { ref } = await searchParams;
  const referral = await readBrokerReferral(ref);
  const enquiryParams = new URLSearchParams({ property: reference, visit: "1" });
  if (referral && ref) enquiryParams.set("ref", ref);

  const canonicalUrl = canonicalOrigin + path;
  const isLease = unit.transaction === "lease";
  const price = amountLabel(unit.priceInr, unit.transaction);
  const whatsapp = "https://wa.me/919766880099?text=";
  const visitDraft = whatsapp + encodeURIComponent(`Hi TLC, I’d like to arrange a site visit for ${name} in ${unit.location} (reference ${reference}).\nPreferred date and time: \n${canonicalUrl}`);
  const photosDraft = whatsapp + encodeURIComponent(`Hi TLC, please share available photos and floor plans for ${name} in ${unit.location} (reference ${reference}).\n${canonicalUrl}`);
  const share = "https://wa.me/?text=" + encodeURIComponent(`${name} · ${unit.location}\n${price}\n${canonicalUrl}`);
  const map = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([name, unit.location, "Pune"].filter(Boolean).join(", "));
  const specs = [
    { label: "Carpet area", value: valueLabel(unit.areaSqFt), note: unit.carpetEstimated ? "Estimated" : unit.carpetRatePerSqFt ? `₹${unit.carpetRatePerSqFt.toLocaleString("en-IN")} per sq.ft. carpet` : "" },
    { label: "Built-up area", value: valueLabel(unit.builtUpSqFt), note: unit.builtUpEstimated ? "Estimated" : "" },
    { label: "Fit-out", value: unit.furnishing || "On request" },
    { label: "Possession", value: unit.possessionIsStandard ? "To confirm" : unit.possessionStatus || "To confirm" },
    { label: "Parking", value: unit.parkingIsStandard ? "On request" : unit.carParking || "On request" }
  ];
  if (isLease) specs.push({ label: "Security deposit", value: unit.depositIsStandard ? "On request" : unit.securityDeposit || "On request" });
  if (unit.isPreLeased && unit.currentRentInr) specs.push({ label: "Current monthly rent", value: amountLabel(unit.currentRentInr, "lease") });
  if (unit.isPreLeased && unit.yieldPct) specs.push({ label: "Gross rental yield", value: unit.yieldPct.toFixed(2) + "%" });

  return <>
    <SiteHeader />
    <main className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/properties">Properties</Link>
          <span aria-hidden="true">/</span><span aria-current="page">{name}</span>
        </nav>
        <div className={styles.layout}>
          <article className={styles.details}>
            <header className={styles.heading}>
              <p className={styles.category}>{propertyCategory(unit)}</p>
              <h1>{name}</h1>
              <p className={styles.subtitle}>{[unit.assetType, unit.location, unit.zone].filter(Boolean).join(" · ")}</p>
              {status === "snapshot" && <p className={styles.notice}>Showing the last verified update. Confirm availability with TLC.</p>}
            </header>
            <dl className={styles.specs}>
              {specs.map(({ label, value, note }) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <dd className={styles.specNote}>{note}</dd>}</div>
              ))}
            </dl>
            {photo ? (
              <figure className={styles.photo}><img src={photo} alt={name + " · " + photoLabel} /><figcaption>{photoLabel}</figcaption></figure>
            ) : (
              <section className={styles.panel} aria-labelledby="property-media-title">
                <h2 id="property-media-title">Photos and floor plans</h2>
                <p>Ask TLC for available property photos, a floor plan or brochure.</p>
                <a className="btn btn-outline" href={photosDraft} target="_blank" rel="noopener noreferrer">Request photos on WhatsApp</a>
              </section>
            )}
            <section className={styles.panel} aria-labelledby="property-location-title">
              <h2 id="property-location-title">Location</h2>
              <p>{unit.location}, Pune</p>
              <div className={styles.links}>
                <a href={map} target="_blank" rel="noopener noreferrer">Search building on Google Maps</a>
                <Link href={"/projects/" + projectSlug}>Explore this building</Link>
              </div>
            </section>
          </article>
          <aside className={styles.summary} aria-label="Price and enquiry">
            <p className={styles.priceLabel}>{isLease ? "Monthly asking rent" : "Asking price"}</p>
            <p className={styles.price}>{price}</p>
            <p className={styles.reference}>Reference {reference}</p>
            <div className={styles.actions}>
              <a className="btn" href={visitDraft} target="_blank" rel="noopener noreferrer">Arrange a site visit</a>
              <PropertyEnquiryButton className="btn btn-outline" property={{ name, reference, location: unit.location, price, carpetArea: unit.areaSqFt, url: canonicalUrl, verifiedReferral: referral ? ref : undefined }} />
            </div>
            <div className={styles.links}>
              <Link href={"/enquire?" + enquiryParams.toString()}>Request a time online</Link>
              <a href={share} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
            </div>
            {referral && <p className={styles.reference}>Shared by {referral.brokerName}</p>}
            <BrokerShare unitCode={reference} verifiedReferral={referral ? ref : undefined} />
          </aside>
        </div>
      </div>
    </main>
    <SiteFooter />
    <div className={styles.mobileActions}>
      <a className="btn" href={visitDraft} target="_blank" rel="noopener noreferrer">Arrange a site visit</a>
    </div>
  </>;
}
