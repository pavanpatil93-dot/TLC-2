import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readApprovedPublicCatalog } from "../../../lib/approved-sheets";
import { slugifyProjectName } from "../../../lib/public-inventory";

export const revalidate = 60;

function formatInrCompact(amount: number | null, isLease = false): string {
if (!amount || amount <= 0) return "Price on Request";
const suffix = isLease ? " / mo" : "";
if (amount >= 10000000) return ₹${(amount / 10000000).toFixed(2).replace(/\.00$/, "")} Cr${suffix};
if (amount >= 100000) return ₹${(amount / 100000).toFixed(2).replace(/\.00$/, "")} L${suffix};
return ₹${amount.toLocaleString("en-IN")}${suffix};
}

export async function generateMetadata({
params
}: {
params: Promise<{ unitId: string }>;
}): Promise {
const { unitId } = await params;
const decodedId = decodeURIComponent(unitId).trim().toLowerCase();
const { listings } = await readApprovedPublicCatalog();
const unit = listings.find(
(l) =>
(l.unitId || "").toLowerCase() === decodedId ||
l.id.toLowerCase() === decodedId
);

if (!unit) {
return {
title: "Verified Commercial Property | The Leasing Company Pune"
};
}

const isLease = unit.transaction === "lease";
const priceLabel = formatInrCompact(unit.priceInr, isLease);
const areaLabel = unit.areaSqFt ? ${unit.areaSqFt.toLocaleString("en-IN")} sq.ft. Carpet : "Area on Request";
const title = ${unit.projectName} · ${unit.assetType} (${unit.location}, Pune) — ${priceLabel};
const description = ${isLease ? "For Lease" : unit.isPreLeased ? "Pre-Leased Investment" : "For Sale"} | ${areaLabel} | Floor: ${unit.floor || "Commercial"} | Unit ${unit.unitId || unit.id} · Verified by The Leasing Company.;

return {
title,
description,
openGraph: {
title,
description,
type: "website",
...(unit.photoUrl ? { images: [{ url: unit.photoUrl, width: 1200, height: 630 }] } : {})
}
};
}

