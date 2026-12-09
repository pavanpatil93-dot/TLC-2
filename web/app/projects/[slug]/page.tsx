import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { readApprovedPublicCatalog } from "../../../lib/approved-sheets";
import { slugifyProjectName, type PublicListing } from "../../../lib/public-inventory";

export const revalidate = 60;

function formatInrCompact(amount: number | null, isLease = false): string {
  if (!amount || amount <= 0) return "Price on Request";
  const suffix = isLease ? " / mo" : "";
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2).replace(/\.00$/, "")} Cr${suffix}`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, "")} L${suffix}`;
  return `₹${amount.toLocaleString("en-IN")}${suffix}`;
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { listings, projects } = await readApprovedPublicCatalog();
  const projectMeta = projects.find((p) => p.slug === slug);
  const matchingUnits = listings.filter((l) => l.projectSlug === slug);
  const titleName = projectMeta?.projectName || matchingUnits[0]?.projectName || "Commercial Project";
  const locality = projectMeta?.location || matchingUnits[0]?.location || "Pune";

  return {
    alternates: { canonical: "/projects/" + encodeURIComponent(slug) },
    title: `${titleName} (${locality}, Pune) — Project Specs, Lease & Sale Units | The Leasing Company`,
    description: `Explore building specifications, floor plates, and verified commercial properties for lease, sale, and pre-leased investment in ${titleName}, ${locality}, Pune.`
  };
}

