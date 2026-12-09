/**
 * Safe public inventory mapping for TLC Master Sheet.
 * - No owner, broker, source, remarks, phone, WhatsApp Pitch or CRM fields are exported.
 * - Applies standard 45% (Office) / 50% (Retail) loading rules & Standard auto-fill defaults.
 */
export type PublicListing = {
  id: string;
  unitId?: string;
  title: string;
  location: string;
  zone?: string;
  type: "lease" | "resale" | "residential";
  areaSqFt: number | null;
  priceInr: number | null;
  transaction: "lease" | "sale";
  description: string;
  projectName?: string;
  projectSlug?: string;
  projectId?: string;
  assetType?: string;
  floor?: string;
  floorIsStandard?: boolean;
  builtUpSqFt?: number | null;
  carpetEstimated?: boolean;
  builtUpEstimated?: boolean;
  loadingPercent?: number;
  carpetRatePerSqFt?: number | null;
  builtUpRatePerSqFt?: number | null;
  priceIsStandard?: boolean;
  areaIsStandard?: boolean;
  furnishing?: string;
  furnishingIsStandard?: boolean;
  possessionStatus?: string;
  possessionIsStandard?: boolean;
  securityDeposit?: string;
  depositIsStandard?: boolean;
  carParking?: string;
  parkingIsStandard?: boolean;
  standardFields?: string[];
  currentRentInr?: number | null;
  isPreLeased?: boolean;
  yieldPct?: number | null;
  isUnderConstruction?: boolean;
  constructionStatus?: string;
  targetPossessionDate?: string;
  postedDate?: string;
  photoUrl?: string;
};

export type PublicProject = {
  slug: string;
  projectId: string;
  projectName: string;
  developer: string;
  location: string;
  zone: string;
  buildingGrade: string;
  totalFloors: string;
  typicalFloorPlate: string;
  configurations: string;
  parkingRatio: string;
  amenities: string;
  completionStatus: string;
  reraNumber: string;
  brochureUrl: string;
  photoUrl: string;
};

export const INVENTORY_TABS = [
  "Commercial Lease Inventory",
  "Commercial Resale Inventory",
  "Residential Under Construction",
  "Residential Resale",
  "Residential Rentals"
] as const;

export const PROJECTS_TAB = "Commercial Projects";
export type InventoryTab = (typeof INVENTORY_TABS)[number];

const schema = {
  "Commercial Lease Inventory": [
    "Project / Building Name",
    "Asset Type",
    "Total Carpet Area (Sq Ft)",
    "Asking Rent / Month (₹)",
    "Condition / Fit-out"
  ],
  "Commercial Resale Inventory": [
    "Project / Building Name",
    "Asset Type",
    "Total Carpet Area (Sq Ft)",
    "Base / Agreement Value (₹)",
    "Condition / Fit-out"
  ],
  "Residential Under Construction": [
    "Project Name",
    "Configuration",
    "Carpet Area (Sq Ft)",
    "Agreement Value (₹)",
    ""
  ],
  "Residential Resale": [
    "Society / Project Name",
    "Configuration",
    "Carpet Area (Sq Ft)",
    "Asking Price (₹)",
    "Condition & Furnishing"
  ],
  "Residential Rentals": [
    "Society / Project Name",
    "Configuration",
    "Carpet Area (Sq Ft)",
    "Asking Rent / Month (₹)",
    "Condition & Furnishing"
  ]
} as const;

const norm = (s: string) => s.trim().toLowerCase();

export function slugifyProjectName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "commercial-project"
  );
}

export function projectSlug(project: string, location: string): string {
  return [project, location].join("--").normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 130);
}

export function canonicalProjectSlug(slug: string): string {
  return slug === "gera-imperium-alpha-kharadi" || slug === "geras-imperium-alpha" || slug === "geras-imperium-alpha-kharadi"
    ? "gera-imperium-alpha" : slug;
}

export function resolvePublicProject(slug: string, listings: PublicListing[], projects: PublicProject[]) {
  const requested = canonicalProjectSlug(slug);
  const project = projects.find(item => item.slug === requested)
    ?? projects.find(item => projectSlug(item.projectName, item.location) === requested);
  const named = listings.filter(unit => {
    if (unit.type === "residential") return false;
    const name = unit.projectName || unit.title;
    return unit.projectId && unit.projectId === project?.projectId
      || canonicalProjectSlug(unit.projectSlug || slugifyProjectName(name)) === requested
      || projectSlug(name, unit.location) === requested;
  });
  const anchor = named.find(unit => unit.projectId && unit.projectId === project?.projectId)
    ?? named.find(unit => projectSlug(unit.projectName || unit.title, unit.location) === requested)
    ?? named.find(unit => requested === "gera-imperium-alpha" && norm(unit.location) === "kharadi")
    ?? named[0];
  if (!anchor && !project) return null;

  const location = requested === "gera-imperium-alpha" ? "Kharadi"
    : project?.location && norm(project.location) !== "pune" ? project.location
    : anchor?.location || project?.location || "Pune";
  const projectId = project?.projectId || anchor?.projectId;
  const units = named.filter(unit => {
    if (projectId && unit.projectId) return projectId === unit.projectId;
    return norm(unit.location) === norm(location);
  });
  const spec = project ?? projects.find(item => item.projectId && item.projectId === projectId);

  return { slug: requested, name: spec?.projectName || units[0]?.projectName || units[0]?.title || anchor?.title || "Commercial project", location, units, spec };
}

