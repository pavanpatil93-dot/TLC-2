import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import { amountLabel, valueLabel } from "../../lib/property-display";
import { matchesPuneLanding, publicPropertyPath, puneLandings } from "../../lib/pune-landing-pages";
import { readLandingInventory } from "../../lib/pune-landing-inventory";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ landing: string }> };

async function findLanding(params: Props["params"]) {
  const { landing } = await params;
  return puneLandings.find(page => page.slug === landing);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await findLanding(params);
  if (!page) notFound();
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: "/" + page.slug }
  };
}

export default async function Landing({ params }: Props) {
  const page = await findLanding(params);
  if (!page) notFound();

  const { listings, status } = await readLandingInventory();
  const matches = listings.filter(listing => matchesPuneLanding(listing, page));
  const browseMessage = encodeURIComponent("Hi TLC, I’m looking for " + page.heading.toLowerCase() + ". Please share suitable options.");
  const related = puneLandings.filter(link => link.slug !== page.slug);

  return <>
    <SiteHeader />
    <main>
      <section className="directory-intro">
        <div className="container">
          <p className="breadcrumbs"><Link href="/">Home</Link> / {page.heading}</p>
          <h1 className="page-title">{page.heading}</h1>
          <p className="section-lede">{page.description}</p>
        </div>
      </section>
      <section className="container pune-landing" aria-labelledby="pune-listings">
        <h2 id="pune-listings">Available listings</h2>
        {status === "snapshot" && <p className="section-lede">Showing the last verified inventory update. Ask TLC to confirm availability.</p>}
        {status === "unavailable" && <p className="section-lede">Inventory is temporarily unavailable. Ask TLC for the latest availability.</p>}
        {status !== "unavailable" && !matches.length && <p className="section-lede">There are currently no matching approved listings. Ask TLC for a shortlist for your requirements.</p>}
        {matches.length > 0 && <div className="results-grid pune-landing-grid">
          {matches.map(listing => (
            <article className="details-panel" key={listing.id}>
              <h3><Link href={publicPropertyPath(listing)}>{listing.projectName || listing.title}</Link></h3>
              <p className="section-lede">{[listing.location, listing.assetType, listing.furnishing].filter(Boolean).join(" · ")}</p>
              <div className="property-specs">
                <div><small>Monthly asking rent</small><strong>{amountLabel(listing.priceInr, listing.transaction)}</strong></div>
                <div><small>Carpet area</small><strong>{valueLabel(listing.areaSqFt)}</strong></div>
              </div>
              <Link className="link-more" href={publicPropertyPath(listing)}>View property <span aria-label="reference">· {listing.unitId || listing.id.split(":").at(-1)}</span></Link>
            </article>
          ))}
        </div>}
        <div className="details-panel pune-landing-advice">
          <h2>What to check before you shortlist</h2>
          <p className="section-lede">{page.advice}</p>
          <a className="btn" href={"https://wa.me/919766880099?text=" + browseMessage} target="_blank" rel="noopener noreferrer">Ask TLC on WhatsApp</a>
        </div>
        <nav aria-labelledby="pune-related">
          <h2 id="pune-related">Explore more commercial spaces</h2>
          <div className="pune-locality-links">
            {related.map(link => <Link key={link.slug} href={"/" + link.slug}>{link.label}</Link>)}
          </div>
        </nav>
      </section>
    </main>
    <SiteFooter />
  </>;
}
