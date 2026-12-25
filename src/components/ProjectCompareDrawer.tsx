import React from 'react';
import { ArrowUpRight, Scale, Trash2, X } from 'lucide-react';
import type { DirectoryProject } from '../types/tlc';
import type { PublicDirectoryEntry } from '../utils/projectDirectoryClassifier';
import { inferPuneZoneFromLocality } from '../utils/developerRepInvite';

export interface ProjectCompareRow {
  key: string;
  label: string;
  values: string[];
}

export function buildProjectComparisonRows(
  entries: readonly PublicDirectoryEntry[]
): ProjectCompareRow[] {
  const formatMicroMarketZone = (entry: PublicDirectoryEntry) => {
    const p = entry.project;
    const zone = p.zone?.trim() || inferPuneZoneFromLocality(p.locality) || 'Pune';
    return [p.locality?.trim() || 'Pune', zone].filter(Boolean).join(' · ');
  };

  const formatRateBand = (entry: PublicDirectoryEntry) => {
    const p = entry.project;
    const lease =
      entry.telemetry.leaseCarpetRateRangeText ||
      p.indicativeLeaseRate?.trim() ||
      '';
    const sale =
      entry.telemetry.salePriceRangeText ||
      p.indicativeSaleRate?.trim() ||
      '';
    const parts = [
      lease ? `Lease: ${lease}` : '',
      sale ? `Sale: ${sale}` : '',
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' | ') : p.priceRange?.trim() || 'Price on Request';
  };

  const formatCompliance = (entry: PublicDirectoryEntry) => {
    const p = entry.project;
    const oc = p.ocStatus?.trim() || '—';
    const fire = p.fireNocStatus?.trim() || '—';
    const dg = p.powerBackupDetails?.trim() || '—';
    return `OC: ${oc} · Fire: ${fire} · DG: ${dg}`;
  };

  return [
    {
      key: 'location',
      label: 'Micro-Market & Zone',
      values: entries.map(formatMicroMarketZone),
    },
    {
      key: 'developer',
      label: 'Developer',
      values: entries.map((e) => e.safeDeveloperName || e.project.developerName?.trim() || '—'),
    },
    {
      key: 'rera',
      label: 'MahaRERA',
      values: entries.map((e) =>
        e.project.mahareraApplicable === 'Exempt' || e.project.mahareraApplicable === 'No'
          ? 'Exempt / Pre-RERA'
          : e.safeReraNumber || e.project.reraNumber?.trim() || '—'
      ),
    },
    {
      key: 'grade',
      label: 'Building Grade',
      values: entries.map((e) => e.project.buildingGrade?.trim() || '—'),
    },
    {
      key: 'floorPlate',
      label: 'Typical Floor Plate',
      values: entries.map((e) => e.project.floorPlateDetails?.trim() || '—'),
    },
    {
      key: 'loading',
      label: 'Standard Loading %',
      values: entries.map((e) => e.project.loadingPercent?.trim() || '—'),
    },
    {
      key: 'areaRange',
      label: 'Unit Carpet Area Range',
      values: entries.map(
        (e) =>
          e.telemetry.displayAreaRangeText ||
          e.project.areaRange?.trim() ||
          '—'
      ),
    },
    {
      key: 'rateBand',
      label: 'Indicative Lease & Sale PSF',
      values: entries.map(formatRateBand),
    },
    {
      key: 'compliance',
      label: 'OC / Fire NOC / DG Backup',
      values: entries.map(formatCompliance),
    },
    {
      key: 'activeUnits',
      label: 'Active Units',
      values: entries.map((e) =>
        e.telemetry.totalUnits > 0
          ? `${e.telemetry.totalUnits} (${e.telemetry.verifiedCount} verified)`
          : '0 (On enquiry)'
      ),
    },
  ];
}

export interface ProjectCompareDrawerProps {
  entries: PublicDirectoryEntry[];
  onClose: () => void;
  onRemove: (projectId: string) => void;
  onClear: () => void;
  onOpenProject: (project: DirectoryProject) => void;
}

export const ProjectCompareDrawer: React.FC<ProjectCompareDrawerProps> = ({
  entries,
  onClose,
  onRemove,
  onClear,
  onOpenProject,
}) => {
  const rows = buildProjectComparisonRows(entries);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Compare Commercial Projects"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl max-h-[90vh] rounded-t-2xl sm:rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#14191D] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#E6E3DD] dark:border-[#252C32] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Scale className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                Compare Commercial Projects ({entries.length}/3)
              </h2>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                Side-by-side building specs, compliance &amp; market rate comparison
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClear}
              className="h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold text-[#5C6469] dark:text-[#C5CCD0] hover:bg-[#F4F2EE] dark:hover:bg-[#1F262B]"
            >
              Clear All
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close project comparison"
              className="h-9 w-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#1F262B]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-4">
          {entries.length < 2 ? (
            <div className="py-10 text-center text-xs text-[#646D72] dark:text-[#9AA3A8] space-y-2">
              <p>Select at least 2 commercial projects (up to 3) to compare side-by-side.</p>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg bg-[#E96932] text-white font-semibold"
              >
                Back to Explore Projects
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full min-w-[540px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E6E3DD] dark:border-[#252C32]">
                    <th className="w-36 sm:w-44 py-2.5 pr-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8] align-bottom sticky left-0 bg-white dark:bg-[#14191D]">
                      Parameter
                    </th>
                    {entries.map((entry) => (
                      <th
                        key={entry.project.id}
                        className="py-2.5 px-3 text-left align-top min-w-[165px]"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProject(entry.project);
                              }}
                              className="text-left text-xs sm:text-sm font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932] inline-flex items-start gap-1"
                            >
                              <span>{entry.project.officialName}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemove(entry.project.id)}
                              aria-label={`Remove ${entry.project.officialName} from comparison`}
                              className="h-6 w-6 rounded border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center text-[#646D72] hover:text-red-600 shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="inline-block rounded bg-[#F4F2EE] dark:bg-[#1F262B] px-1.5 py-0.5 text-[10px] font-semibold text-[#5C6469] dark:text-[#B4BDC2]">
                            {entry.project.constructionStatus || 'Commercial'}
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#232A30]">
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-2.5 pr-3 font-semibold text-[#525A5F] dark:text-[#A5AEB4] align-top sticky left-0 bg-white dark:bg-[#14191D]">
                        {row.label}
                      </td>
                      {row.values.map((val, idx) => (
                        <td
                          key={`${row.key}-${entries[idx].project.id}`}
                          className={`py-2.5 px-3 align-top break-words ${
                            row.key === 'activeUnits' || row.key === 'rateBand'
                              ? 'font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]'
                              : 'text-[#202629] dark:text-[#E8ECEE]'
                          }`}
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProjectCompareDrawer;
