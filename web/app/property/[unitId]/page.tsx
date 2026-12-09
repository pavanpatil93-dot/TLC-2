import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readApprovedPublicListings } from "../../../lib/approved-sheets";
import BrokerShare from "../../../components/broker-share";
import { PropertyEnquiryButton } from "../../../components/property-enquiry";
import { readBrokerReferral } from "../../../lib/server/broker-referral";
import snapshot from "../../../lib/commercial-public-snapshot.json";
import { slugifyProjectName } from "../../../lib/public-inventory";

export const dynamic = "force-dynamic";

async function readShareableListings() {
  try {
    return await readApprovedPublicListings();
  } catch {
    if (process.env.TLC_MASTER_PUBLICATION_MODE !== "registry" && Date.now() < Date.parse(snapshot.expiresAt)) {
      return snapshot.listings as Awaited<ReturnType<typeof readApprovedPublicListings>>;
    }
    throw new Error("Public inventory is temporarily unavailable");
  }
}

function formatInrCompact(amount: number | null, isLease = false): string {
  if (!amount || amount <= 0) return "Price on Request";
  const suffix = isLease ? " / mo" : "";
  if (amount >= 10000000) {
    return "₹" + (amount / 10000000).toFixed(2).replace(/\.00$/, "") + " Cr" + suffix;
  }
  if (amount >= 100000) {
    return "₹" + (amount / 100000).toFixed(2).replace(/\.00$/, "") + " L" + suffix;
  }
  return "₹" + amount.toLocaleString("en-IN") + suffix;
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ unitId: string }>;
}): Promise<Metadata> {
  const { unitId } = await params;
  const decodedId = unitId;
  const listings = await readShareableListings();
  const unit = listings.find(
    (l) =>
      (l.unitId || "").toLowerCase() === decodedId.toLowerCase() ||
      l.id.toLowerCase().endsWith(":" + decodedId.toLowerCase())
  );

  if (!unit) {
    return {
      title: "Commercial Property | The Leasing Company Pune"
    };
  }

  const isLease = unit.transaction === "lease";
  const priceText = formatInrCompact(unit.priceInr, isLease);
  const areaText = unit.areaSqFt
    ? unit.areaSqFt.toLocaleString("en-IN") + " sq.ft. Carpet"
    : "Commercial Space";
  const title =
    (unit.projectName || unit.title) +
    " · " +
    (unit.assetType || "Commercial") +
    " in " +
    unit.location +
    ", Pune (" +
    priceText +
    ")";
  const description =
    areaText +
    " · " +
    [unit.floor, unit.furnishing].filter(Boolean).join(" · ") +
    ". Verified mandate by The Leasing Company, Pune.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      url: "https://www.theleasingcompany.in/property/" + encodeURIComponent(decodedId),
      images: [{ url: unit.photoUrl || "https://www.theleasingcompany.in/property-share-cover", width: 1200, height: 630 }]
    }
  };
}