export function normalizePublicMediaUrl(rawUrl: string): string {
  const first = rawUrl.split(/[\n,]+/)[0]?.trim() ?? "";
  if (!first) return "";
  if (/^[a-zA-Z0-9_-]{25,}$/.test(first)) {
    return `https://lh3.googleusercontent.com/d/${first}=w1600`;
  }
  const match =
    first.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    first.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/) ||
    first.match(/drive\.google\.com\/uc\?.*?id=([a-zA-Z0-9_-]+)/);
  if (match?.[1]) {
    return `https://lh3.googleusercontent.com/d/${match[1]}=w1600`;
  }
  if (/^https?:\/\//i.test(first)) return first;
  return "";
}

const amount = (s: string): number | null => {
  const v = s.replace(/[,₹\s]/g, "").toLowerCase();
  if (!v) return null;
  const match = v.match(/^(\d+(?:\.\d+)?)(k|l|lac|lakh|lakhs|cr|crore|crores)?$/);
  if (!match) return null;
  let n = Number(match[1]);
  const suffix = match[2] || "";
  if (suffix === "k") n *= 1000;
  else if (["l", "lac", "lakh", "lakhs"].includes(suffix)) n *= 100000;
  else if (["cr", "crore", "crores"].includes(suffix)) n *= 10000000;
  return Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER ? Math.round(n) : null;
};

// Strictly strips emails, phones, URLs, and HTML/script characters from free-text public fields
const safe = (s: string) =>
  s.length <= 120 && !/[@<>\r\n]|https?:|www\.|(?:\d[\s()+.-]*){10,}/i.test(s) ? s.trim() : "";

const possessionDate = (s: string): string => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const n = Number(s);
  if (/^\d{5}$/.test(s) && n >= 36526 && n <= 73415) {
    return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
  }
  return "";
};

export function resolveAreasAndRates(
  rawCarpet: number | null,
  rawBuiltUp: number | null,
  assetType: string,
  priceInr: number | null
) {
  const lower = assetType.toLowerCase();
  const isRetailOrShowroom =
    lower.includes("shop") ||
    lower.includes("showroom") ||
    lower.includes("retail") ||
    lower.includes("f&b") ||
    lower.includes("restaurant");
  const loadingPercent = isRetailOrShowroom ? 50 : 45;
  const loadingFactor = 1 + loadingPercent / 100;

  let areaSqFt = rawCarpet;
  let builtUpSqFt = rawBuiltUp;
  let carpetEstimated = false;
  let builtUpEstimated = false;

  if (areaSqFt && !builtUpSqFt) {
    builtUpSqFt = Math.round(areaSqFt * loadingFactor);
    builtUpEstimated = true;
  } else if (!areaSqFt && builtUpSqFt) {
    areaSqFt = Math.round(builtUpSqFt / loadingFactor);
    carpetEstimated = true;
  }

  const carpetRatePerSqFt =
    priceInr && areaSqFt && areaSqFt > 0 ? Math.round(priceInr / areaSqFt) : null;
  const builtUpRatePerSqFt =
    priceInr && builtUpSqFt && builtUpSqFt > 0 ? Math.round(priceInr / builtUpSqFt) : null;

  return {
    areaSqFt,
    builtUpSqFt,
    carpetEstimated,
    builtUpEstimated,
    loadingPercent,
    carpetRatePerSqFt,
    builtUpRatePerSqFt
  };
}

export function approvedPublicationKeys(value: string | undefined): ReadonlySet<string> {
  try {
    const a: unknown = JSON.parse(value ?? "[]");
    return new Set(
      Array.isArray(a)
        ? a.filter(
            (v): v is string =>
              typeof v === "string" && INVENTORY_TABS.some((t) => v.startsWith(t + ":"))
          )
        : []
    );
  } catch {
    return new Set();
  }
}