export default async function PropertyDetailPage({
params
}: {
params: Promise<{ unitId: string }>;
}) {
const { unitId } = await params;
const decodedId = decodeURIComponent(unitId).trim().toLowerCase();
const { listings } = await readApprovedPublicCatalog();

const unit = listings.find(
(l) =>
(l.unitId || "").toLowerCase() === decodedId ||
l.id.toLowerCase() === decodedId
);

if (!unit) {
notFound();
}

const isLease = unit.transaction === "lease";
const unitCode = unit.unitId || unit.id;
const projectSlug = unit.projectSlug || slugifyProjectName(unit.projectName || unit.title);

const waMessage = encodeURIComponent(
[
Hello The Leasing Company, I would like to schedule a site visit for:,
• Unit ID: ${unitCode},
• Project: ${unit.projectName} (${unit.location}, Pune),
• Floor: ${unit.floor || "Standard"},
• Type: ${unit.assetType} (${unit.furnishing || "Warm Shell"}),
• Carpet Area: ${unit.areaSqFt ? ${unit.areaSqFt.toLocaleString("en-IN")} sq.ft. : "Area on Request"},
• Quoting: ${formatInrCompact(unit.priceInr, isLease)},
Link: https://www.theleasingcompany.in/property/${encodeURIComponent(unitCode)}
].join("\n")
);

return (




← BACK TO ALL COMMERCIAL PROPERTIES

<Link
href={/projects/${encodeURIComponent(projectSlug)}}
className="text-xs font-extrabold text-[#C8531E] hover:underline"
>
View All Units in {unit.projectName} →




  <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <article className="rounded-3xl bg-white border border-[#E5E2DC] overflow-hidden shadow-xs">
      {unit.photoUrl ? (
        <div className="h-72 sm:h-96 w-full bg-[#ECEAE4] overflow-hidden">
          <img
            src={unit.photoUrl}
            alt={`${unit.projectName} ${unitCode}`}
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="p-6 bg-[#F3F1EC] border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-[#4B5563]">
            Unit photographs available on request via WhatsApp
          </span>
          <a
            href={`https://wa.me/919766880099?text=${encodeURIComponent(
              `Hello The Leasing Company, please share unit photos and floor plan for ${unit.projectName} (${unitCode}).`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-1.5 rounded-xl bg-white border border-[#DEDAD2] text-xs font-extrabold text-[#111827]"
          >
            Request Photos on WhatsApp ↗
          </a>
        </div>
      )}

      <div className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E2DC] pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-xs font-bold">
                Verified by TLC
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#DEDAD2] text-xs font-extrabold text-[#111827]">
                Floor: {unit.floor || "Mid / Upper Floor"}{" "}
                {unit.floorIsStandard ? "(Standard)" : ""}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#FDF4EF] border border-[#E86124]/30 text-xs font-mono font-extrabold text-[#C8531E]">
                Unit ID: {unitCode}
              </span>
            </div>

            <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-[#111827]">
              <Link
                href={`/projects/${encodeURIComponent(projectSlug)}`}
                className="hover:text-[#E86124] underline decoration-[#E86124]/40 underline-offset-4"
              >
                {unit.projectName}
              </Link>{" "}
              · {unit.assetType}
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              {unit.location}, Pune ·{" "}
              <Link
                href={`/projects/${encodeURIComponent(projectSlug)}`}
                className="font-extrabold text-[#C8531E] hover:underline"
              >
                Open {unit.projectName} Building Specs &amp; All Units →
              </Link>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F5F0] border border-[#E5E2DC] min-w-[235px]">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
              {isLease ? "ASKING MONTHLY RENT" : "ASKING PRICE"}
            </span>
            <span className="text-2xl font-extrabold text-[#111827] mt-0.5 block">
              {formatInrCompact(unit.priceInr, isLease)}
            </span>
            {unit.priceIsStandard && (
              <span className="text-[11px] font-bold text-[#C8531E] block mt-0.5">
                Standard Pricing Term
              </span>
            )}
            {unit.carpetRatePerSqFt && (
              <span className="text-xs font-semibold text-[#4B5563] block mt-1">
                ₹{unit.carpetRatePerSqFt.toLocaleString("en-IN")} / sq.ft. on Carpet
              </span>
            )}
            {unit.builtUpRatePerSqFt && (
              <span className="text-xs font-semibold text-[#64748B] block">
                ₹{unit.builtUpRatePerSqFt.toLocaleString("en-IN")} / sq.ft. on Built-Up
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs sm:text-sm">
          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              CARPET AREA
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.areaSqFt
                ? `${unit.areaSqFt.toLocaleString("en-IN")} sq.ft.`
                : "Area on Request"}
            </span>
            {unit.carpetEstimated && (
              <span className="text-[10px] font-semibold text-[#C8531E] block mt-0.5">
                Standard @ {unit.loadingPercent}% loading
              </span>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              BUILT-UP AREA
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.builtUpSqFt
                ? `${unit.builtUpSqFt.toLocaleString("en-IN")} sq.ft.`
                : "Area on Request"}
            </span>
            {unit.builtUpEstimated && (
              <span className="text-[10px] font-semibold text-[#C8531E] block mt-0.5">
                Standard @ {unit.loadingPercent}% loading
              </span>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              FIT-OUT &amp; CONDITION
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.furnishing || "Warm Shell"}{" "}
              {unit.furnishingIsStandard ? "(Standard)" : ""}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              POSSESSION
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.possessionStatus || "Immediate / Ready to Move"}{" "}
              {unit.possessionIsStandard ? "(Standard)" : ""}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              PARKING
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.carParking || "1 Covered Parking per 1,000 sq.ft."}{" "}
              {unit.parkingIsStandard ? "(Standard)" : ""}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5E2DC]">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
              {unit.isPreLeased ? "PRE-LEASED YIELD" : "SECURITY DEPOSIT"}
            </span>
            <span className="font-extrabold text-[#111827] mt-1 block">
              {unit.isPreLeased && unit.yieldPct
                ? `${unit.yieldPct}% Gross Yield`
                : `${unit.securityDeposit || "3 Months Rent"}${
                    unit.depositIsStandard ? " (Standard)" : ""
                  }`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <a
            href={`https://wa.me/919766880099?text=${waMessage}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[220px] py-3.5 px-6 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-sm font-extrabold text-center shadow"
          >
            Request a Site Visit on WhatsApp ↗
          </a>
          <Link
            href={`/projects/${encodeURIComponent(projectSlug)}`}
            className="py-3.5 px-6 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-sm font-extrabold text-center"
          >
            Explore All Units in {unit.projectName} →
          </Link>
        </div>
      </div>
    </article>
  </main>
</div>


);
}
