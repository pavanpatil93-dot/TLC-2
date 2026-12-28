import {isPrivateProjectDraft} from './projectDraft.js';
import {isProjectPubliclyVisible} from './projectCleanup.js';
import type { DirectoryProject, PropertyMediaItem } from '../src/types/tlc.js';

// Database JSON may contain extra fields even when its declared type is narrow.
function select<T extends object>(item: T, fields: readonly (keyof T)[]) {
  return Object.fromEntries(
    fields
      .filter((key) => {
        if (!Object.prototype.hasOwnProperty.call(item, key)) return false;
        const val = item[key];
        if (val === undefined || val === null || val === '') return false;
        if (Array.isArray(val) && val.length === 0) return false;
        return true;
      })
      .map((key) => [key, item[key]])
  );
}

/**
 * Preserve DB-persisted governance, canonical identity, and merge markers when
 * overlaying stored directory records onto live Master Sheet projects.
 */
export function overlayStoredProjectGovernance(
  liveProject: DirectoryProject,
  stored?: DirectoryProject | null
): DirectoryProject {
  if (!stored) return liveProject;
  return {
    ...liveProject,
    ...(stored.publicationState !== undefined ? { publicationState: stored.publicationState } : {}),
    ...(stored.archiveReason !== undefined ? { archiveReason: stored.archiveReason } : {}),
    ...(stored.returnReason !== undefined ? { returnReason: stored.returnReason } : {}),
    ...(stored.provenance !== undefined ? { provenance: stored.provenance } : {}),
    ...(stored.canonicalSlug !== undefined ? { canonicalSlug: stored.canonicalSlug } : {}),
    ...(stored.identityLocked !== undefined ? { identityLocked: stored.identityLocked } : {}),
    ...(stored.mergedIntoProjectId !== undefined ? { mergedIntoProjectId: stored.mergedIntoProjectId } : {}),
    ...(stored.dataQualityFlagged !== undefined ? { dataQualityFlagged: stored.dataQualityFlagged } : {}),
    ...(stored.developerStockStatus !== undefined ? { developerStockStatus: stored.developerStockStatus } : {}),
    ...(stored.developerId !== undefined ? { developerId: stored.developerId } : {}),
    ...(stored.submittedById !== undefined ? { submittedById: stored.submittedById } : {}),
    ...(Array.isArray(stored.authorizedAccountIds) && stored.authorizedAccountIds.length > 0
      ? { authorizedAccountIds: stored.authorizedAccountIds }
      : {}),
    ...(stored.pendingDeveloperProposal !== undefined
      ? { pendingDeveloperProposal: stored.pendingDeveloperProposal }
      : {}),
  };
}

export function directoryProjects(rows: DirectoryProject[], staff: boolean) {
  const commercial = rows.filter(
    row =>
      row.division === 'Commercial' &&
      (staff || (!isPrivateProjectDraft(row) && isProjectPubliclyVisible(row as any)))
  );
  return staff ? commercial : commercial.map(row => ({...select(row, [
    'id','canonicalSlug','officialName','alternateName','developerId','developerName','division','category',
    'subcategory','zone','locality','sublocality','reraNumber','verificationStatus',
    'constructionStatus','expectedPossession','totalFloors','totalUnits','areaRange',
    'priceRange','configurationsSummary','officialUrl','developerStockStatus',
    'floorPlateDetails','parkingRatioDetails','visitorParkingDetails','powerBackupDetails',
    'waterStpDetails','liftDetails','hvacDetails','amenities','updatedAt',
  ]), ...(row.id.startsWith("TLC-PRJ-DRAFT-") ? {publicationState:"Published"} : {})}));
}

export function directoryMedia(rows: PropertyMediaItem[], staff: boolean) {
  const approved = rows.filter(row => row.approvedForPublic === true && row.approvalStatus === 'Approved');
  return staff ? approved : approved.map(row => ({...select(row, [
    'id','url','category','caption','displayOrder','scope','projectId','projectName',
    'propertyId','propertyCode','isCover','isProjectCover','approvedForPublic','approvalStatus',
  ]),
    url:
      typeof row.url === 'string' && row.url.startsWith('data:image/') && row.id
        ? `/api/public/central-media/${encodeURIComponent(row.id)}`
        : row.url,
    // A tower label is public only on approved, explicitly tower-scoped project media.
    // Legacy and unit-linked records may contain a private composite address.
    ...(row.scope === 'TOWER' && row.projectId && !row.propertyId && !row.propertyCode && row.towerName?.trim()
      ? { towerName: row.towerName } : {}),
  }));
}

// Public directory responses must not expose unit photos or unrelated project media.
export function projectDirectoryMedia(rows: PropertyMediaItem[], staff: boolean, projects: readonly (DirectoryProject | Record<string,unknown>)[]) {
  if (staff) return directoryMedia(rows,true);
  const ids = new Set(projects.map(project=>project.id));
  return directoryMedia(rows.filter(row => row.id && row.url && row.projectId && ids.has(row.projectId) &&
    !row.propertyId && !row.propertyCode &&
    (row.scope==='PROJECT' || (row.scope==='TOWER' && row.towerName?.trim()))),false);
}