export function toPublicListings(
  sheet: InventoryTab,
  values: string[][],
  approved: ReadonlySet<string>,
  diagnostic?: { rows: number; eligible: number; rejected: Record<string, number>; schemaValid: boolean }
): PublicListing[] {
  const [raw, ...rows] = values;
  if (!raw || !schema[sheet]) return [];
  const [projectCol, assetCol, areaCol, priceCol, fitCol] = schema[sheet];
  const h = raw.map((s) => s.trim());
  const named = h.filter(Boolean);
  const required = ["Unit ID", "Location", projectCol, assetCol];
  if (new Set(named).size !== named.length || required.some((k) => !h.includes(k))) return [];
  if (diagnostic) diagnostic.schemaValid = true;

  const reject = (reason: string) => {
    if (diagnostic) diagnostic.rejected[reason] = (diagnostic.rejected[reason] ?? 0) + 1;
  };
  const get = (r: string[], k: string) => {
    const idx = h.indexOf(k);
    return k && idx !== -1 ? (r[idx] ?? "").trim() : "";
  };
  const getAny = (r: string[], keys: string[]) => {
    for (const k of keys) {
      const val = get(r, k);
      if (val) return val;
    }
    return "";
  };

  const counts = new Map<string, number>();
  for (const r of rows) {
    const id = get(r, "Unit ID");
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const out: PublicListing[] = [];
  for (const r of rows) {
    const id = get(r, "Unit ID");
    const key = `${sheet}:${id}`;
    if (!id && !get(r, projectCol) && !get(r, priceCol)) continue;
    if (diagnostic) diagnostic.rows++;

    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      reject("invalid_id");
      continue;
    }
    if (
      /^TEST-/i.test(id) ||
      /^TEST SAMPLE|EXAMPLE (INVESTMENT|FUTURE|BUSINESS|COMMERCIAL)/i.test(get(r, projectCol))
    ) {
      reject("test_record");
      continue;
    }
    if (counts.get(id) !== 1) {
      reject("duplicate_id");
      continue;
    }
    if (!diagnostic && !approved.has(key)) continue;

    const status = norm(get(r, "Inventory Status"));
    if (!["available", "available - verified", "available - pre-leased"].includes(status)) {
      reject("availability");
      continue;
    }
    const verification = norm(get(r, "Verification Status"));
    if (!["confirmed / verified", "verified", "verified confirmed"].includes(verification)) {
      reject("verification");
      continue;
    }
    if (norm(get(r, "Duplicate Check")) !== "clear") {
      reject("duplicate_check");
      continue;
    }

    const lease = sheet === "Commercial Lease Inventory" || sheet === "Residential Rentals";
    const commercial =
      sheet === "Commercial Lease Inventory" || sheet === "Commercial Resale Inventory";
    const pre =
      sheet === "Commercial Resale Inventory" &&
      (status === "available - pre-leased" ||
        ["yes", "pre-leased", "preleased"].includes(norm(get(r, "Pre-Leased Status"))) ||
        Boolean(amount(get(r, "Current Monthly Rent (₹)"))));

    const project = safe(get(r, projectCol));
    const location = safe(get(r, "Location"));
    const assetType = safe(get(r, assetCol));
    if (!project || !location || !assetType) {
      reject("required_public_fields");
      continue;
    }
    const rawCarpet = amount(get(r, areaCol));
    const rawBuiltUp = amount(get(r, "Total Built-Up Area (Sq Ft)"));
    const priceInr = amount(get(r, priceCol));
    if (!rawCarpet || !priceInr || (status === "available - pre-leased" && !pre)) {
      reject("required_public_fields");
      continue;
    }
    if (diagnostic) {
      diagnostic.eligible++;
      continue;
    }

    const {
      areaSqFt,
      builtUpSqFt,
      carpetEstimated,
      builtUpEstimated,
      loadingPercent,
      carpetRatePerSqFt,
      builtUpRatePerSqFt
    } = resolveAreasAndRates(rawCarpet, rawBuiltUp, assetType, priceInr);

    const rawCondition = safe(get(r, fitCol));
    const furnishingIsStandard = !rawCondition;
    const furnishing = rawCondition;

    const rawFloor = safe(getAny(r, ["Floor No", "Floor Number", "Floor"]));
    const floorIsStandard = !rawFloor;
    const floor =
      rawFloor;

    const rawPossession = safe(getAny(r, ["Possession Status", "Possession"]));
    const possessionIsStandard = !rawPossession;
    const possessionStatus = rawPossession;

    const rawDeposit = safe(getAny(r, ["Security Deposit", "Deposit"]));
    const depositIsStandard = lease && !rawDeposit;
    const securityDeposit =
      rawDeposit;

    const rawParking = safe(getAny(r, ["Car Parking", "Parking"]));
    const parkingIsStandard = !rawParking;
    const carParking =
      rawParking;

    const priceIsStandard = !priceInr;
    const areaIsStandard = !areaSqFt && !builtUpSqFt;

    const standardFields: string[] = [];
    if (priceIsStandard) standardFields.push("Price");
    if (areaIsStandard || carpetEstimated || builtUpEstimated) standardFields.push("Area");
    if (floorIsStandard) standardFields.push("Floor");
    if (possessionIsStandard) standardFields.push("Possession");
    if (depositIsStandard) standardFields.push("Deposit");
    if (parkingIsStandard) standardFields.push("Parking");
    if (furnishingIsStandard) standardFields.push("Fit-Out");

    const rent = pre ? amount(get(r, "Current Monthly Rent (₹)")) : null;
    const rawPhoto = getAny(r, ["Photo URL", "Image URL", "Property Photo", "Photos"]);

    out.push({
      id: key,
      unitId: id,
      title: project,
      projectName: project,
      projectSlug: slugifyProjectName(project),
      projectId: safe(get(r, "Project ID")),
      location,
      zone: safe(get(r, "Pune Zone / Region")) || "Pune",
      assetType,
      type: commercial ? (lease ? "lease" : "resale") : "residential",
      transaction: lease ? "lease" : "sale",
      areaSqFt,
      builtUpSqFt,
      carpetEstimated,
      builtUpEstimated,
      loadingPercent,
      priceInr,
      priceIsStandard,
      areaIsStandard,
      carpetRatePerSqFt,
      builtUpRatePerSqFt,
      floor,
      floorIsStandard,
      furnishing,
      furnishingIsStandard,
      possessionStatus,
      possessionIsStandard,
      securityDeposit,
      depositIsStandard,
      carParking,
      parkingIsStandard,
      standardFields,
      description: "",
      isPreLeased: pre,
      currentRentInr: rent,
      yieldPct: rent && priceInr ? Number(((rent * 1200) / priceInr).toFixed(2)) : null,
      isUnderConstruction: sheet === "Residential Under Construction",
      ...(sheet === "Residential Under Construction"
        ? {
            constructionStatus: safe(get(r, "Construction Stage")),
            targetPossessionDate: possessionDate(get(r, "Target Possession Date"))
          }
        : {}),
      postedDate: safe(get(r, "Posted Date")),
      photoUrl: normalizePublicMediaUrl(rawPhoto)
    });
  }
  return out;
}