function UnitSectionGroup({
  heading,
  badgeClass,
  units
}: {
  heading: string;
  badgeClass: string;
  units: PublicListing[];
}) {
  if (units.length === 0) return null;
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-2.5">
        <h3 className="text-lg font-extrabold text-[#111827]">{heading}</h3>
        <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${badgeClass}`}>
          {units.length} {units.length === 1 ? "Unit" : "Units"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {units.map((unit) => {
          const isLease = unit.transaction === "lease";
          const unitCode = unit.unitId || unit.id;
          const waText = encodeURIComponent(
            `Hello The Leasing Company, I am interested in ${unit.projectName} (${unitCode}, ${unit.floor || "Commercial Unit"}) in ${unit.location}, Pune.`
          );
          return (
            <article
              key={unit.id}
              className="rounded-2xl bg-white border border-[#E5E2DC] p-5 shadow-xs flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-[#E8F5EC] text-[#1E6F3D] text-xs font-bold">
                    Verified by TLC
                  </span>
                  <div className="flex items-center gap-1.5">
                    {unit.floor && (
                      <span className="px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#DEDAD2] text-[11px] font-bold text-[#111827]">
                        Floor: {unit.floor}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-[#FDF4EF] border border-[#E86124]/30 text-[11px] font-mono font-extrabold text-[#C8531E]">
                      {unitCode}
                    </span>
                  </div>
                </div>

                <div>
                  <h4 className="text-lg font-extrabold text-[#111827]">
                    {unit.assetType} · {unit.furnishing || "Warm Shell"}
                  </h4>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Possession: {unit.possessionStatus || "Immediate"} · Parking:{" "}
                    {unit.carParking || "As per building norms"}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F7F5F0] grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                      {isLease ? "MONTHLY RENT" : "ASKING PRICE"}
                    </span>
                    <span className="text-base font-extrabold text-[#111827] mt-0.5 block">
                      {formatInrCompact(unit.priceInr, isLease)}
                    </span>
                    {unit.carpetRatePerSqFt && (
                      <span className="text-[11px] font-semibold text-[#4B5563] block">
                        ₹{unit.carpetRatePerSqFt.toLocaleString("en-IN")}/sq.ft. carpet
                      </span>
                    )}
                    {unit.builtUpRatePerSqFt && (
                      <span className="text-[11px] font-semibold text-[#64748B] block">
                        ₹{unit.builtUpRatePerSqFt.toLocaleString("en-IN")}/sq.ft. built-up
                      </span>
                    )}
                  </div>

                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                      CARPET / BUILT-UP
                    </span>
                    <span className="text-base font-extrabold text-[#111827] mt-0.5 block">
                      {unit.areaSqFt
                        ? `${unit.areaSqFt.toLocaleString("en-IN")} sq.ft. Carpet`
                        : "Area on Request"}
                    </span>
                    {unit.builtUpSqFt && (
                      <span className="text-[11px] font-semibold text-[#64748B] block">
                        {unit.builtUpSqFt.toLocaleString("en-IN")} sq.ft. Built-Up
                        {unit.builtUpEstimated ? ` (Std ${unit.loadingPercent}%)` : ""}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#F0EDE6]">
                <Link
                  href={`/property/${encodeURIComponent(unitCode)}`}
                  className="py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAF8F5] text-[#111827] border border-[#DEDAD2] text-xs font-extrabold text-center"
                >
                  View Unit Details
                </Link>
                <a
                  href={`https://wa.me/919766880099?text=${waText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-xl bg-[#E86124] hover:bg-[#D45319] text-white text-xs font-extrabold text-center"
                >
                  Enquire on WhatsApp ↗
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default async function ProjectDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { listings, projects } = await readApprovedPublicCatalog();

  const matchingUnits = listings.filter(
    (l) => slugifyProjectName(l.projectName || l.title) === slug
  );
  const projectSpec = projects.find((p) => p.slug === slug);

  const projectName =
    projectSpec?.projectName || matchingUnits[0]?.projectName || "Commercial Project";
  const location = projectSpec?.location || matchingUnits[0]?.location || "Pune";
  const zone = projectSpec?.zone || matchingUnits[0]?.zone || "Pune";

  const forLeaseUnits = matchingUnits.filter((u) => u.transaction === "lease");
  const forSaleUnits = matchingUnits.filter((u) => u.transaction === "sale" && !u.isPreLeased);
  const preLeasedUnits = matchingUnits.filter((u) => u.isPreLeased);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#111827]">
      <header className="bg-white border-b border-[#E8E5DF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <Link href="/" className="font-extrabold text-sm tracking-wider text-[#111827]">
            ← THE LEASING COMPANY · ALL PROPERTIES
          </Link>
          <a
            href={`https://wa.me/919766880099?text=${encodeURIComponent(
              `Hello The Leasing Company, please share available options and floor plates in ${projectName}, ${location}.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-[#E86124] text-white text-xs font-extrabold"
          >
            Request Building Dossier ↗
          </a>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        <section className="rounded-3xl bg-white border border-[#E5E2DC] p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E2DC] pb-5">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#C8531E]">
                COMMERCIAL PROJECT SPECIFICATION · {zone.toUpperCase()}
              </span>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-[#111827] mt-1">
                {projectName}
              </h1>
              <p className="text-sm text-[#64748B] mt-1">
                {location}, Pune · Developer:{" "}
                <strong className="text-[#111827]">
                  {projectSpec?.developer || "Grade-A Commercial Developer"}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-[#F7F5F0] border border-[#DEDAD2] text-xs font-extrabold text-[#111827]">
                {projectSpec?.buildingGrade || "Grade-A Commercial"}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-[#E8F5EC] text-[#1E6F3D] text-xs font-extrabold">
                {matchingUnits.length} Active {matchingUnits.length === 1 ? "Unit" : "Units"} Listed
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs sm:text-sm">
            <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
              <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
                CONFIGURATIONS
              </span>
              <span className="font-extrabold text-[#111827] mt-1 block">
                {projectSpec?.configurations || "Office Spaces & High-Street Retail"}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
              <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
                TOTAL FLOORS &amp; FLOOR PLATE
              </span>
              <span className="font-extrabold text-[#111827] mt-1 block">
                {projectSpec?.totalFloors || "Multi-Storey"} ·{" "}
                {projectSpec?.typicalFloorPlate || "Flexible Plate"}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
              <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
                PARKING RATIO
              </span>
              <span className="font-extrabold text-[#111827] mt-1 block">
                {projectSpec?.parkingRatio || "1 Covered Parking / 1,000 sq.ft."}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E5E2DC]">
              <span className="text-[11px] font-extrabold uppercase text-[#64748B] block">
                STATUS &amp; RERA
              </span>
              <span className="font-extrabold text-[#111827] mt-1 block">
                {projectSpec?.completionStatus || "Operational / Ready"}
                {projectSpec?.reraNumber ? ` · ${projectSpec.reraNumber}` : ""}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F5F0] border border-[#E5E2DC] text-xs sm:text-sm">
            <span className="text-[11px] font-extrabold uppercase text-[#64748B] block mb-1">
              BUILDING AMENITIES &amp; INFRASTRUCTURE
            </span>
            <p className="font-semibold text-[#111827]">
              {projectSpec?.amenities ||
                "100% DG Backup, High-Speed Elevators, 24×7 Security, Fire NOC & Modern Lobby"}
            </p>
          </div>
        </section>

        <div className="space-y-8">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#111827]">
              Available Units Inside {projectName} ({matchingUnits.length})
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Grouped by Commercial Lease, Outright Sale, and Pre-Leased Investment opportunities.
            </p>
          </div>

          {matchingUnits.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E5E2DC] p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#111827]">
                No public units currently listed in {projectName}.
              </p>
              <a
                href={`https://wa.me/919766880099?text=${encodeURIComponent(
                  `Hello The Leasing Company, please check off-market availability in ${projectName}, ${location}.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block px-5 py-2.5 rounded-xl bg-[#E86124] text-white text-xs font-extrabold"
              >
                Check Off-Market Units on WhatsApp ↗
              </a>
            </div>
          ) : (
            <div className="space-y-8">
              <UnitSectionGroup
                heading="For Lease"
                badgeClass="bg-[#FDF4EF] text-[#C8531E]"
                units={forLeaseUnits}
              />
              <UnitSectionGroup
                heading="For Sale (Outright)"
                badgeClass="bg-slate-100 text-slate-800"
                units={forSaleUnits}
              />
              <UnitSectionGroup
                heading="Pre-Leased Investment"
                badgeClass="bg-[#E8F5EC] text-[#1E6F3D]"
                units={preLeasedUnits}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
