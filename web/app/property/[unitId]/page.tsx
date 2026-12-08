import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import BrokerShare from "../../../components/broker-share";
import { readApprovedPublicListings } from "../../../lib/approved-sheets";
import { readBrokerReferral } from "../../../lib/server/broker-referral";
import { amountLabel, decodePropertyId, propertyCategory } from "../../../lib/property-display";
import { slugifyProjectName, type PublicListing } from "../../../lib/public-inventory";
import snapshot from "../../../lib/commercial-public-snapshot.json";
import PropertyPhoto from "./property-photo";
import styles from "./property-detail.module.css";

export const dynamic = "force-dynamic";

const siteOrigin = "https://www.theleasingcompany.in";
const whatsappNumber = "919766880099";

type PropertyRoute = {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ ref?: string }>;
};

async function readPropertyListings(): Promise<{ listings: PublicListing[]; buildingOrigin: string | null }> {
  try {
    return { listings: await readApprovedPublicListings(), buildingOrigin: "" };
  } catch (error) {
    if (process.env.TLC_MASTER_PUBLICATION_MODE === "registry") throw error;

    // Branch previews can read the published catalogue without access to the Master Sheet.
    if (process.env.VERCEL_ENV === "preview") {
      const published = await fetch(siteOrigin + "/api/public-properties", {
        signal: AbortSignal.timeout(4000),
      }).then(async (response) => response.ok
        ? await response.json() as { status?: string; listings?: PublicListing[] }
        : null
      ).catch(() => null);
      if (published?.status === "APPROVED_LISTINGS" && Array.isArray(published.listings)) {
        return { listings: published.listings, buildingOrigin: siteOrigin };
      }
    }

    if (Date.now() >= Date.parse(snapshot.expiresAt)) throw error;
    return { listings: snapshot.listings as PublicListing[], buildingOrigin: null };
  }
}

const propertyByCode = cache(async (key: string) => {
  const code = decodePropertyId(key).toLowerCase();
  const { listings, buildingOrigin } = await readPropertyListings();
  const unit = listings.find((listing) => listing.id.toLowerCase() === code) ??
    listings.find((listing) => listing.unitId?.toLowerCase() === code || listing.id.toLowerCase().endsWith(":" + code));
  return unit ? { unit, buildingOrigin } : null;
});

function unitCodeFor(unit: PublicListing) {
  return unit.unitId || unit.id.split(":").at(-1) || unit.id;
}

function areaLabel(value: number | null | undefined, estimated?: boolean) {
  if (!value || value <= 0) return "On request";
  return (estimated ? "Approx. " : "") + value.toLocaleString("en-IN") + " sq.ft.";
}

export async function generateMetadata({ params }: Pick<PropertyRoute, "params">): Promise<Metadata> {
  const { unitId } = await params;
  const listing = await propertyByCode(unitId);
  if (!listing) return { title: "Property details | The Leasing Company" };
  const { unit } = listing;

  const project = unit.projectName || unit.title;
  const url = siteOrigin + "/property/" + encodeURIComponent(unitCodeFor(unit));
  const title = project + " | " + (unit.assetType || "Property") + " · " + unit.location;
  const description = [
    propertyCategory(unit),
    "Carpet area " + areaLabel(unit.areaSqFt, unit.carpetEstimated || unit.areaIsStandard),
    unit.priceIsStandard ? "Price on request" : amountLabel(unit.priceInr, unit.transaction),
  ].join(" · ");

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      type: "website",
      url,
      images: unit.photoUrl
        ? [{ url: unit.photoUrl }]
        : [{ url: siteOrigin + "/property-share-cover", width: 1200, height: 630 }],
    },
  };
}

