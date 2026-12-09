"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { officeLandings } from "../lib/pune-landing-pages";
import styles from "./tlc-homepage.module.css";

const transactions = [
  { value: "commercial-lease", label: "Lease" },
  { value: "commercial-sale", label: "Outright Sale" },
  { value: "pre-leased", label: "Pre-Leased" },
] as const;

export type InventorySearch = {
  category?: (typeof transactions)[number]["value"] | "all";
  query?: string;
  assets?: string[];
};

const localities = [
  { label: "Kharadi" },
  { label: "Viman Nagar" },
  { label: "Kalyani Nagar" },
  { label: "Koregaon Park" },
  { label: "Koregaon Park NX" },
  { label: "Magarpatta City", query: "Magarpatta" },
  { label: "Mundhwa" },
  { label: "Hadapsar" },
  { label: "Amanora Park Town", query: "Amanora" },
  { label: "Wadgaon Sheri", query: "Sheri" },
  { label: "Manjari" },
  { label: "Keshav Nagar", query: "Keshav" },
];

type IntroProps = {
  assetTypes: string[];
  onBrowse: (filters: InventorySearch) => void;
};

export function HomepageIntro({ assetTypes, onBrowse }: IntroProps) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const category = transactions.find((item) => item.value === fields.get("transaction"))?.value;
    const asset = String(fields.get("asset") || "");
    onBrowse({
      category,
      query: String(fields.get("query") || "").trim(),
      assets: asset ? [asset] : [],
    });
  }

  return (
    <section className={styles.hero} aria-labelledby="homepage-title">
        <img
          className={styles.heroPhoto}
          src="/homepage/pune-business-district.webp"
          width={1536}
          height={1024}
          alt=""
          fetchPriority="high"
        />
        <div className={styles.wrap + " " + styles.heroInner}>
          <h1 id="homepage-title">Commercial property leasing <em>in Pune</em></h1>
          <p className={styles.heroDescription}>Compare verified offices, retail spaces and pre-leased investments. 14+ years of commercial real estate expertise.</p>

          <form className={styles.searchPanel} onSubmit={search} aria-label="Search commercial properties">
            <fieldset className={styles.dealOptions}>
              <legend className={styles.visuallyHidden}>Transaction type</legend>
              <label className={styles.dealOption}>
                <input type="radio" name="transaction" value="all" defaultChecked />
                <span>All</span>
              </label>
              {transactions.map(({ value, label }) => (
                <label key={value} className={styles.dealOption}>
                  <input type="radio" name="transaction" value={value} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <div className={styles.searchFields}>
              <label className={styles.searchField}>
                <span>Locality or building</span>
                <input name="query" type="search" maxLength={100} placeholder="Try Kharadi or a project name" />
              </label>
              <label className={styles.searchField + " " + styles.selectField}>
                <span>Property type</span>
                <select name="asset">
                  <option value="">All commercial</option>
                  {assetTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <button className={styles.button} type="submit" aria-controls="inventory-results">
                <span className={styles.searchIcon} aria-hidden="true" />
                Search Properties
              </button>
            </div>
          </form>
        </div>
    </section>
  );
}

export function HomepageExplore({ assetTypes, onBrowse, whatsAppNumber }: IntroProps & { whatsAppNumber: string }) {
  const offices = assetTypes.filter((type) => /\boffices?\b/i.test(type));
  const retail = assetTypes.filter((type) => /\b(?:shops?|showrooms?|retail)\b/i.test(type));
  const categories = [
    { title: "Offices", summary: "Workspaces for lease and sale", photo: styles.officePhoto,
      filters: { assets: offices.length ? offices : ["Office", "Office Space"] } },
    { title: "Shops & Showrooms", summary: "Retail space for your business", photo: styles.retailPhoto,
      filters: { assets: retail.length ? retail : ["Shop", "Showroom", "Retail"] } },
    { title: "Pre-Leased Investments", summary: "Properties with tenants in place", photo: styles.investmentPhoto,
      filters: { category: "pre-leased" } },
  ] satisfies Array<{ title: string; summary: string; photo: string; filters: InventorySearch }>;

  const homesMessage = "Hi TLC, I am looking for a home in Pune. Please share available options.";

  return (
    <>
      <section className={styles.wrap + " " + styles.categories} aria-labelledby="property-types-title">
        <div className={styles.sectionHeading}>
          <h2 id="property-types-title">Offices, retail shops and showrooms for lease in Pune</h2>
          <button className={styles.textLink} type="button" onClick={() => onBrowse({})}>View commercial listings</button>
        </div>
        <div className={styles.categoryGrid}>
          {categories.map(({ title, summary, photo, filters }) => (
            <button key={title} type="button" className={styles.category} onClick={() => onBrowse(filters)}>
              <span className={styles.categoryPhoto + " " + photo} aria-hidden="true" />
              <span className={styles.categoryCopy}><strong>{title}</strong><span>{summary}</span></span>
            </button>
          ))}
          <a className={styles.category} href={whatsAppLink(whatsAppNumber, homesMessage)} target="_blank" rel="noopener noreferrer">
            <span className={styles.categoryPhoto + " " + styles.homePhoto} aria-hidden="true" />
            <span className={styles.categoryCopy}><strong>Homes</strong><span>Enquire about apartments and villas</span></span>
          </a>
        </div>
      </section>

      <section className={styles.localities} id="localities" aria-labelledby="localities-title">
        <div className={styles.wrap + " " + styles.localitiesInner}>
          <div>
            <h2 id="localities-title">Office space for rent across Pune</h2>
            <p>Compare offices by locality, or explore <Link className={styles.textLink} href="/retail-shops-showrooms-pune">shops and showrooms</Link> and <Link className={styles.textLink} href="/coworking-spaces-pune">managed offices and co-working in Pune</Link>.</p>
          </div>
          <nav className={styles.localityLinks} aria-label="Commercial property by locality">
            {officeLandings.map(({ slug, label }) => (
              <Link key={slug} href={"/" + slug}>
                {slug === "commercial-office-kharadi" ? "Commercial property leasing in Kharadi" :
                  slug === "commercial-office-viman-nagar" ? "Office space for rent in Viman Nagar" : label}
              </Link>
            ))}
            <Link href="/coworking-spaces-viman-nagar">Co-working in Viman Nagar</Link>
            {localities.filter(({ label, query }) => !officeLandings.some(page => page.label === (query || label))).map(({ label, query }) => (
              <button key={label} type="button" onClick={() => onBrowse({ query: query || label })}>{label}</button>
            ))}
          </nav>
        </div>
      </section>
    </>
  );
}

function whatsAppLink(number: string, message: string) {
  return "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
}

export function HomepageGuide({
  whatsAppNumber,
  onlineListingAvailable,
}: {
  whatsAppNumber: string;
  onlineListingAvailable: boolean;
}) {
  const listingDetails = "\nProperty type: \nLocality / building: \nCarpet area: \nAsking rent or price: ";
  const ownerMessage = "Hi TLC, I am a property owner and would like to list my property." + listingDetails;
  const brokerMessage = "Hi TLC, I am a broker and would like to submit a property for review." + listingDetails;
  const projectMessage = "Hi TLC, I am looking for a residential project in Pune. Please share available options.";

  return (
    <>
      <section className={styles.wrap + " " + styles.projects} id="new-projects" aria-labelledby="new-projects-title">
        <div className={styles.sectionHeading}>
          <h2 id="new-projects-title">Explore new projects</h2>
        </div>
        <div className={styles.projectGrid}>
          <Link className={styles.project} href="/projects">
            <strong>Commercial Projects</strong>
            <span>Browse office and retail developments</span>
            <span className={styles.projectAction}>Browse projects</span>
          </Link>
          <a className={styles.project} href={whatsAppLink(whatsAppNumber, projectMessage)} target="_blank" rel="noopener noreferrer">
            <strong>Residential Projects</strong>
            <span>Ask about upcoming and ready-to-move homes</span>
            <span className={styles.projectAction}>Enquire on WhatsApp</span>
          </a>
        </div>
      </section>

      <section className={styles.wrap + " " + styles.listSection} id="list-property" aria-labelledby="list-property-title">
        <div className={styles.listPanel}>
          <div>
            <h2 id="list-property-title">Have a property to list?</h2>
            <p>Send the property type, location, carpet area and asking price or rent. The TLC team will review the details.</p>
          </div>
          <div className={styles.listActions}>
            <a className={styles.button + " " + styles.ownerButton} href={whatsAppLink(whatsAppNumber, ownerMessage)} target="_blank" rel="noopener noreferrer">
              I’m a Property Owner
            </a>
            <a className={styles.button + " " + styles.brokerButton} href={whatsAppLink(whatsAppNumber, brokerMessage)} target="_blank" rel="noopener noreferrer">
              I’m a Broker
            </a>
            <p>Both options open WhatsApp.</p>
            {onlineListingAvailable && <Link className={styles.onlineForm} href="/post-property">Use the online listing form</Link>}
          </div>
        </div>
      </section>
    </>
  );
}
