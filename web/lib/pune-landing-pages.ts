import type { PublicListing } from "./public-inventory";

type Market = {
  slug: string;
  name: string;
  aliases?: string[];
  description: string;
  advice: string;
};

const markets: Market[] = [
  {
    slug: "pune", name: "Pune",
    description: "Compare verified office rentals across Pune by monthly rent, carpet area and fit-out. Browse East Pune, West Pune and PCMC offices with The Leasing Company.",
    advice: "Set a total occupancy budget before comparing neighbourhoods. Add maintenance, parking and applicable taxes to the rent, then compare the usable carpet area."
  },
  {
    slug: "kharadi", name: "Kharadi",
    description: "Browse verified offices for rent in Kharadi, Pune. Compare furnished and bare-shell options by carpet area, monthly rent, parking and fit-out.",
    advice: "For a furnished office, check which workstations, cabins and meeting rooms come with the lease. For bare shell, compare the fit-out period and budget before settling on a rent."
  },
  {
    slug: "viman-nagar", name: "Viman Nagar",
    description: "Search verified office spaces for rent in Viman Nagar, Pune. Compare carpet area, fitted layouts, visitor access and monthly asking rent.",
    advice: "For a client-facing office, check visitor parking, reception access and meeting rooms during a weekday site visit. Ask whether building access changes outside business hours."
  },
  {
    slug: "wagholi", name: "Wagholi",
    description: "Check verified office availability in Wagholi, Pune. Compare carpet area, approach roads and total occupancy costs before arranging a visit.",
    advice: "Test the commute from the routes your team actually uses. For a new fit-out, confirm power load, broadband options and the building's handover timeline."
  },
  {
    slug: "hadapsar", name: "Hadapsar",
    description: "Browse office rentals in Hadapsar, Pune. Compare floor area, fit-out and lease costs, with separate search options for Magarpatta.",
    advice: "Shortlist by the exact building and entrance. Compare office parks and standalone buildings on staff access, parking and after-hours HVAC charges."
  },
  {
    slug: "magarpatta", name: "Magarpatta",
    description: "Explore verified office space for rent in Magarpatta, Pune. Compare office fit-out, campus access, parking and asking rent.",
    advice: "For space in a campus, confirm how visitor passes, deliveries and parking allocations work. Verify which power backup and building services are included in the quote."
  },
  {
    slug: "mundhwa", name: "Mundhwa",
    description: "See verified office leasing options in Mundhwa, Pune. Check carpet area, fit-out, parking and asking rent for each available space.",
    advice: "When comparing a fitted space with a newer bare-shell unit, check handover readiness, the rent-free fit-out period and when maintenance charges start."
  },
  {
    slug: "kalyani-nagar", name: "Kalyani Nagar",
    description: "Check office space availability in Kalyani Nagar, Pune. Compare compact offices and larger floor layouts by rent, furnishing and access.",
    advice: "Compare usable layout before deciding on size, particularly if you need a reception and separate meeting room. Confirm visitor access, parking and signage rights where relevant."
  },
  {
    slug: "koregaon-park", name: "Koregaon Park",
    description: "Find office rental information for Koregaon Park, Pune. Check approved availability and compare building access, parking and lease terms.",
    advice: "Ask for the exact property address and distinguish Koregaon Park from Koregaon Park Annexe when mapping your team and client routes. Confirm permitted office use before shortlisting."
  },
  {
    slug: "baner", name: "Baner",
    description: "Browse available office rentals in Baner, Pune. Compare standalone offices by carpet area, monthly rent, fit-out and parking.",
    advice: "Compare team travel from both Baner and Balewadi before picking a building. For a growing team, check whether the layout allows extra desks and what additional parking costs."
  },
  {
    slug: "hinjewadi", name: "Hinjewadi", aliases: ["hinjawadi", "hinjewadi", "hinjawdi"],
    description: "Check verified office space for rent in Hinjewadi, Pune. Compare fit-out, monthly rent and access by the actual building and phase.",
    advice: "Use the exact phase and office entrance when checking travel times. Confirm whether visitor access, deliveries and building operation hours suit your team's schedule."
  }
];

type ListingKind = "office" | "retail" | "coworking";

export type PuneLanding = {
  slug: string;
  label: string;
  heading: string;
  title: string;
  description: string;
  advice: string;
  kind: ListingKind;
  market: Market;
};

const pune = markets[0];
const vimanNagar = markets[2];

export const officeLandings: PuneLanding[] = markets.map(market => {
  const heading = "Office space for rent in " + market.name + (market.slug === "pune" ? "" : ", Pune");
  return {
    slug: "commercial-office-" + market.slug,
    label: market.name,
    heading,
    title: heading + " | The Leasing Company",
    description: market.description,
    advice: market.advice,
    kind: "office",
    market
  };
});

export const puneLandings: PuneLanding[] = [
  ...officeLandings,
  {
    slug: "retail-shops-showrooms-pune", label: "Shops & showrooms",
    heading: "Retail shops and showrooms for lease in Pune",
    title: "Retail Shops & Showrooms for Lease in Pune | The Leasing Company",
    description: "Browse verified shops and showrooms for rent across Pune. Compare carpet area, frontage, asking rent and building access for your retail business.",
    advice: "Compare visible frontage, signage rights and customer parking. For restaurants or service businesses, confirm power, water, ventilation and permitted use before negotiating.",
    kind: "retail", market: pune
  },
  {
    slug: "coworking-spaces-pune", label: "Managed offices & co-working",
    heading: "Managed offices and co-working in Pune",
    title: "Managed Office & Co-Working Space in Pune | The Leasing Company",
    description: "Find verified managed offices and co-working spaces in Pune. Compare workspace quotes and ask about private cabins, included services and flexible terms.",
    advice: "Ask whether the quote is per seat or for an entire suite. Compare meeting room credits, internet, access hours and minimum commitments before comparing prices.",
    kind: "coworking", market: pune
  },
  {
    slug: "coworking-spaces-viman-nagar", label: "Co-working in Viman Nagar",
    heading: "Co-working spaces and managed offices in Viman Nagar",
    title: "Co-Working & Managed Offices in Viman Nagar, Pune | The Leasing Company",
    description: "Check for verified co-working and managed office options in Viman Nagar, Pune. Ask about private cabins, meeting rooms and terms for your team size.",
    advice: "Give TLC your seat count, move-in date and private cabin needs. For teams that host clients, verify meeting-room access and whether visitor reception is staffed when you need it.",
    kind: "coworking", market: vimanNagar
  }
];

export function publicPropertyPath(listing: PublicListing) {
  const code = listing.unitId || listing.id.split(":").at(-1);
  return code && /^[a-z0-9_-]{1,64}$/i.test(code) ? "/property/" + encodeURIComponent(code) : "";
}

export function matchesPuneLanding(listing: PublicListing, landing: PuneLanding) {
  if (listing.type !== "lease" || listing.transaction !== "lease" || listing.isUnderConstruction || !publicPropertyPath(listing)) return false;

  const locality = listing.location.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const market = landing.market;
  const aliases = market.aliases ?? [market.name.toLowerCase()];
  if (market.slug !== "pune" && !aliases.some(alias => (" " + locality + " ").includes(" " + alias + " "))) return false;

  const assetType = listing.assetType ?? "";
  const managed = /\b(co[ -]?working|managed offices?)\b/i.test(assetType);
  if (landing.kind === "coworking") return managed;
  if (landing.kind === "retail") return /\b(shops?|showrooms?|retail)\b/i.test(assetType);
  return !managed && /\boffices?\b/i.test(assetType);
}
