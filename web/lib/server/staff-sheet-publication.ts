import "server-only";

import { google, type sheets_v4 } from "googleapis";
import { toPublicListings, type InventoryTab } from "../public-inventory";
import { residentialAssets } from "./validation";

type SheetValue = string | number;
type StaffListing = {
  tab: InventoryTab;
  code: string;
  key: string;
  projectColumn: string;
  unitColumn: string;
  values: Record<string, SheetValue>;
};

const metadataKey = "tlc_staff_publication";
const assetNames: Record<string, string> = {
  office: "Office", shop: "Shop", showroom: "Showroom", warehouse: "Warehouse",
  commercial_land: "Commercial Land", other: "Other Commercial"
};

export class PublicationError extends Error {}

export function staffSheetPublishingEnabled() {
  return process.env.TLC_STAFF_SHEET_PUBLISHING === "enabled"
    && process.env.TLC_MASTER_PUBLICATION_MODE !== "registry"
    && !!(process.env.TLC_MASTER_SHEET_ID && process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.TLC_GOOGLE_PRIVATE_KEY);
}

export function makeStaffListing(submissionId: string, draft: Record<string, unknown>): StaffListing {
  const str = (key: string) => typeof draft[key] === "string" ? draft[key] as string : "";
  const num = (key: string) => typeof draft[key] === "number" ? draft[key] as number : 0;
  const residential = residentialAssets.includes(str("assetType"));
  const lease = str("transactionType") === "lease";
  const preLeased = str("transactionType") === "pre_leased_sale";
  if (!lease && !preLeased && str("transactionType") !== "sale") throw new PublicationError("Choose a transaction type before publishing.");
  if (residential && preLeased) throw new PublicationError("Choose a residential lease or sale.");

  const tab = residential ? (lease ? "Residential Rentals" : "Residential Resale")
    : (lease ? "Commercial Lease Inventory" : "Commercial Resale Inventory");
  const code = `TLC-WEB-${submissionId.replaceAll("-", "").toUpperCase()}`;
  const projectColumn = residential ? "Society / Project Name" : "Project / Building Name";
  const unitColumn = residential ? "Tower / Wing & Flat No" : lease ? "Unit Number" : "Tower / Wing & Unit No";
  const configuration = residential ? str("configuration") : assetNames[str("assetType")];
  const price = num(lease ? "askingRentInr" : "askingPriceInr");
  const area = num("carpetSqFt");
  if (!area || !price || !configuration) throw new PublicationError("Add the confirmed carpet area, price and property type before publishing.");

  const listedOn = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const values: Record<string, SheetValue> = {
    "Unit ID": code,
    "Date Listed": listedOn,
    "Last Verified Date": listedOn,
    [projectColumn]: str("projectName"),
    "Location": str("location"),
    [unitColumn]: str("unitNumber"),
    [residential ? "Configuration" : "Asset Type"]: configuration,
    [residential ? "Carpet Area (Sq Ft)" : "Total Carpet Area (Sq Ft)"]: area,
    [residential ? "Condition & Furnishing" : "Condition / Fit-out"]: str("furnishing"),
    [lease ? "Asking Rent / Month (₹)" : residential ? "Asking Price (₹)" : "Base / Agreement Value (₹)"]: price,
    "Inventory Status": preLeased ? "Available - Pre-Leased" : "Available",
    "Verification Status": "Verified",
    "Duplicate Check": "Clear"
  };
  if (num("builtupSqFt")) values["Total Built-Up Area (Sq Ft)"] = num("builtupSqFt");
  if (str("floor")) values["Floor Number"] = str("floor");
  if (preLeased) {
    values["Pre-Leased Status"] = "Yes";
    const rent = Number(str("tenantRent").replace(/[,₹\s]/g, ""));
    if (Number.isFinite(rent) && rent > 0 && rent <= 100000000000) values["Current Monthly Rent (₹)"] = rent;
  }
  return { tab, code, key: `${tab}:${code}`, projectColumn, unitColumn, values };
}

