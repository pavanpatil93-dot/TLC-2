export const zones = ["East", "West", "Central", "North", "South", "PCMC"] as const;
export const floors = ["Basement", "Lower Ground", "Ground Floor", "Upper Ground Floor",
  ...Array.from({ length: 35 }, (_, index) => {
    const n = index + 1;
    const suffix = n >= 11 && n <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
    return n + suffix + " Floor";
  })
];
export const unitPattern = "[a-zA-Z0-9][a-zA-Z0-9 /\\-]{0,59}";
const retailFitOut = ["Bare Shell", "Warm Shell", "Fitted Retail", "Fully Fitted Showroom"];
export const fitOuts: Record<string, readonly string[]> = {
  office: ["Bare Shell", "Warm Shell", "Semi-Furnished", "Furnished", "Managed Office"],
  shop: retailFitOut, showroom: retailFitOut,
  warehouse: ["Bare Shell", "Fitted Warehouse"],
  apartment: ["Unfurnished", "Semi-Furnished", "Furnished"],
  other: ["Bare Shell", "Warm Shell", "Furnished"]
};
export const furnishingOptions = (asset: string) => fitOuts[asset] ??
  (["penthouse", "villa", "bungalow"].includes(asset) ? fitOuts.apartment : []);
export function parseListingAmount(raw: unknown): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim().replace(/^₹\s*/, "") : "";
  if (!/^(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text.replaceAll(",", ""));
  return amount <= 100_000_000_000 ? amount : null;
}
export function rentPreview(raw: string) {
  const amount = parseListingAmount(raw);
  if (!amount) return "";
  return amount >= 10_000_000
    ? `${(amount / 10_000_000).toFixed(2)} crore per month`
    : amount >= 100_000 ? `${(amount / 100_000).toFixed(2)} lakh per month`
    : `₹${amount.toLocaleString("en-IN")} per month`;
}
export function validPossessionDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
