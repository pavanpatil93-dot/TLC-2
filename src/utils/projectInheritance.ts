import type { DirectoryProject, PropertyItem } from '../types/tlc.js';

export interface InheritedProjectSummaryItem {
  label: string;
  value: string;
}

export interface ProjectInheritanceContext {
  location?: string;
  developerName?: string;
  possession?: string;
  powerBackupStatus?: string;
  waterSupplyStatus?: string;
  isRental?: boolean;
  canonicalLocations?: readonly string[];
}

export interface ProjectInheritanceResult {
  projectId: string;
  projectName: string;
  developerName: string;
  location?: string;
  towers: string[];
  inheritedFields: {
    possession?: string;
    powerBackupStatus?: 'Available';
    waterSupplyStatus?: 'Available';
  };
  inheritedFieldLabels: string[];
  buildingSummary: InheritedProjectSummaryItem[];
}

const NEGATIVE_DETAIL_RE = /^(?:no|none|nil|n\/a|na|not\s+available|unavailable|unknown|pending|-+)$/i;

function hasPositiveBuildingDetail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !NEGATIVE_DETAIL_RE.test(trimmed);
}

/**
 * Derives canonical identity, safe empty-field defaults, and read-only building specifications
 * from a selected published commercial DirectoryProject.
 *
 * Guarantees:
 * - Never fabricates missing values.
 * - Never overwrites non-empty unit-level fields already entered by the user.
 * - Never assigns staff-only verification labels (such as "Verified by TLC").
 */
export function deriveProjectInheritance(
  project: DirectoryProject,
  current: ProjectInheritanceContext = {}
): ProjectInheritanceResult {
  const canonicalLocation =
    current.canonicalLocations && project.locality
      ? current.canonicalLocations.find(
          (loc) => loc.trim().toLowerCase() === project.locality.trim().toLowerCase()
        )
      : project.locality?.trim() || undefined;

  const inheritedFields: ProjectInheritanceResult['inheritedFields'] = {};
  const inheritedFieldLabels: string[] = [];

  if (!current.powerBackupStatus?.trim() && hasPositiveBuildingDetail(project.powerBackupDetails)) {
    inheritedFields.powerBackupStatus = 'Available';
    inheritedFieldLabels.push('Power backup');
  }

  if (!current.waterSupplyStatus?.trim() && hasPositiveBuildingDetail(project.waterStpDetails)) {
    inheritedFields.waterSupplyStatus = 'Available';
    inheritedFieldLabels.push('Water supply');
  }

  if (!current.possession?.trim()) {
    if (
      project.constructionStatus === 'Ready to Move' ||
      project.constructionStatus === 'Completed'
    ) {
      inheritedFields.possession = current.isRental ? 'Immediately' : 'Ready to Move';
      inheritedFieldLabels.push(current.isRental ? 'Available from' : 'Possession');
    } else if (project.expectedPossession?.trim()) {
      inheritedFields.possession = project.expectedPossession.trim();
      inheritedFieldLabels.push('Possession');
    }
  }

  const buildingSummary: InheritedProjectSummaryItem[] = [];
  if (project.reraNumber?.trim()) {
    buildingSummary.push({ label: 'MahaRERA', value: project.reraNumber.trim() });
  }
  if (project.constructionStatus?.trim()) {
    buildingSummary.push({ label: 'Status', value: project.constructionStatus.trim() });
  }
  if (project.parkingRatioDetails?.trim()) {
    buildingSummary.push({ label: 'Parking Ratio', value: project.parkingRatioDetails.trim() });
  }
  if (project.visitorParkingDetails?.trim()) {
    buildingSummary.push({ label: 'Visitor Parking', value: project.visitorParkingDetails.trim() });
  }
  if (project.powerBackupDetails?.trim()) {
    buildingSummary.push({ label: 'Power Backup', value: project.powerBackupDetails.trim() });
  }
  if (project.waterStpDetails?.trim()) {
    buildingSummary.push({ label: 'Water & STP', value: project.waterStpDetails.trim() });
  }
  if (project.liftDetails?.trim()) {
    buildingSummary.push({ label: 'Lifts', value: project.liftDetails.trim() });
  }
  if (project.hvacDetails?.trim()) {
    buildingSummary.push({ label: 'HVAC', value: project.hvacDetails.trim() });
  }
  if (project.floorPlateDetails?.trim()) {
    buildingSummary.push({ label: 'Floor Plate', value: project.floorPlateDetails.trim() });
  }

  const towers = Array.isArray(project.towers)
    ? Array.from(new Set(project.towers.map((t) => String(t || '').trim()).filter(Boolean)))
    : [];

  return {
    projectId: project.id,
    projectName: project.officialName.trim(),
    developerName: project.developerName?.trim() || current.developerName?.trim() || '',
    location: canonicalLocation,
    towers,
    inheritedFields,
    inheritedFieldLabels,
    buildingSummary,
  };
}

/**
 * Server-side non-destructive project inheritance when creating a listing linked to a verified
 * canonical commercial DirectoryProject. Only fills blank fields; never overwrites submitted data.
 */
export function applyServerProjectInheritance(
  payload: Partial<PropertyItem>,
  project: DirectoryProject
): Partial<PropertyItem> {
  const next: Partial<PropertyItem> = { ...payload };
  if (!next.developerName?.trim() && project.developerName?.trim()) {
    next.developerName = project.developerName.trim();
  }
  if (!next.powerBackupStatus?.trim() && hasPositiveBuildingDetail(project.powerBackupDetails)) {
    next.powerBackupStatus = 'Available';
  }
  if (!next.waterSupplyStatus?.trim() && hasPositiveBuildingDetail(project.waterStpDetails)) {
    next.waterSupplyStatus = 'Available';
  }
  return next;
}