export function toPublicProjects(values: string[][]): PublicProject[] {
  const [raw, ...rows] = values;
  if (!raw) return [];
  const h = raw.map((s) => s.trim());
  const getAny = (r: string[], keys: string[]) => {
    for (const k of keys) {
      const idx = h.indexOf(k);
      if (idx !== -1 && (r[idx] ?? "").trim()) return (r[idx] ?? "").trim();
    }
    return "";
  };

  const out: PublicProject[] = [];
  const seenSlugs = new Set<string>();

  for (const r of rows) {
    const projectName = safe(getAny(r, ["Project / Building Name", "Project Name", "Building Name"]));
    if (!projectName) continue;
    const slug = slugifyProjectName(projectName);
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    out.push({
      slug,
      projectId: safe(getAny(r, ["Project ID"])),
      projectName,
      developer: safe(getAny(r, ["Developer / Builder", "Developer"])),
      location: safe(getAny(r, ["Location", "Locality", "Micro-Market"])) || "Pune",
      zone: safe(getAny(r, ["Pune Zone / Region", "Zone"])) || "Pune",
      buildingGrade: safe(getAny(r, ["Building Grade", "Grade"])),
      totalFloors: safe(getAny(r, ["Total Floors", "Floors", "Storeys"])),
      typicalFloorPlate: safe(getAny(r, ["Typical Floor Plate (Sq Ft)", "Floor Plate"])),
      configurations: safe(getAny(r, ["Configurations", "Asset Types", "Unit Configurations"])),
      parkingRatio: safe(getAny(r, ["Parking Ratio", "Car Parking"])),
      amenities: safe(getAny(r, ["Amenities", "Key Specifications", "Certifications"])),
      completionStatus: safe(getAny(r, ["Completion Status", "Possession Status", "Status"])),
      reraNumber: safe(getAny(r, ["MahaRERA Number", "RERA Number", "RERA"])),
      brochureUrl: normalizePublicMediaUrl(getAny(r, ["Brochure URL", "Project Brochure"])),
      photoUrl: normalizePublicMediaUrl(getAny(r, ["Photo URL", "Project Photo", "Image URL"]))
    });
  }
  return out;
}

export function deduplicate(listings: PublicListing[]): PublicListing[] {
  const counts = new Map<string, number>();
  for (const p of listings) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  return listings.filter((p) => counts.get(p.id) === 1);
}