export default async function PropertyDetailPage({ params, searchParams }: PropertyRoute) {
  const { unitId } = await params;
  const listing = await propertyByCode(unitId);
  if (!listing) notFound();
  const { unit, buildingOrigin } = listing;

  const project = unit.projectName || unit.title;
  const unitCode = unitCodeFor(unit);
  const location = [unit.location, "Pune"].filter(Boolean).join(", ");
  const projectSlug = unit.projectSlug || slugifyProjectName(project);
  const hasBuildingPage = buildingOrigin !== null && Boolean(projectSlug);
  const buildingUrl = hasBuildingPage
    ? buildingOrigin + "/projects/" + encodeURIComponent(projectSlug)
    : "/properties?search=" + encodeURIComponent(project);
  const asset = unit.assetType || "Property";
  const lease = unit.transaction === "lease";
  const asking = unit.priceIsStandard ? null : unit.priceInr;
  const carpet = areaLabel(unit.areaSqFt, unit.carpetEstimated || unit.areaIsStandard);
  const builtUp = areaLabel(unit.builtUpSqFt, unit.builtUpEstimated);
  const shareUrl = siteOrigin + "/property/" + encodeURIComponent(unitCode);
  const { ref } = await searchParams;
  const referral = await readBrokerReferral(ref);
  const visitParams = new URLSearchParams({ property: unitCode, visit: "1" });
  if (referral && ref) visitParams.set("ref", ref);

  const visitFormReady = Boolean(
    process.env.NEXT_PUBLIC_TLC_TURNSTILE_SITE_KEY &&
    process.env.TLC_TURNSTILE_SECRET &&
    process.env.TLC_PUBLIC_HOSTNAME &&
    process.env.TLC_DATABASE_URL
  );
  const summary = [
    "Property code: " + unitCode,
    "Property: " + project,
    "Locality: " + location,
    "Configuration: " + [asset, unit.furnishingIsStandard ? "" : unit.furnishing].filter(Boolean).join(" · "),
    "Carpet area: " + carpet,
    (lease ? "Monthly rent: " : "Asking price: ") + amountLabel(asking, unit.transaction),
    shareUrl,
  ].join("\n");
  const requestSummary = referral ? summary + "\nShared by: " + referral.brokerName : summary;
  const visitUrl = visitFormReady
    ? "/enquire?" + visitParams.toString()
    : "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(
      "Hi TLC, I’d like to request a site visit.\n\n" + requestSummary +
      "\n\nMy preferred date and time: "
    );
  const enquiryUrl = "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(
    "Hi TLC, please share details and availability for this property.\n\n" + requestSummary
  );
  const photosUrl = "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(
    "Hi TLC, please share the current property photos and a walkthrough video if available.\n\n" + requestSummary
  );
  const sendPropertyUrl = "https://wa.me/?text=" + encodeURIComponent(
    project + " · " + propertyCategory(unit) + "\n" + summary
  );
  const mapsUrl = "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(project + ", " + location);
  const carpetRate = unit.areaIsStandard || unit.carpetEstimated || !asking ? null : unit.carpetRatePerSqFt;
  const terms = [
    { label: "Fit-out", value: unit.furnishingIsStandard ? "Confirm with TLC" : unit.furnishing },
    { label: "Floor", value: unit.floorIsStandard ? "Confirm with TLC" : unit.floor },
    { label: "Possession", value: unit.possessionIsStandard ? "Confirm with TLC" : unit.possessionStatus },
    { label: "Car parking", value: unit.parkingIsStandard ? "Confirm with TLC" : unit.carParking },
    ...(lease ? [{ label: "Security deposit", value: unit.depositIsStandard ? "Confirm with TLC" : unit.securityDeposit }] : []),
    ...(unit.isPreLeased ? [
      { label: "Monthly rental income", value: unit.currentRentInr ? amountLabel(unit.currentRentInr, "lease") : undefined },
      { label: "Gross rental yield", value: unit.yieldPct ? unit.yieldPct.toFixed(2) + "%" : undefined },
    ] : []),
    ...(unit.isUnderConstruction ? [
      { label: "Construction stage", value: unit.constructionStatus },
      { label: "Expected possession", value: unit.targetPossessionDate },
    ] : []),
  ].filter(({ value }) => Boolean(value));

  return (
    <div className={styles.page}>
      <SiteHeader />
      <main className={styles.wrap}>
        <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
          <Link href="/properties">Properties</Link>
          <span aria-hidden="true">/</span>
          {unit.location && (
            <>
              <Link href={"/properties?search=" + encodeURIComponent(unit.location)}>{unit.location}</Link>
              <span aria-hidden="true">/</span>
            </>
          )}
          <span aria-current="page">{project}</span>
        </nav>

        <header className={styles.intro}>
          <div className={styles.tags}>
            <span className={styles.transaction}>{propertyCategory(unit)}</span>
            <span className={styles.verified}>Verified by TLC</span>
          </div>
          <h1>{project}</h1>
          <p className={styles.subtitle}>{asset} <span aria-hidden="true">·</span> {location}</p>
          {referral && <p className={styles.referral}>Shared by {referral.brokerName}</p>}
        </header>

        <div className={styles.layout}>
          <aside className={styles.summary} aria-label="Price, area and enquiries">
            <div className={styles.summaryTop}>
              <div>
                <p className={styles.priceLabel}>{lease ? "Asking monthly rent" : "Asking price"}</p>
                <strong className={styles.price}>{amountLabel(asking, unit.transaction).replace("/month", "")}</strong>
              </div>
              <span className={styles.code}>{unitCode}</span>
            </div>
            {carpetRate ? (
              <p className={styles.rate}>
                ₹{carpetRate.toLocaleString("en-IN")}/sq.ft. carpet{lease ? " per month" : ""}
              </p>
            ) : null}

            <dl className={styles.areas}>
              <div><dt>Carpet area</dt><dd>{carpet}</dd></div>
              <div><dt>Built-up area</dt><dd>{builtUp}</dd></div>
            </dl>

            <div className={styles.actions}>
              <div className={styles.visitAction}>
                <a
                  className={styles.primaryButton}
                  href={visitUrl}
                  target={visitFormReady ? undefined : "_blank"}
                  rel={visitFormReady ? undefined : "noopener noreferrer"}
                >
                  Schedule a Visit
                </a>
              </div>
              <a className={styles.enquiryButton} href={enquiryUrl} target="_blank" rel="noopener noreferrer">
                Enquire on WhatsApp
              </a>
              <p>Suggest a time. TLC will confirm your visit.</p>
            </div>

            <div className={styles.shareActions}>
              <a className={styles.textLink} href={sendPropertyUrl} target="_blank" rel="noopener noreferrer">Share Property</a>
              <BrokerShare unitCode={unitCode} verifiedReferral={referral ? ref : undefined} />
            </div>
          </aside>

          <section className={styles.media} aria-label="Property photos">
            <PropertyPhoto photoUrl={unit.photoUrl} project={project} photosRequestUrl={photosUrl} />
          </section>

          <div className={styles.details}>
            {(terms.length > 0 || unit.description) && (
              <section className={styles.panel} aria-labelledby="details-title">
                <h2 id="details-title">Property details</h2>
                {terms.length > 0 && (
                  <dl className={styles.terms}>
                    {terms.map(({ label, value }) => (
                      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>
                )}
                {unit.description && <p className={styles.description}>{unit.description}</p>}
              </section>
            )}

            <section className={styles.panel} aria-labelledby="location-title">
              <h2 id="location-title">Building and location</h2>
              <p className={styles.address}>{project}, {location}</p>
              <div className={styles.locationLinks}>
                <a className={styles.textLink} href={mapsUrl} target="_blank" rel="noopener noreferrer">View building on Google Maps</a>
                {unit.type !== "residential" && (
                  <Link className={styles.textLink} href={buildingUrl}>
                    {hasBuildingPage ? "Explore the building" : "Browse listings in this building"}
                  </Link>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
