import {isPrivateProjectDraft} from './projectDraft.js';
import {isProjectPubliclyVisible} from './projectCleanup.js';
import type { DirectoryProject, PropertyMediaItem } from '../src/types/tlc.js';

// Database JSON may contain extra fields even when its declared type is narrow.
function select<T extends object>(item: T, fields: readonly (keyof T)[]) {
  return Object.fromEntries(fields.filter(key => Object.prototype.hasOwnProperty.call(item, key)).map(key => [key, item[key]]));
}

export function directoryProjects(rows: DirectoryProject[], staff: boolean) {
  const commercial = rows.filter(
    row =>
      row.division === 'Commercial' &&
      (staff || (!isPrivateProjectDraft(row) && isProjectPubliclyVisible(row as any)))
  );
  return staff ? commercial : commercial.map(row => ({...select(row, [
    'id','officialName','alternateName','developerId','developerName','division','category',
    'subcategory','zone','locality','sublocality','reraNumber','verificationStatus',
    'constructionStatus','expectedPossession','totalFloors','totalUnits','areaRange',
    'priceRange','configurationsSummary','officialUrl','developerStockStatus',
  ]), ...(row.id.startsWith("TLC-PRJ-DRAFT-") ? {publicationState:"Published"} : {})}));
}

export function directoryMedia(rows: PropertyMediaItem[], staff: boolean) {
  const approved = rows.filter(row => row.approvedForPublic === true && row.approvalStatus === 'Approved');
  return staff ? approved : approved.map(row => select(row, [
    'id','url','category','caption','displayOrder','scope','projectId','projectName',
    'propertyId','propertyCode','towerName','isCover','isProjectCover','approvedForPublic','approvalStatus',
    'watermarked','sizeBytes','usageRights','addedAt','approvedAt',
  ]));
}

// Public directory responses must not expose unit photos or unrelated project media.
export function projectDirectoryMedia(rows: PropertyMediaItem[], staff: boolean, projects: readonly (DirectoryProject | Record<string,unknown>)[]) {
  if (staff) return directoryMedia(rows,true);
  const ids = new Set(projects.map(project=>project.id));
  return directoryMedia(rows.filter(row => row.id && row.url && row.projectId && ids.has(row.projectId) &&
    !row.propertyId && !row.propertyCode &&
    (row.scope==='PROJECT' || (row.scope==='TOWER' && row.towerName?.trim()))),false);
}
