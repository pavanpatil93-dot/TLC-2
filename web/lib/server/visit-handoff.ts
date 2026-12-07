import "server-only";
import { INVENTORY_TABS } from "../public-inventory";
import { readMasterInventory } from "./master-inventory";

type Visit = { property_public_ref: string | null; web_visit_requested_at: string | Date | null };

function whatsappNumber(value: string | undefined) {
  const input = value?.trim().replace(/[\s().-]/g, "") ?? "";
  if (/^[6-9]\d{9}$/.test(input)) return "91" + input;
  if (/^0[6-9]\d{9}$/.test(input)) return "91" + input.slice(1);
  if (/^\+91[6-9]\d{9}$|^91[6-9]\d{9}$/.test(input)) return input.replace(/^\+/, "");
  if (/^\+[1-9]\d{7,14}$/.test(input)) return input.slice(1);
  return null;
}

export async function prepareVisitHandoffs<T extends Visit>(items: T[]) {
  const codes = new Set(items.flatMap(item =>
    item.web_visit_requested_at && item.property_public_ref ? [item.property_public_ref] : []
  ));
  if (!codes.size) return items.map(item => ({ ...item, visit_handoff: null }));

  const inventory = await readMasterInventory(INVENTORY_TABS).catch(() => null);
  const matches = new Map<string, NonNullable<typeof inventory>>();
  for (const record of inventory ?? []) {
    const code = record["Unit ID"];
    if (!codes.has(code)) continue;
    const existing = matches.get(code);
    if (existing) existing.push(record);
    else matches.set(code, [record]);
  }

  return items.map(item => {
    if (!item.web_visit_requested_at || !item.property_public_ref) return { ...item, visit_handoff: null };
    const rows = matches.get(item.property_public_ref) ?? [];
    const contacts: { label: string; url: string }[] = [];
    const result = (message: string) => ({ ...item, visit_handoff: { contacts, message } });
    if (!inventory) return result("The Master Sheet could not be checked. Try reloading the enquiry.");
    if (rows.length > 1) return result("More than one row has this Unit ID. Check the Master Sheet before contacting anyone.");
    if (!rows.length) return result("No Master Sheet listing matches this Unit ID.");
    const row = rows[0];
    const project = row["Project Name"] || row["Building Name"];
    const slot = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
    }).format(new Date(item.web_visit_requested_at));
    const listing = project ? `${project} (TLC ref ${item.property_public_ref})` : item.property_public_ref;
    const message = `Hi, this is The Leasing Company. We have a site visit request for ${listing} on ${slot} IST. Please confirm whether the property is available and whether this time works. If needed, please suggest another slot.`;
    const owner = whatsappNumber(row["Owner / Developer Phone"]) ?? whatsappNumber(row["Owner Phone"]);
    const broker = whatsappNumber(row["Broker Phone"]) ?? whatsappNumber(row["Broker Contact"]);
    const generic = whatsappNumber(row["Contact Phone"]);
    const recipients: [string, string | null][] = [
      ["WhatsApp owner", owner], ["WhatsApp listing broker", broker],
      ["WhatsApp listing contact", owner || broker ? null : generic]
    ];
    const used = new Set<string>();
    for (const [label, number] of recipients) {
      if (!number || used.has(number)) continue;
      used.add(number);
      contacts.push({ label, url: "https://wa.me/" + number + "?text=" + encodeURIComponent(message) });
    }
    return result(contacts.length ? "" : "No usable phone number is recorded for this listing.");
  });
}
