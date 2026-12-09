"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import styles from "./tlc-homepage.module.css";

export const leaseCategory = "commercial-lease";

export const inventoryBudgetOptions = {
  lease: [
    { value: "rent-under-1l", label: "Under ₹1 L / month" },
    { value: "rent-1l-3l", label: "₹1 L–₹3 L / month" },
    { value: "rent-above-3l", label: "Above ₹3 L / month" }
  ],
  sale: [
    { value: "buy-under-1cr", label: "Under ₹1 Cr" },
    { value: "buy-1cr-3cr", label: "₹1 Cr–₹3 Cr" },
    { value: "buy-above-3cr", label: "Above ₹3 Cr" }
  ]
};

export const inventoryAreaOptions = [
  { value: "under-1000", label: "Under 1,000 sq.ft." },
  { value: "1000-2500", label: "1,000–2,500 sq.ft." },
  { value: "above-2500", label: "Above 2,500 sq.ft." }
];

export type InventorySearch = {
  category?: "commercial-lease" | "commercial-sale" | "commercial-buy" | "pre-leased" | "all";
  query?: string;
  assets?: string[];
  budget?: string;
  area?: string;
};

const localities = ["Kharadi", "Viman Nagar", "Mundhwa", "Hadapsar", "Baner", "PCMC"];

type IntroProps = {
  assetTypes: string[];
  deal: "lease" | "sale";
  onDealChange: (deal: IntroProps["deal"]) => void;
  onBrowse: (filters: InventorySearch) => void;
};

export function HomepageIntro({ assetTypes, deal, onDealChange, onBrowse }: IntroProps) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const asset = String(fields.get("asset") || "");
    onBrowse({
      category: deal === "lease" ? leaseCategory : "commercial-buy",
      query: String(fields.get("query") || "").trim(),
      assets: asset ? [asset] : [],
      budget: String(fields.get("budget") || "all"),
      area: String(fields.get("area") || "all")
    });
  }

  return (
    <section className={styles.hero} aria-labelledby="homepage-title">
      <div className={styles.wrap}>
        <div className={styles.heroIntro}>
          <h1 id="homepage-title">Find commercial space for lease in Pune</h1>
          <img
            className={styles.heroPhoto}
            src="/homepage/pune-business-district.webp"
            width={1536}
            height={1024}
            alt=""
            fetchPriority="high"
          />
        </div>

        <form className={styles.searchPanel} onSubmit={search} aria-label="Search commercial properties">
          <fieldset className={styles.dealOptions}>
            <legend className={styles.visuallyHidden}>Transaction type</legend>
            <label className={styles.dealOption}>
              <input type="radio" name="transaction" value="lease" checked={deal === "lease"} onChange={() => onDealChange("lease")} />
              <span>For Lease</span>
            </label>
            <label className={styles.dealOption}>
              <input type="radio" name="transaction" value="sale" checked={deal === "sale"} onChange={() => onDealChange("sale")} />
              <span>For Sale</span>
            </label>
          </fieldset>
          <div className={styles.searchFields}>
            <label className={styles.searchField}>
              <span>Locality or building</span>
              <input name="query" type="search" maxLength={100} placeholder="e.g. Kharadi" />
            </label>
            <label className={styles.searchField}>
              <span>Property type</span>
              <select name="asset">
                <option value="">Any type</option>
                {assetTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className={styles.searchField}>
              <span>{deal === "lease" ? "Monthly budget" : "Asking price"}</span>
              <select key={deal} name="budget">
                <option value="all">Any budget</option>
                {inventoryBudgetOptions[deal].map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className={styles.searchField}>
              <span>Carpet area</span>
              <select name="area">
                <option value="all">Any area</option>
                {inventoryAreaOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <button className={styles.button} type="submit" aria-controls="inventory-results">Search spaces</button>
          </div>
        </form>

        <nav className={styles.localities} id="localities" aria-label="Find commercial leases by locality">
          <span>Lease by locality</span>
          {localities.map((locality) => (
            <button key={locality} type="button" onClick={() => onBrowse({ category: leaseCategory, query: locality })}>
              {locality}
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}

export function HomepageBuying({ onBrowse }: Pick<IntroProps, "onBrowse">) {
  return (
    <section className={styles.wrap + " " + styles.buying} id="new-projects" aria-labelledby="buying-title">
      <h2 id="buying-title">Buy commercial property</h2>
      <div className={styles.buyingGrid}>
        <button className={styles.buyingLink} type="button" onClick={() => onBrowse({ category: "commercial-sale" })}>
          <strong>Outright &amp; Resale</strong><span>Browse commercial units for purchase</span>
        </button>
        <button className={styles.buyingLink} type="button" onClick={() => onBrowse({ category: "pre-leased" })}>
          <strong>Pre-Leased</strong><span>Explore units with a tenant in place</span>
        </button>
        <Link className={styles.buyingLink} href="/properties?type=resale&amp;deal=underconstruction">
          <strong>Under Construction</strong><span>Browse commercial units under development</span>
        </Link>
      </div>
      <Link className={styles.projectLink} href="/projects">Browse commercial buildings and projects</Link>
    </section>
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
  const ownerMessage = "Hi TLC, I am a property owner and would like to list my commercial property." + listingDetails;
  const brokerMessage = "Hi TLC, I am a broker and would like to submit a commercial property for review." + listingDetails;

  return (
    <section className={styles.wrap + " " + styles.listSection} id="list-property" aria-labelledby="list-property-title">
      <div className={styles.listPanel}>
        <div>
          <h2 id="list-property-title">List your commercial property</h2>
          <p>Send the property type, location, carpet area and asking rent or price for TLC review.</p>
        </div>
        <div className={styles.listActions}>
          <a className={styles.ownerButton} href={whatsAppLink(whatsAppNumber, ownerMessage)} target="_blank" rel="noopener noreferrer">
            Owner on WhatsApp
          </a>
          <a className={styles.brokerButton} href={whatsAppLink(whatsAppNumber, brokerMessage)} target="_blank" rel="noopener noreferrer">
            Broker on WhatsApp
          </a>
          {onlineListingAvailable && <Link className={styles.onlineForm} href="/post-property">Use the online listing form</Link>}
        </div>
      </div>
    </section>
  );
}
