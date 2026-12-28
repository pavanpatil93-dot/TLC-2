import React from 'react';
import { Building2, Layers, MessageCircle } from 'lucide-react';

export interface PublicAvailableProjectUnit {
  id: string;
  projectId: string;
  wing: string | null;
  floorLabel: string | null;
  assetType: 'office' | 'retail' | 'showroom' | 'warehouse';
  transactionType: 'lease' | 'sale' | 'pre_leased';
  carpetAreaSqft: number | null;
  builtUpAreaSqft: number | null;
  askingRentPsf: number | null;
  askingSalePsf: number | null;
  furnishing: string | null;
  availabilityStatus: 'available' | 'under_offer' | 'leased' | 'sold' | 'archived';
  updatedAt?: string | null;
}

export interface ProjectUnitAvailabilityTableProps {
  projectName: string;
  units: PublicAvailableProjectUnit[];
  whatsappNumber?: string;
  onEnquire?: (unit: PublicAvailableProjectUnit) => void;
}

const ASSET_LABELS: Record<PublicAvailableProjectUnit['assetType'], string> = {
  office: 'Office',
  retail: 'Retail',
  showroom: 'Showroom',
  warehouse: 'Warehouse',
};

const STATUS_STYLES: Record<PublicAvailableProjectUnit['availabilityStatus'], { label: string; className: string }> = {
  available: {
    label: 'Available',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  under_offer: {
    label: 'Under Offer',
    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  },
  leased: {
    label: 'Leased',
    className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700',
  },
  sold: {
    label: 'Sold',
    className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700',
  },
  archived: {
    label: 'Archived',
    className: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700',
  },
};

function formatSqFt(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'On Request';
  return `${Math.round(value).toLocaleString('en-IN')} sq.ft`;
}

function formatIndicativeRate(unit: PublicAvailableProjectUnit): string {
  if (unit.transactionType === 'lease' && unit.askingRentPsf && unit.askingRentPsf > 0) {
    return `₹${Math.round(unit.askingRentPsf).toLocaleString('en-IN')}/sq.ft/mo`;
  }
  if ((unit.transactionType === 'sale' || unit.transactionType === 'pre_leased') && unit.askingSalePsf && unit.askingSalePsf > 0) {
    return `₹${Math.round(unit.askingSalePsf).toLocaleString('en-IN')}/sq.ft`;
  }
  if (unit.askingRentPsf && unit.askingRentPsf > 0) {
    return `₹${Math.round(unit.askingRentPsf).toLocaleString('en-IN')}/sq.ft/mo`;
  }
  if (unit.askingSalePsf && unit.askingSalePsf > 0) {
    return `₹${Math.round(unit.askingSalePsf).toLocaleString('en-IN')}/sq.ft`;
  }
  return 'On Request';
}

function buildEnquiryHref(projectName: string, unit: PublicAvailableProjectUnit, whatsappNumber: string): string {
  const digits = whatsappNumber.replace(/\D/g, '') || '919766080099';
  const floorWing = [unit.floorLabel, unit.wing ? `Wing ${unit.wing}` : ''].filter(Boolean).join(', ');
  const areaText = unit.carpetAreaSqft ? `${Math.round(unit.carpetAreaSqft).toLocaleString('en-IN')} sq.ft carpet` : 'commercial unit';
  const txText = unit.transactionType === 'pre_leased' ? 'Pre-Leased' : unit.transactionType === 'sale' ? 'Sale' : 'Lease';
  const msg = `Hi TLC Team, I would like to enquire about the ${areaText} ${ASSET_LABELS[unit.assetType]} (${txText})${floorWing ? ` on ${floorWing}` : ''} at ${projectName}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

export const ProjectUnitAvailabilityTable: React.FC<ProjectUnitAvailabilityTableProps> = ({
  projectName,
  units,
  whatsappNumber = '919766080099',
  onEnquire,
}) => {
  if (!Array.isArray(units) || units.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Available Units and Floor Plates"
      className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden"
    >
      <div className="px-4 py-3.5 sm:px-5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
            Available Units &amp; Floor Plates
          </h2>
        </div>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF9F6] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] text-[#525A5F] dark:text-[#B4BDC2] shrink-0">
          {units.length} {units.length === 1 ? 'Unit' : 'Units'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#FAF9F6] dark:bg-[#121619] text-[#646D72] dark:text-[#9AA3A8] border-b border-[#ECE9E3] dark:border-[#252C32]">
              <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Floor / Wing</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Asset Type</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Carpet Area</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Furnishing</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Indicative Rate</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
              <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {units.map((unit) => {
              const floorWing = [unit.floorLabel || 'Multiple Floors', unit.wing ? `Wing ${unit.wing}` : '']
                .filter(Boolean)
                .join(' · ');
              const statusMeta = STATUS_STYLES[unit.availabilityStatus] ?? STATUS_STYLES.available;
              const txLabel =
                unit.transactionType === 'pre_leased'
                  ? 'Pre-Leased'
                  : unit.transactionType === 'sale'
                    ? 'Sale'
                    : 'Lease';

              return (
                <tr key={unit.id} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-[#121619]/60 transition-colors">
                  <td className="py-3 px-4 font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#9AA3A8] shrink-0" aria-hidden="true" />
                      <span>{floorWing}</span>
                    </span>
                  </td>
                  <td className="py-3 px-3 text-[#3E464B] dark:text-[#D5DCE0] whitespace-nowrap">
                    {ASSET_LABELS[unit.assetType] || 'Commercial'}
                    <span className="ml-1.5 text-[10px] text-[#646D72] dark:text-[#9AA3A8]">({txLabel})</span>
                  </td>
                  <td className="py-3 px-3 font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
                    {formatSqFt(unit.carpetAreaSqft)}
                  </td>
                  <td className="py-3 px-3 text-[#525A5F] dark:text-[#B4BDC2] whitespace-nowrap">
                    {unit.furnishing || 'Flexible'}
                  </td>
                  <td className="py-3 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap">
                    {formatIndicativeRate(unit)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {onEnquire ? (
                      <button
                        type="button"
                        onClick={() => onEnquire(unit)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Enquire</span>
                      </button>
                    ) : (
                      <a
                        href={buildEnquiryHref(projectName, unit, whatsappNumber)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold hover:opacity-90 transition-opacity"
                      >
                        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Enquire</span>
                      </a>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
