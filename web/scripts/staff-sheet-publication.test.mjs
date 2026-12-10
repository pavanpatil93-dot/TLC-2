import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const rows = [];
const markers = new Map();
const header = ["Unit ID", "Project / Building Name", "Location", "Asset Type", "Total Carpet Area (Sq Ft)", "Asking Rent / Month (₹)", "Inventory Status", "Verification Status", "Duplicate Check", "Unit Number", "Remarks", "Owner / Developer Phone"];
let writes = 0;
globalThis.sheetTestGoogle = {
  auth: { JWT: class {} },
  sheets: () => ({ spreadsheets: {
    developerMetadata: { async get({ metadataId }) {
      if (!markers.has(metadataId)) throw Object.assign(new Error(), { code: 404 });
      return { data: markers.get(metadataId) };
    } },
    values: { async get() { return { data: { values: [header, ...rows] } }; } },
    async get() { return { data: { sheets: [{ properties: { sheetId: 1, title: "Commercial Lease Inventory" } }] } }; },
    async batchUpdate({ requestBody: { requests } }) {
      const marker = requests[0].createDeveloperMetadata.developerMetadata;
      if (markers.has(marker.metadataId)) throw new Error("Duplicate retry");
      markers.set(marker.metadataId, marker);
      rows.push(requests[1].appendCells.rows[0].values.map(({ userEnteredValue: value }) => String(value.stringValue ?? value.numberValue)));
      writes++;
    }
  } })
};

function moduleUrl(path, prepare = (source) => source) {
  const source = prepare(readFileSync(new URL(path, import.meta.url), "utf8"));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
}

const inventory = moduleUrl("../lib/public-inventory.ts");
const intake = moduleUrl("../lib/listing-intake.ts");
const validation = moduleUrl("../lib/server/validation.ts", (source) => source.replace('import "server-only";', "").replace('"../listing-intake"', JSON.stringify(intake)));
const { toPublicListings } = await import(inventory);
const { makeStaffListing, publishStaffListing } = await import(moduleUrl("../lib/server/staff-sheet-publication.ts", (source) => source
  .replace('import "server-only";', "")
  .replace('import { google, type sheets_v4 } from "googleapis";', 'const google = globalThis.sheetTestGoogle;')
  .replace('"../public-inventory"', JSON.stringify(inventory))
  .replace('"../listing-intake"', JSON.stringify(intake))
  .replace('"./validation"', JSON.stringify(validation))));

const id = "5a9799e9-6acd-4f16-9ccf-79c91e887179";
const draft = { projectName: "Fixture Building", location: "Kharadi", assetType: "office", transactionType: "lease",
  carpetSqFt: 540, askingRentInr: 45000, unitNumber: "Unit 904", contactPhone: "PRIVATE_PHONE", description: "PRIVATE_REMARK" };

test("publishing a verified listing preserves one row and omits private details from the public response", async () => {
  const listing = makeStaffListing(id, draft);
  await publishStaffListing(listing, 101);
  await publishStaffListing(listing, 101);
  assert.equal(writes, 1);
  const [property] = toPublicListings(listing.tab, [header, ...rows], new Set([listing.key]));
  assert.equal(property.priceInr, 45000);
  assert.doesNotMatch(JSON.stringify(property), /PRIVATE_|Unit 904/);
  await assert.rejects(publishStaffListing(makeStaffListing("a4a676bd-9ab3-4aad-940c-5eb5294f87bb", draft), 102), /already have an entry/);
});

test("publishing requires verified carpet area and pricing", () => {
  assert.throws(() => makeStaffListing(id, { ...draft, carpetSqFt: null }), /confirmed carpet area/);
  assert.throws(() => makeStaffListing(id, { ...draft, askingRentInr: null }), /confirmed carpet area/);
});

test("handles Indian rent amounts and rejects malformed fields", async () => {
  const { rentPreview } = await import(intake);
  const { submissionDraft } = await import(validation);
  assert.equal(rentPreview("₹10,32,000"), "10.32 lakh per month");
  assert.equal(rentPreview("₹10,00,000"), "10.00 lakh per month");
  assert.equal(rentPreview("1,00,00,000"), "1.00 crore per month");
  assert.equal(rentPreview("10,32,00"), "");
  const input = { ...draft, askingRentInr: "₹10,32,000", furnishing: "Warm Shell", parking: "7",
    availability: "2027-01-15", floor: "35th Floor", zone: "PCMC", ownerContactConsent: true };
  assert.equal(submissionDraft(input, true).value.askingRentInr, 1032000);
  assert.equal(submissionDraft(input, true).value.contactPhone, undefined);
  assert.match(submissionDraft({ ...input, parking: "2.5" }, true).error, /whole numbers/);
  assert.match(submissionDraft({ ...input, availability: "2027-02-30" }, true).error, /valid possession/);
  assert.match(submissionDraft({ ...input, floor: "36th Floor" }, true).error, /Select a floor/);
});
test("maps sale rates using each supplied area basis", () => {
  const listing = makeStaffListing(id, { ...draft, transactionType: "pre_leased_sale",
    carpetSqFt: 500, builtupSqFt: 750, askingPriceInr: 9000000, tenantRent: "₹50,000",
    lockIn: "2 years", zone: "East", tenantProfile: "PRIVATE_TENANT" });
  assert.equal(listing.values["Sale Rate on Carpet (₹/Sq Ft)"], 18000);
  assert.equal(listing.values["Sale Rate on Built-Up (₹/Sq Ft)"], 12000);
  assert.equal(listing.values["Current Monthly Rent (₹)"], 50000);
  assert.equal(listing.values["Lock-in Period"], "2 years");
  assert.equal(listing.values["Pune Zone / Region"], "East");
  assert.equal(listing.values["Tenant Profile"], undefined);
});
