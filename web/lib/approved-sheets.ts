import "server-only";
import { google } from "googleapis";
import {
  deduplicate,
  INVENTORY_TABS,
  PROJECTS_TAB,
  toPublicListings,
  toPublicProjects,
  type PublicListing,
  type PublicProject
} from "./public-inventory";
import { Pool } from "pg";
import { approvalAllows, type PublicationApproval } from "./publication-approval";

let reader: Pool | undefined;
const SHEET_ID = process.env.TLC_MASTER_SHEET_ID;

async function readBrokerPreviewFeed() {
  const response = await fetch("https://www.theleasingcompany.in/api/public-properties", {
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("PUBLIC_FEED_UNAVAILABLE");
  const data = await response.json();
  if (!Array.isArray(data.listings) || !Array.isArray(data.projects)) throw new Error("INVALID_PUBLIC_FEED");
  return data as { listings: PublicListing[]; projects: PublicProject[] };
}
export async function readApprovedPublicCatalog(): Promise<{
  listings: PublicListing[];
  projects: PublicProject[];
}> {
  if (process.env.VERCEL_ENV === "preview") return readBrokerPreviewFeed();
  const listings = await readApprovedPublicListings();
  const projects = await readPublicProjects();
  return { listings, projects };
}

export async function readPublicProjects(): Promise<PublicProject[]> {
  if (process.env.VERCEL_ENV === "preview") return (await readBrokerPreviewFeed()).projects;
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key || !SHEET_ID) return [];

  try {
    const auth = new google.auth.JWT({
      email,
      key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
    });
    const sheets = google.sheets({ version: "v4", auth });
    const range = "'" + PROJECTS_TAB.replaceAll("'", "''") + "'!A1:AZ";
    const { data } = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range,
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const values = (data.values ?? []).map((row) => row.map((v) => String(v ?? "")));
    return toPublicProjects(values);
  } catch {
    return [];
  }
}

export async function readApprovedPublicListings(): Promise<PublicListing[]> {
  if (process.env.VERCEL_ENV === "preview") return (await readBrokerPreviewFeed()).listings;
  if (process.env.TLC_MASTER_PUBLICATION_MODE === "registry") {
    const url = process.env.TLC_PUBLICATION_READER_URL;
    if (!url) throw new Error("PUBLICATION_READER_NOT_CONFIGURED");
    reader ??= new Pool({
      connectionString: url,
      max: 2,
      connectionTimeoutMillis: 2500,
      statement_timeout: 4000
    });
    const read = async () =>
      (
        await reader!.query<PublicationApproval>(
          "SELECT property_key,payload_sha256,expires_at::text,revoked_at::text FROM tlc.master_publication_approvals WHERE revoked_at IS NULL AND expires_at>now()"
        )
      ).rows;
    const initial = await read();
    const listings = await readPublicationPreview(new Set(initial.map((a) => a.property_key)));
    const current = new Map((await read()).map((a) => [a.property_key, a]));
    return listings.filter((p) => approvalAllows(p, current.get(p.id)));
  }

  // Direct Google Sheet mode: publishes all eligible commercial rows immediately
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key || !SHEET_ID) throw new Error("SHEETS_NOT_CONFIGURED");
  const auth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
  });
  const sheets = google.sheets({ version: "v4", auth });
  const listings: PublicListing[] = [];

  for (const tab of INVENTORY_TABS) {
    try {
      const range = "'" + tab.replaceAll("'", "''") + "'!A1:BN";
      const { data } = await sheets.spreadsheets.values.get({
        spreadsheetId: SHEET_ID,
        range,
        valueRenderOption: "UNFORMATTED_VALUE"
      });
      const values = (data.values ?? []).map((row) => row.map((v) => String(v ?? "")));
      const [header, ...rows] = values;
      if (!header) continue;
      const unitIdx = header.map((h) => h.trim()).indexOf("Unit ID");
      if (unitIdx === -1) continue;
      const tabKeys = new Set(
        rows
          .map((r) => (r[unitIdx] ?? "").trim())
          .filter(Boolean)
          .map((id) => `${tab}:${id}`)
      );
      listings.push(...toPublicListings(tab, values, tabKeys));
    } catch (error) {
      if (tab === "Commercial Lease Inventory" || tab === "Commercial Resale Inventory") {
        const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
        console.warn("Commercial inventory read failed", {
          tab,
          status: typeof code === "number" ? code : undefined
        });
        throw error;
      }
      console.warn("Non-commercial inventory tab unavailable", { tab });
    }
  }
  return deduplicate(listings);
}

// Server-only; callers must authenticate before supplying preview keys.
export async function readPublicationPreview(approved: ReadonlySet<string>): Promise<PublicListing[]> {
  if (approved.size === 0) return [];
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key || !SHEET_ID) return [];
  const auth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
  });
  const sheets = google.sheets({ version: "v4", auth });
  const listings: PublicListing[] = [];
  for (const tab of INVENTORY_TABS) {
    const range = "'" + tab.replaceAll("'", "''") + "'!A1:BN";
    const { data } = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range,
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    listings.push(
      ...toPublicListings(
        tab,
        (data.values ?? []).map((row) => row.map((v) => String(v ?? ""))),
        approved
      )
    );
  }
  return deduplicate(listings);
}

/** Aggregate-only diagnostics; never return raw records or identifiers. */
export async function inventoryConnectivityDiagnostic() {
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key || !SHEET_ID) throw new Error("SHEETS_NOT_CONFIGURED");
  const auth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
  });
  const sheets = google.sheets({ version: "v4", auth });
  const results = [];
  for (const tab of INVENTORY_TABS) {
    const { data } = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: "'" + tab + "'!A1:BN",
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const stats = { rows: 0, eligible: 0, rejected: {} as Record<string, number>, schemaValid: false };
    toPublicListings(
      tab,
      (data.values ?? []).map((row) => row.map((v) => String(v ?? ""))),
      new Set(),
      stats
    );
    results.push({ tab, ...stats });
  }
  return {
    sheetsConnected: true,
    tabs: results,
    publicationEnabled: true,
    approvalWritesEnabled: process.env.TLC_MASTER_APPROVAL_WRITES === "enabled"
  };
}
