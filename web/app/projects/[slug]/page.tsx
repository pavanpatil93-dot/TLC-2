import { cache } from "react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import { readPublicProjects } from "../../../lib/approved-sheets";
import { amountLabel, valueLabel } from "../../../lib/property-display";
import { canonicalProjectSlug, resolvePublicProject, type PublicListing } from "../../../lib/public-inventory";
import { readLandingInventory } from "../../../lib/pune-landing-inventory";
import { publicPropertyPath } from "../../../lib/pune-landing-pages";
import styles from "./project-detail.module.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const readProject = cache(async (slug: string) => {
  const [inventory, projects] = await Promise.all([readLandingInventory(), readPublicProjects()]);
  const project = resolvePublicProject(slug, inventory.listings, projects);
  if (!project) {
    if (inventory.status === "unavailable") throw new Error("Public project data is temporarily unavailable");
    notFound();
  }
  return { ...project, inventoryStatus: inventory.status };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name, location, slug } = await readProject(canonicalProjectSlug((await params).slug));
  const place = location === "Pune" ? location : location + ", Pune";
  return {
    alternates: { canonical: "/projects/" + encodeURIComponent(slug) },
    title: `${name} · ${place} | The Leasing Company`,
    description: `Browse commercial units listed at ${name} in ${place}. Compare asking rent, carpet area and fit-out, or enquire with TLC about the building.`
  };
}

function UnitCard({ unit, projectName }: { unit: PublicListing; projectName: string }) {
  const path = publicPropertyPath(unit);
  const reference = unit.unitId || unit.id.split(":").at(-1);
  const quoteLabel = unit.transaction === "lease" ? "Monthly asking rent" : "Asking price";
  const message = encodeURIComponent(`Hi TLC, please share more details for ${projectName}, ${unit.location} (reference ${reference}).`);
  return (
    <article className={styles.unit}>
      <div className={styles.unitHeader}>
        <h4><Link href={path}>{unit.assetType || "Commercial unit"}</Link></h4>
        <span>Ref {reference}</span>
      </div>
      {(unit.furnishing || unit.floor && !unit.floorIsStandard) &&
        <p className={styles.unitNote}>{[unit.furnishing, !unit.floorIsStandard && unit.floor ? "Floor " + unit.floor : ""].filter(Boolean).join(" · ")}</p>}
      <dl className={styles.unitSpecs}>
        <div><dt>{quoteLabel}</dt><dd>{amountLabel(unit.priceInr, unit.transaction)}</dd></div>
        <div><dt>Carpet area</dt><dd>{valueLabel(unit.areaSqFt)}</dd></div>
      </dl>
      {unit.isPreLeased && unit.currentRentInr && <p className={styles.unitNote}>
        Current rent {amountLabel(unit.currentRentInr, "lease")}
        {unit.yieldPct ? ` · ${unit.yieldPct.toFixed(2)}% gross yield` : ""}
      </p>}
      <div className={styles.actions}>
        <Link className="btn" href={path}>View property</Link>
        <a className="btn btn-outline" href={"https://wa.me/919766880099?text=" + message} target="_blank" rel="noopener noreferrer">WhatsApp enquiry</a>
      </div>
    </article>
  );
}

export default async function ProjectDetailPage({ params }: Props) {
  const { slug } = await params;
  const canonical = canonicalProjectSlug(slug);
  if (canonical !== slug) permanentRedirect("/projects/" + canonical);

  const { name, location, units, spec, inventoryStatus } = await readProject(slug);
  const listings = units.filter(publicPropertyPath);
  const place = location === "Pune" ? location : location + ", Pune";
  const groups = [
    { id: "for-lease", title: "For lease", units: listings.filter(unit => unit.transaction === "lease") },
    { id: "for-sale", title: "Outright sale", units: listings.filter(unit => unit.transaction === "sale" && !unit.isPreLeased) },
    { id: "pre-leased", title: "Pre-leased investments", units: listings.filter(unit => unit.transaction === "sale" && unit.isPreLeased) }
  ].filter(group => group.units.length);
  const details = [
    { label: "Developer", value: spec?.developer },
    { label: "Building grade", value: spec?.buildingGrade },
    { label: "Configurations", value: spec?.configurations },
    { label: "Total floors", value: spec?.totalFloors },
    { label: "Typical floor plate", value: spec?.typicalFloorPlate },
    { label: "Parking ratio", value: spec?.parkingRatio },
    { label: "Completion status", value: spec?.completionStatus },
    { label: "MahaRERA number", value: spec?.reraNumber }
  ].filter(detail => detail.value);
  const enquiry = "https://wa.me/919766880099?text=" + encodeURIComponent(`Hi TLC, please share the latest availability and building details for ${name} in ${place}.`);
  const map = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + ", " + place);

  return <>
    <SiteHeader />
    <main className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/projects">Projects</Link>
          <span aria-hidden="true">/</span><span aria-current="page">{name}</span>
        </nav>
        <section className={styles.overview} aria-labelledby="project-title">
          <div>
            <h1 id="project-title">{name}</h1>
            <p className={styles.location}>{place}</p>
            {inventoryStatus !== "unavailable" && <p className={styles.count}>{listings.length} approved {listings.length === 1 ? "listing" : "listings"}</p>}
          </div>
          <div className={styles.projectActions}>
            <a className="btn" href={enquiry} target="_blank" rel="noopener noreferrer">Enquire about this building</a>
            <a className="btn btn-outline" href={map} target="_blank" rel="noopener noreferrer">View area on Google Maps</a>
          </div>
        </section>

        {spec?.photoUrl && <figure className={styles.photo}><img src={spec.photoUrl} alt={name} /><figcaption>Building photo</figcaption></figure>}

        <section className={styles.inventory} aria-labelledby="available-units">
          <h2 id="available-units">Available units</h2>
          {inventoryStatus === "snapshot" && <p className={styles.notice}>Showing the last verified update. Ask TLC to confirm current availability.</p>}
          {groups.length ? <>
            <nav className={styles.groupLinks} aria-label="Jump to listings">
              {groups.map(group => <a key={group.id} href={"#" + group.id}>{group.title} ({group.units.length})</a>)}
            </nav>
            {groups.map(group => (
              <section key={group.id} id={group.id} className={styles.unitGroup} aria-labelledby={group.id + "-title"}>
                <h3 id={group.id + "-title"}>{group.title}</h3>
                <div className={styles.grid}>{group.units.map(unit => <UnitCard key={unit.id} unit={unit} projectName={name} />)}</div>
              </section>
            ))}
          </> : <div className={styles.empty}>
            <p>{inventoryStatus === "unavailable" ? "The listing feed is temporarily unavailable. Ask TLC for current availability." : "There are currently no approved listings for this building. Ask TLC to check availability."}</p>
          </div>}
        </section>

        {(details.length > 0 || spec?.amenities) && <section className={styles.building} aria-labelledby="building-details">
          <h2 id="building-details">Building details</h2>
          {details.length > 0 && <dl className={styles.buildingSpecs}>
            {details.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>}
          {spec?.amenities && <><h3>Amenities</h3><p>{spec.amenities}</p></>}
        </section>}
      </div>
    </main>
    <SiteFooter />
  </>;
}
