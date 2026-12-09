import type { Metadata } from "next";
import Homepage from "./homepage";
import { canonicalOrigin, homepageDescription, homepageTitle } from "../lib/site-seo";

export const metadata: Metadata = {
  title: homepageTitle,
  description: homepageDescription,
  alternates: { canonical: "/" }
};

const business = {
  "@context": "https://schema.org",
  "@type": ["LocalBusiness", "RealEstateAgent"],
  "@id": canonicalOrigin + "/#the-leasing-company",
  name: "The Leasing Company",
  url: canonicalOrigin + "/",
  telephone: "+91-9766880099",
  description: homepageDescription,
  address: {
    "@type": "PostalAddress",
    streetAddress: "Unit 309, Gera's Imperium Alpha, Grant Road, Kharadi",
    addressLocality: "Pune",
    addressRegion: "Maharashtra",
    addressCountry: "IN"
  },
  areaServed: [
    { "@type": "Place", name: "East Pune" },
    { "@type": "City", name: "Pimpri-Chinchwad" }
  ]
};

export default function Page() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(business).replace(/</g, "\\u003c") }} />
    <Homepage />
  </>;
}