export default async function PropertyDetailPage({
  params, searchParams
}: {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { unitId } = await params;
  const decodedId = unitId;
  const listings = await readShareableListings();

  const unit = listings.find(
    (l) =>
      (l.unitId || "").toLowerCase() === decodedId.toLowerCase() ||
      l.id.toLowerCase().endsWith(":" + decodedId.toLowerCase())
  );

  if (!unit) notFound();

  const isLease = unit.transaction === "lease";
  const unitCode = unit.unitId || decodedId;
  const { ref } = await searchParams;
  const referral = await readBrokerReferral(ref);
  const enquiryParams = new URLSearchParams({ property: unitCode, visit: "1" });
  if (referral && ref) enquiryParams.set("ref", ref);
  const projectTitle = unit.projectName || unit.title;
  const projectSlug = slugifyProjectName(projectTitle);
  const shareUrl = "https://www.theleasingcompany.in/property/" + encodeURIComponent(unitCode);

  const waMessage = encodeURIComponent(
    [
      "Hello The Leasing Company, I am interested in this verified commercial property:",
      "",
      "• Unit ID: " + unitCode,
      "• Building: " + projectTitle + " (" + unit.location + ", Pune)",
      "• Floor & Asset: " + (unit.floor || "Commercial") + " · " + (unit.assetType || "Office"),
      "• Carpet Area: " +
        (unit.areaSqFt ? unit.areaSqFt.toLocaleString("en-IN") + " sq.ft." : "Area on Request"),
      "• Quoting: " + formatInrCompact(unit.priceInr, isLease),
      "",
      "Link: " + shareUrl,
      "Please share full details and schedule a site visit."
    ].join("\n")
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#111827]">
      <header className="bg-white border-b border-[#E8E5DF]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="font-extrabold text-sm tracking-wider text-[#111827]">
            ← ALL PUNE PROPERTIES
          </Link>
          <Link
            href={"/projects/" + projectSlug}
            className="text-xs font-extrabold text-[#C8531E] hover:underline"
          >
            View All Units in {projectTitle} →
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <article className="rounded-3xl bg-white border border-[#E5E2DC] overflow-hidden shadow-xs">
          {unit.photoUrl ? (
            <div className="h-64 sm:h-96 w-full bg-[#ECEAE4]">
              <img
                src={unit.photoUrl}
                alt={projectTitle + " — " + unitCode}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="h-44 w-full bg-gradient-to-br from-[#F3F1EC] to-[#E6E2D8] flex flex-col items-center justify-center p-6 text-center">
              <span className="text-sm font-extrabold text-[#374151]">{projectTitle}</span>
              <span className="text-xs text-[#64748B] mt-1">
                Request live walkthrough video &amp; photos via WhatsApp below
              </span>
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-xs font-extrabold">
                    Verified by TLC
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#FDF4EF] text-[#C8531E] text-xs font-extrabold uppercase">
                    {unit.isPreLeased ? "Pre-Leased" : isLease ? "For Lease" : "For Sale"}
                  </span>
                  {unit.floor && (
                    <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#DEDAD2] text-xs font-bold text-[#111827]">
                      Floor: {unit.floor}{" "}
                      {unit.floorIsStandard ? <em className="text-slate-400">(Standard)</em> : null}
                    </span>
                  )}
                  <span className="text-xs font-mono font-extrabold text-[#C8531E]">
                    Unit ID: {unitCode}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#111827] mt-2">
                  <Link href={"/projects/" + projectSlug} className="hover:text-[#E86124] underline decoration-[#E86124]/40">
                    {projectTitle}
                  </Link>{" "}
                  · {unit.assetType}
                </h1>
                <p className="text-sm text-[#64748B] mt-1">
                  {unit.location}, {unit.zone || "Pune"}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#F7F5F0] text-right">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                  {isLease ? "MONTHLY RENT" : "ASKING PRICE"}
                </span>
                <span className="text-2xl font-extrabold text-[#111827]">
                  {formatInrCompact(unit.priceInr, isLease)}
                </span>
                {unit.priceIsStandard && (
                  <span className="text-[10px] font-bold text-slate-400 block">Standard</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
                <span className="text-[#64748B] block text-xs">Carpet Area</span>
                <span className="font-extrabold text-[#111827] mt-0.5 block">
                  {unit.areaSqFt ? unit.areaSqFt.toLocaleString("en-IN") + " sq.ft." : "Area on Request"}
                </span>
                {unit.carpetRatePerSqFt && (
                  <span className="text-[11px] font-semibold text-[#64748B] block">
                    ₹{unit.carpetRatePerSqFt.toLocaleString("en-IN")}/sq.ft.
                  </span>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
                <span className="text-[#64748B] block text-xs">Built-Up Area</span>
                <span className="font-extrabold text-[#111827] mt-0.5 block">
                  {unit.builtUpSqFt ? unit.builtUpSqFt.toLocaleString("en-IN") + " sq.ft." : "On Request"}
                </span>
                {unit.builtUpRatePerSqFt && (
                  <span className="text-[11px] font-semibold text-[#64748B] block">
                    ₹{unit.builtUpRatePerSqFt.toLocaleString("en-IN")}/sq.ft.
                  </span>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
                <span className="text-[#64748B] block text-xs">Fit-Out &amp; Possession</span>
                <span className="font-extrabold text-[#111827] mt-0.5 block">
                  {unit.furnishing || "To be confirmed"}
                </span>
                <span className="text-[11px] font-semibold text-[#64748B] block">
                  {unit.possessionStatus || "Immediate"}
                  {unit.possessionIsStandard ? " (Standard)" : ""}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
                <span className="text-[#64748B] block text-xs">
                  {isLease ? "Deposit & Parking" : "Parking & Terms"}
                </span>
                <span className="font-extrabold text-[#111827] mt-0.5 block">
                  {unit.securityDeposit || "Standard"}
                </span>
                <span className="text-[11px] font-semibold text-[#64748B] block">
                  {unit.carParking || "1 Covered / 1,000 sq.ft."}
                </span>
              </div>
            </div>

            {referral && <p className="text-sm font-semibold text-[#374151]">Shared by {referral.brokerName}</p>}
            <BrokerShare unitCode={unitCode} verifiedReferral={referral ? ref : undefined} />
            <div className="property-enquiry-actions">
              <PropertyEnquiryButton property={{
                name: projectTitle,
                reference: unitCode,
                location: unit.location,
                price: formatInrCompact(unit.priceInr, isLease),
                carpetArea: unit.areaSqFt,
                url: shareUrl,
                verifiedReferral: referral ? ref : undefined
              }} />
              <Link href={"/enquire?" + enquiryParams.toString()} className="btn btn-outline">Request a site visit</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#E5E2DC]">
              <a
                href={"https://wa.me/919766880099?text=" + waMessage}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3.5 px-5 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-sm font-extrabold text-center shadow transition"
              >
                Schedule Site Visit on WhatsApp ↗
              </a>
              <Link
                href={"/projects/" + projectSlug}
                className="py-3.5 px-5 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-sm font-extrabold text-center transition"
              >
                Explore All Units in {projectTitle} →
              </Link>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