function apiStatus(error: unknown) {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as { response?: { status?: number }; code?: number };
  return value.response?.status ?? value.code;
}

export async function publishStaffListing(listing: StaffListing, metadataId: number) {
  const spreadsheetId = process.env.TLC_MASTER_SHEET_ID!;
  const auth = new google.auth.JWT({
    email: process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });
  const sheets = google.sheets({ version: "v4", auth });
  const options = { timeout: 6500, retry: false };

  const markerExists = async () => {
    try {
      const { data } = await sheets.spreadsheets.developerMetadata.get({ spreadsheetId, metadataId }, options);
      if (data.metadataKey !== metadataKey || data.metadataValue !== listing.key) throw new PublicationError("The publishing reference is already in use. Ask TLC to check the property.");
      return true;
    } catch (error) {
      if (apiStatus(error) === 404) return false;
      throw error;
    }
  };

  const range = `'${listing.tab}'!A1:BN`;
  const [marked, { data: cells }] = await Promise.all([
    markerExists(),
    sheets.spreadsheets.values.get({ spreadsheetId, range, valueRenderOption: "UNFORMATTED_VALUE" }, options)
  ]);
  const [header, ...rows] = (cells.values ?? []).map((row) => row.map((value) => String(value ?? "").trim()));
  if (!header?.includes("Unit ID")) throw new PublicationError("The Master Sheet inventory tab is missing its property code column.");

  const codeColumn = header.indexOf("Unit ID");
  const existing = rows.filter((row) => row[codeColumn]?.toUpperCase() === listing.code);
  if (marked) {
    if (existing.length === 1 && toPublicListings(listing.tab, [header, existing[0]], new Set([listing.key])).length === 1) return;
    throw new PublicationError("The listing row is already recorded. Check its current status in the Master Sheet.");
  }
  if (existing.length) throw new PublicationError("This property code already exists in the Master Sheet. Check the existing listing first.");

  const unit = String(listing.values[listing.unitColumn]).toLowerCase();
  const project = String(listing.values[listing.projectColumn]).toLowerCase();
  const existingUnitColumn = header.indexOf(listing.unitColumn);
  const projectColumn = header.indexOf(listing.projectColumn);
  if (unit && existingUnitColumn >= 0 && rows.some((row) => row[existingUnitColumn]?.toLowerCase() === unit && row[projectColumn]?.toLowerCase() === project)) {
    throw new PublicationError("This building and unit already have an entry in this inventory tab. Review that entry in the Master Sheet.");
  }

  const approvedRow = header.map((column) => Object.hasOwn(listing.values, column) ? listing.values[column] : "");
  if (toPublicListings(listing.tab, [header, approvedRow.map(String)], new Set([listing.key])).length !== 1) {
    throw new PublicationError("Check the building, locality, property type, carpet area and price. The listing does not meet the website’s publishing rules.");
  }

  const { data: structure } = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets(properties(sheetId,title))" }, options);
  const sheetId = structure.sheets?.find((sheet) => sheet.properties?.title === listing.tab)?.properties?.sheetId;
  if (sheetId == null) throw new PublicationError("The inventory tab could not be found in the Master Sheet.");

  const values: sheets_v4.Schema$CellData[] = approvedRow.map((value) => ({
    userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: value }
  }));
  try {
    // A unique marker and its listing row are committed together, including when a request is retried.
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [
      { createDeveloperMetadata: { developerMetadata: { metadataId, metadataKey, metadataValue: listing.key, visibility: "PROJECT", location: { spreadsheet: true } } } },
      { appendCells: { sheetId, rows: [{ values }], fields: "userEnteredValue" } }
    ] } }, options);
  } catch (error) {
    if (apiStatus(error) === 403) throw new PublicationError("The website needs permission to add an approved row to the Master Sheet.");
    throw error;
  }
}
